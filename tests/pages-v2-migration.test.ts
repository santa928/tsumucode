// @vitest-environment node
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
interface Step {
  name?: string;
  run?: string;
  uses?: string;
  id?: string;
  if?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
}
interface Job {
  uses?: string;
  'runs-on'?: string;
  outputs?: Record<string, string>;
  if?: string;
  needs?: string | string[];
  permissions?: Record<string, string>;
  steps?: Step[];
}
const read = (file = '.github/workflows/pages.yml') =>
  parse(readFileSync(file, 'utf8')) as {
    jobs: Record<string, Job>;
    on: Record<string, { inputs?: Record<string, unknown>; outputs?: Record<string, unknown> }>;
  };
describe('staged same-run candidate migration', () => {
  it('exposes a main-only non-deploying build, then binds the actual uploaded artifact ID', () => {
    const workflow = read(),
      build = workflow.jobs.build;
    expect(workflow.on.workflow_dispatch?.inputs).toHaveProperty('migration_checks');
    expect(build?.if).toContain("github.ref == 'refs/heads/main'");
    expect(build?.if).toContain('inputs.deploy != true');
    expect(build?.permissions).toEqual({ contents: 'read' });
    const steps = build!.steps!;
    const commands = steps.map(({ run }) => run ?? '').join('\n');
    expect(commands.match(/npm run build:app/gu)).toHaveLength(1);
    expect(commands).toContain('release:flow -- freeze');
    expect(commands).toContain('release:flow -- candidate');
    const upload = steps.findIndex(({ id }) => id === 'candidate_files');
    const candidate = steps.findIndex(
      ({ name }) => name === 'Bind uploaded candidate to frozen checks',
    );
    expect(upload).toBeGreaterThan(-1);
    expect(candidate).toBeGreaterThan(upload);
    expect(steps[candidate]?.run).toContain('"$ARTIFACT_ID"');
    expect(steps.some(({ uses }) => uses?.includes('deploy-pages'))).toBe(false);
    expect(steps.some(({ uses }) => uses?.includes('upload-pages-artifact'))).toBe(false);
  });
  it('rejects mixed migration/deployment intent before either path starts', () => {
    const guard = read().jobs.resolve!.steps!.find(
      ({ name }) => name === 'Reject mixed migration and deploy modes',
    );
    expect(guard?.if).toContain('inputs.migration_checks == true');
    expect(guard?.if).toContain('inputs.deploy == true');
    expect(guard?.run).toBe('exit 1');
  });
});

const parentWorkflow = '.github/workflows/release-v2-parent.yml';
it('limits authenticated reads to the parent reader and the conditional event-commit archive downloader', () => {
  const { candidate_parent: caller, build } = read().jobs;
  const { capture, history, ready } = read(parentWorkflow).jobs;
  expect(caller?.uses).toBe('./' + parentWorkflow);
  expect(caller?.if).toBe(build?.if);
  expect(caller?.needs).toBe('resolve');
  expect(caller?.steps).toBeUndefined();
  expect(caller?.permissions).toEqual({ contents: 'read', actions: 'read', deployments: 'read' });
  expect(ready?.outputs).toEqual({
    inputs_id: '${{ needs.capture.outputs.inputs_id }}',
    needed: '${{ needs.capture.outputs.needed }}',
    history_id: '${{ needs.history.outputs.history_id }}',
  });
  for (const key of ['inputs_id', 'needed', 'history_id'])
    expect(read(parentWorkflow).on.workflow_call?.outputs?.[key]).toEqual({
      value: '${{ jobs.ready.outputs.' + key + ' }}',
    });
  expect(capture?.permissions).toEqual({ contents: 'read', actions: 'read', deployments: 'read' });
  expect(capture?.if).toContain("github.repository == 'santa928/tsumucode'");
  const captureSteps = capture!.steps!;
  expect(captureSteps[0]?.with?.['persist-credentials']).toBe(false);
  expect(captureSteps[0]?.with?.ref).toBe('${{ github.sha }}');
  const secretSteps = captureSteps.filter((s) => s.env?.GH_TOKEN);
  expect(secretSteps).toHaveLength(1);
  expect(secretSteps[0]?.env).toEqual({ GH_TOKEN: '${{ github.token }}' });
  const readerRun = secretSteps[0]!.run!;
  expect(readerRun).toContain('node:24.18.0-bookworm-slim@sha256:');
  expect(readerRun).toContain('--read-only');
  expect(readerRun).not.toMatch(/GITHUB_WORKSPACE|\$PWD|docker\.sock|--privileged|--pid=host/u);
  const commands = captureSteps.map((s) => s.run ?? '').join('\n');
  const digest = createHash('sha256')
    .update(readFileSync('scripts/release/v2/parentReader.ts'))
    .digest('hex');
  expect(commands).toContain(digest + '  $RUNNER_TEMP/parent-reader.mts');
  expect(commands).not.toContain('docker-compose.sh');
  expect(commands).toContain('--parent-reader');
  expect(commands).toContain(':/run/parent:ro');
  expect(
    captureSteps.some((s) => s.if === 'always()' && s.run?.includes('docker rm -f parent-reader')),
  ).toBe(true);
  expect(history?.permissions).toEqual({ contents: 'read', actions: 'read' });
  expect(ready?.permissions).toEqual({});
  expect(history?.['runs-on']).toBe('ubuntu-24.04');
  expect(history?.needs).toBe('capture');
  expect(history?.if).toBe("needs.capture.outputs.needed == 'true'");
  const steps = history!.steps!;
  expect(steps.slice(0, 3).map((step) => step.id)).toEqual(['checkout', 'downloader', 'archives']);
  expect(steps[0]?.with).toEqual({
    ref: '${{ github.sha }}',
    'fetch-depth': 0,
    'persist-credentials': false,
  });
  expect(steps[0]?.uses).toMatch(/^actions\/checkout@[a-f0-9]{40}$/u);
  const pin = steps[1]!.run!;
  expect(pin).toContain('git rev-parse HEAD');
  expect(pin).toContain(
    'git rev-parse --verify "$GITHUB_SHA:scripts/release/v2/recordedArchiveTransport.ts"',
  );
  expect(pin).toContain('git cat-file blob "$blob" > "$RUNNER_TEMP/download.mts"');
  expect(pin).toContain('git hash-object --no-filters "$RUNNER_TEMP/download.mts"');
  expect(steps[2]?.env).toEqual({ GH_TOKEN: '${{ github.token }}' });
  expect(steps[2]?.run).toContain('"$RUNNER_TEMP/download.mts:/download.mts:ro"');
  expect(steps[2]?.run).not.toMatch(
    /\$PWD|GITHUB_WORKSPACE|docker-compose|--privileged|docker\.sock/u,
  );
  expect(steps[2]?.run).toMatch(/--read-only .*--cap-drop ALL -e GH_TOKEN/u);
  expect(steps.filter((s) => s.env?.GH_TOKEN)).toEqual([steps[2]]);
  const collect = steps.find((step) =>
    step.run?.includes('recordedHistoryAcquisition.ts collect'),
  )!;
  expect(collect.env).toBeUndefined();
  expect(collect.run).toContain('--network none --read-only');
  expect(collect.run).toContain('"$RUNNER_TEMP/python-history:/archives:ro"');
  expect(steps.some((step) => step.run?.includes('docker-compose.sh'))).toBe(false);
  expect(capture?.steps?.find((s) => s.id === 'parent_inputs')?.with?.path).toBe(
    '${{ runner.temp }}/parent-output/baseline.json',
  );
  expect(steps.find((s) => s.id === 'history_inputs')?.with?.path).toBe(
    '.release-v2/python-successor-history.json.gz',
  );
  expect(steps.find((s) => s.uses?.startsWith('actions/download-artifact'))?.with).toEqual({
    'artifact-ids': '${{ needs.capture.outputs.inputs_id }}',
    'merge-multiple': true,
    path: '.release-v2',
  });
  expect(build?.needs).toBe('candidate_parent');
  const downloads = build!.steps!.filter((s) => s.uses?.startsWith('actions/download-artifact'));
  expect(downloads.map((s) => s.with)).toEqual([
    {
      'artifact-ids': '${{ needs.candidate_parent.outputs.inputs_id }}',
      'merge-multiple': true,
      path: '.release-v2',
    },
    {
      'artifact-ids': '${{ needs.candidate_parent.outputs.history_id }}',
      'merge-multiple': true,
      path: '${{ runner.temp }}/recorded-history',
    },
  ]);
  expect(downloads[1]?.if).toBe("needs.candidate_parent.outputs.needed == 'true'");
  expect(build!.steps!.find((s) => s.id === 'candidate_metadata')?.with?.path).toBe('.release-v2');
});
it('requires both declared artifacts on the history route and accepts a skipped fetch only on the direct route', () => {
  const ready = read(parentWorkflow).jobs.ready!;
  expect(ready.needs).toEqual(['capture', 'history']);
  expect(ready.if).toBe('${{ !cancelled() }}');
  const step = ready.steps![0]!;
  expect(step.env).toEqual({
    CAPTURE: '${{ needs.capture.result }}',
    NEEDED: '${{ needs.capture.outputs.needed }}',
    BASELINE_ID: '${{ needs.capture.outputs.inputs_id }}',
    HISTORY: '${{ needs.history.result }}',
    HISTORY_ID: '${{ needs.history.outputs.history_id }}',
  });
  const check = (
    needed: string,
    history: string,
    id: string,
    capture = 'success',
    baseline = '41',
  ) =>
    spawnSync('bash', ['-eu', '-o', 'pipefail', '-c', step.run!], {
      env: {
        CAPTURE: capture,
        NEEDED: needed,
        HISTORY: history,
        BASELINE_ID: baseline,
        HISTORY_ID: id,
      },
    }).status;
  expect(check('false', 'skipped', '')).toBe(0);
  expect(check('true', 'success', '42')).toBe(0);
  for (const [needed, status, id] of [
    ['true', 'skipped', ''],
    ['true', 'failure', '42'],
    ['true', 'cancelled', '42'],
    ['true', 'success', ''],
    ['true', 'success', '41'],
    ['false', 'success', '42'],
    ['false', 'skipped', '42'],
    ['', 'skipped', ''],
  ] as const)
    expect(check(needed, status, id)).not.toBe(0);
  expect(check('false', 'skipped', '', 'failure')).not.toBe(0);
  expect(check('false', 'skipped', '', 'success', '')).not.toBe(0);
});

it('exports the committed downloader even with different working bytes and rejects a different event SHA', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'history-pin-'));
  try {
    const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1', RUNNER_TEMP: root };
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: root, env, encoding: 'utf8' }).trim();
    git('init', '-q');
    const file = 'scripts/release/v2/recordedArchiveTransport.ts';
    mkdirSync(path.join(root, path.dirname(file)), { recursive: true });
    writeFileSync(path.join(root, file), 'committed bytes');
    git('add', file);
    git('-c', 'user.name=Test', '-c', 'user.email=test@localhost', 'commit', '-qm', 'fixture');
    const sha = git('rev-parse', 'HEAD');
    writeFileSync(path.join(root, file), 'changed working bytes');
    const step = read(parentWorkflow).jobs.history!.steps!.find((s) => s.id === 'downloader')!;
    const pin = (source: string) =>
      spawnSync('bash', ['-eu', '-o', 'pipefail', '-c', step.run!], {
        cwd: root,
        env: { ...env, ...step.env, GITHUB_SHA: source },
      }).status;
    expect(pin(sha)).toBe(0);
    expect(readFileSync(path.join(root, 'download.mts'), 'utf8')).toBe('committed bytes');
    expect(pin('0'.repeat(40))).not.toBe(0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
