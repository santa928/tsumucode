// Runs inside a disposable trusted controller. Only fixed classifications reach the job log.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { containerConfig, docker } from './docker-engine.mjs';
import { ORIGIN, PYTHON_EXERCISE_ID, PYTHON_PROFILE_ID } from './protocol.mjs';

const owner = process.env.TSUMUCODE_LOCAL_OWNER;
const actions = ['create', 'start', 'oom', 'kill', 'die', 'destroy'];
const cases = [
  ['memory', 'blocks = []\nfor index in range(128):\n    blocks.append(bytearray(4 * 1024 * 1024))\n'],
  ['intentional-exit', 'import os\nos._exit(137)\n'],
];
let token;
let stage = 'session';

async function api(path, body = {}) {
  const payload = Buffer.from(JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: '127.0.0.1',
        port: 4174,
        path: `/api/${path}`,
        method: 'POST',
        headers: {
          host: '127.0.0.1:4173',
          origin: ORIGIN,
          'content-type': 'application/json',
          'content-length': payload.length,
          ...(token ? { 'x-tsumucode-token': token } : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () => {
          try {
            assert.ok(res.statusCode >= 200 && res.statusCode < 300);
            resolve(JSON.parse(Buffer.concat(chunks).toString()));
          } catch { reject(Error()); }
        });
      },
    );
    req.setTimeout(12000, () => req.destroy(new Error('API timeout')));
    req.on('error', reject);
    req.end(payload);
  });
}

function subscribe(files) {
  const options = [true, false].map(analyze => containerConfig(files, owner, true, analyze));
  const phases = new Map();
  const checks = [];
  const filters = encodeURIComponent(JSON.stringify({
    type: ['container'], label: ['app.tsumucode.owner=' + owner, 'app.tsumucode.role=learner'],
    event: actions,
  }));
  // The collector is armed before the API receives the run. Bind each create to its exact ID
  // and compare the pinned image, command, input and limits to identify analysis and execution.
  return new Promise((open, reject) => {
    const req = request({socketPath: '/var/run/docker.sock', path: '/v1.47/events?filters=' + filters}, res => {
      if (res.statusCode !== 200) { res.destroy(); reject(Error()); return; }
      let tail = '', bytes = 0, destroyed = 0;
      const done = new Promise((resolve, fail) => {
        res.on('data', chunk => {
          try {
            bytes += chunk.length;
            assert.ok(bytes <= 65536);
            const lines = (tail + chunk.toString()).split('\n');
            tail = lines.pop();
            for (const line of lines.filter(Boolean)) {
              const { Type, Action, Actor } = JSON.parse(line);
              assert.equal(Type, 'container');
              assert.ok(actions.includes(Action));
              assert.match(Actor.ID, /^[a-f0-9]{64}$/);
              assert.equal(Actor.Attributes['app.tsumucode.owner'], owner);
              assert.equal(Actor.Attributes['app.tsumucode.role'], 'learner');
              const path = '/containers/' + Actor.ID;
              if (Action === 'create') {
                assert.ok(!phases.has(Actor.ID) && phases.size < 2);
                const phase = { events: [], role: undefined, waitExit: null, inspectedOom: null, waitAfter: null };
                phases.set(Actor.ID, phase);
                checks.push(docker('GET', path + '/json').then(info => {
                  assert.equal(info.Id, Actor.ID);
                  assert.equal(info.Config.Labels['app.tsumucode.owner'], owner);
                  assert.equal(info.Config.Labels['app.tsumucode.role'], 'learner');
                  const which = options.findIndex(config =>
                    info.Config.Image === config.Image &&
                    JSON.stringify(info.Config.Entrypoint) === JSON.stringify(config.Entrypoint) &&
                    JSON.stringify(info.Config.Cmd) === JSON.stringify(config.Cmd));
                  assert.notEqual(which, -1);
                  for (const key of ['Memory', 'MemorySwap', 'PidsLimit', 'NanoCpus', 'NetworkMode', 'ReadonlyRootfs'])
                    assert.equal(info.HostConfig[key], options[which].HostConfig[key]);
                  phase.role = which === 0 ? 'analysis' : 'execution';
                }).catch(fail));
              }
              const phase = phases.get(Actor.ID);
              assert.ok(phase && phase.events.length < 12);
              phase.events.push(Action);
              if (Action === 'start') {
                checks.push(docker('POST', path + '/wait?condition=not-running', undefined, 15000).then(async result => {
                  phase.waitExit = result.StatusCode;
                  phase.waitAfter = phase.events.at(-1);
                  // The exact controller retains ownership of cleanup. A lost post-exit inspect
                  // remains unknown, including when deletion wins this race.
                  const info = await docker('GET', path + '/json').catch(() => null);
                  if (info?.Id === Actor.ID && info.State?.Running === false && info.State.ExitCode === result.StatusCode &&
                      typeof info.State.OOMKilled === 'boolean')
                    phase.inspectedOom = info.State.OOMKilled;
                }).catch(fail));
              }
              if (Action === 'destroy' && ++destroyed === 2) resolve();
            }
          } catch { fail(Error()); res.destroy(); }
        });
        res.on('error', fail);
        res.on('close', () => { if (destroyed !== 2) fail(Error()); });
      });
      done.catch(() => {});
      open({ close: () => req.destroy(), async execution() {
        await done;
        await Promise.all(checks);
        const values = [...phases.values()];
        assert.equal(values.filter(x => x.role === 'analysis').length, 1);
        const execution = values.find(x => x.role === 'execution');
        assert.ok(execution);
        for (const phase of values) {
          assert.deepEqual(phase.events.filter(x => x !== 'oom' && x !== 'kill'), ['create', 'start', 'die', 'destroy']);
          assert.ok(Number.isInteger(phase.waitExit));
        }
        return execution;
      }});
    });
    const timeout = setTimeout(() => req.destroy(Error()), 35000);
    req.on('close', () => clearTimeout(timeout));
    req.on('error', reject);
    req.end();
  });
}

async function main() {
  for (let i = 0; i < 50; i++) {
    try { token = (await api('session')).token; break; }
    catch (error) { if (error.code !== 'ECONNREFUSED' || i === 49) throw error; await sleep(100); }
  }
  assert.match(token, /^[a-f0-9]{64}$/);
  const capability = await api('python-capabilities');
  assert.equal(capability.engineVersion, '3.14.2');
  let classificationsMatched = true;
  let independentEvidenceMatched = true;
  for (let pair = 1; pair <= 3; pair++) {
    for (const [name, source] of cases) {
      stage = 'arm';
      const files = { 'main.py': source };
      const observer = await subscribe(files);
      try {
        stage = 'run';
        const runId = 'python-acceptance-' + randomUUID();
        await api('runs', {apiVersion: 1, exerciseId: PYTHON_EXERCISE_ID, runtimeProfileId: PYTHON_PROFILE_ID,
          contentRevision: capability.contentRevision, runId, exerciseSessionId: 'python-acceptance',
          executionRevision: pair * 2 + Number(name === 'intentional-exit'), files});
        let result;
        for (let i = 0; i < 150; i++) {
          const response = await api('runs/' + runId);
          if (response.state === 'completed') { result = response.result; break; }
          await sleep(100);
        }
        assert.equal(result?.runId, runId);
        stage = 'correlate';
        const { events, waitExit, waitAfter, inspectedOom } = await observer.execution();
        const { status, terminationReason, exitCode } = result;
        assert.ok(['stopped','code-error','succeeded','unsupported','system-error'].includes(status));
        assert.ok(['memory-limit','exit','timeout','cancelled','output-limit','system-error'].includes(terminationReason));
        assert.equal(exitCode, waitExit);
        const expected = name === 'memory'
          ? status === 'stopped' && terminationReason === 'memory-limit'
          : status === 'code-error' && terminationReason === 'exit';
        const stderrBytes = Buffer.byteLength(result.stderr);
        const agrees = expected && exitCode === 137 && stderrBytes === 0;
        classificationsMatched &&= agrees;
        const expectedEvents = name === 'memory'
          ? ['create', 'start', 'oom', 'die', 'destroy'] : ['create', 'start', 'die', 'destroy'];
        const independent = inspectedOom === null ? 'inconclusive'
          : inspectedOom === (name === 'memory') && JSON.stringify(events) === JSON.stringify(expectedEvents)
            ? 'matched' : 'different';
        independentEvidenceMatched &&= independent === 'matched';
        console.log(JSON.stringify({pair, name, status, terminationReason, exitCode, stderrBytes,
          waitAfter, inspectedOom, events, classificationMatched: agrees, independentEvidence: independent}));
      } finally { observer.close(); }
    }
  }
  console.log(JSON.stringify({pairs: 3, allClassificationsMatched: classificationsMatched, allIndependentEvidenceMatched: independentEvidenceMatched}));
  if (!classificationsMatched || !independentEvidenceMatched) process.exitCode = 1;
}
main().catch(() => { console.log(JSON.stringify({observationIncomplete: stage})); process.exitCode = 1; });
