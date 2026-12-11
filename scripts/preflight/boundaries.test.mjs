// @vitest-environment node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'vitest';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { parse } from 'yaml';

const root = fileURLToPath(new URL('../../', import.meta.url));
const workflow = parse(
  readFileSync(path.join(root, '.github/workflows/pr-movement-preflight.yml'), 'utf8'),
);
const runner = readFileSync(new URL('./run.sh', import.meta.url), 'utf8');

test('only a manual dispatch on trusted main can start the read-only preflight', () => {
  assert.deepEqual(Object.keys(workflow.on), ['workflow_dispatch']);
  assert.deepEqual(workflow.permissions, {});
  assert.deepEqual(Object.keys(workflow.jobs), ['admit', 'history']);
  const admission = workflow.jobs.admit;
  const job = workflow.jobs.history;
  assert.equal(job.needs, 'admit');
  assert.deepEqual(admission.permissions, { contents: 'read' });
  assert.equal(admission.steps.at(-1).run, 'bash scripts/preflight/run.sh admit');
  assert.deepEqual(
    job.steps.slice(1, 5).map((s) => s.run),
    ['reader', 'download', 'prepare', 'verify'].map(
      (mode) => 'bash scripts/preflight/run.sh ' + mode,
    ),
  );
  assert.match(admission.if, /github\.ref == 'refs\/heads\/main'/);
  assert.match(admission.if, /github\.repository == 'santa928\/tsumucode'/);
  assert.match(
    admission.if,
    /github\.workflow_ref == 'santa928\/tsumucode\/.github\/workflows\/pr-movement-preflight.yml@refs\/heads\/main'/,
  );
  assert.deepEqual(job.permissions, { contents: 'read', actions: 'read' });
  assert.equal(job.environment, undefined);
  assert.deepEqual(
    job.steps.filter((s) => s.uses).map((s) => s.uses),
    ['actions/checkout@9c091bb21b7c1c1d1991bb908d89e4e9dddfe3e0'],
  );
  assert.deepEqual(job.steps[0].with, { ref: '${{ github.sha }}', 'persist-credentials': false });
  assert.deepEqual(
    job.steps.filter((s) => s.env).map((s) => [s.run, s.env]),
    [['bash scripts/preflight/run.sh download', { GH_TOKEN: '${{ github.token }}' }]],
  );
});

test('archive reader and offline verifier have disjoint inputs', () => {
  const download = runner.split('\ndownload)')[1].split(';;')[0];
  assert.match(download, /-e GH_TOKEN/);
  assert.match(download, /downloader\.mts:\/download\.mts:ro/);
  assert.doesNotMatch(download, /\$clone|\$checkout|\.git|\/quality/);
  const verify = runner.split('\nverify)')[1].split(';;')[0];
  assert.match(verify, /--network none/);
  assert.match(verify, /\/archives:ro/);
  assert.match(verify, /\/workspace\/\.git:ro/);
  assert.match(verify, /cmp -s/);
  assert.doesNotMatch(verify, /GH_TOKEN|docker\.sock|--privileged|upload-artifact|--env-file/);
});

test('report discloses only allowlisted fields and never turns incomplete into a pass', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'preflight-report-'));
  const file = path.join(dir, 'result');
  const sha = 'a'.repeat(40);
  function report(result, code) {
    writeFileSync(file, JSON.stringify(result));
    return spawnSync(
      process.execPath,
      [path.join(root, 'scripts/preflight/report.mjs'), file, code, sha, sha],
      { encoding: 'utf8' },
    );
  }
  try {
    const good = {
      verdict: 'passed',
      stage: 'prepared-content',
      predecessorDigest: 'b'.repeat(64),
      preparationDigest: 'c'.repeat(64),
    };
    assert.equal(report(good, '0').status, 0);
    assert.equal(report(good, '1').status, 1);
    for (const invalid of [
      { ...good, notes: 'private' },
      { ...good, preparationDigest: 'private' },
      { ...good, stage: ['prepared-content'] },
    ]) {
      const run = report(invalid, '0');
      assert.equal(run.status, 1);
      assert.equal(run.stdout, '');
      assert.equal(run.stderr, 'Invalid preflight result\n');
    }
    assert.equal(report({ verdict: 'incomplete', stage: 'missing-original-proof' }, '1').status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
