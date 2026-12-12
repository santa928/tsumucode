// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';
import { parse } from 'yaml';
import { expect, it } from 'vitest';
import { hashValue } from '../../../../scripts/release/v2/identity';
import { AppRecordSchema } from '../../../../scripts/release/v2/appRecord';
import { releaseFixture, syntheticPublishedOperations } from './releaseFixture';

const path = '.github/workflows/record-deployment-8489665448.yml';
const raw = readFileSync(path, 'utf8');
const workflow = parse(raw) as {
  on: Record<string, unknown>;
  permissions: unknown;
  jobs: { record: { permissions: unknown; steps: { id?: string; run?: string }[] } };
};
const body = workflow.jobs.record.steps
  .find((step) => step.id === 'write_record')!
  .run!.split("<<'JS'\n")[1]!
  .split('\nJS')[0]!
  .replace(/^import .*$/gmu, '');
const repo = 'santa928/tsumucode';
const source = 'ee259c15ce48ecd63cd18ac4cc4ee6d492d40c91';
const observer = '65ee2241025b7b8f240621ea520bcdda09add6f9';
const site = 'https://santa928.github.io/tsumucode/';
const actual = {
  repository: repo,
  workflowHeadCommit: source,
  runId: '48917898308',
  deploymentId: '8489665448',
  createdAt: '2026-12-12T04:18:18Z',
  siteUrl: site,
};

const time = '2026-12-12T05:41:55.000Z';
it('only the manual single-record workflow may write, with no deployment or Source execution', () => {
  expect(workflow.on).toEqual({ workflow_dispatch: null });
  expect(workflow.permissions).toEqual({});
  expect(Object.keys(workflow.jobs)).toEqual(['record']);
  expect(workflow.jobs.record.permissions).toEqual({
    contents: 'write',
    actions: 'read',
    deployments: 'read',
  });
  expect(raw).not.toMatch(
    /actions\/checkout|npm |deploy-pages|pages: write|id-token: write|PATCH|DELETE|force: true/u,
  );
  expect(raw.match(/gh api .*\/zip/g)).toHaveLength(1);
  expect(raw).toContain('sha256sum --check --status');
});
async function run(mode: string) {
  const { candidate, snapshot } = releaseFixture();
  Object.assign(candidate, {
    repository: repo,
    runId: actual.runId,
    artifactId: '16592695399',
    buildAttempt: 1,
    buildJobId: 'build',
  });
  Object.assign(candidate.recipe, {
    sourceCommit: source,
    sourceTree: '7e93c2b81e3331c27239af1ce196d0f1b8040237',
    basePath: '/tsumucode/',
  });
  // Fifteen public capabilities plus launch, resume and progress transfer.
  snapshot.inventory.courses[0]!.lessons[0]!.exercises = Array.from({ length: 15 }, (_, i) => ({
    id: 'task-' + String(i),
    workspaceId: 'workspace',
    kind: 'standard',
    runtimeKind: 'html-css',
    profile: 'lesson',
    capability: 'topic-' + String(i),
    fixtures: [],
    digest: '1'.repeat(64),
    solutionSourceDigest: '2'.repeat(64),
    starterSourceDigest: '3'.repeat(64),
  }));
  const cd = hashValue(candidate);
  const q = {
    schemaVersion: 1,
    status: 'qualified',
    candidateDigest: cd,
    qualifiedAt: '2026-12-12T04:18:00Z',
    parent: snapshot.plan.parent,
    technical: {
      status: 'technical-passed',
      candidateDigest: cd,
      buildAttempt: 1,
      verificationAttempts: [1],
      expiresAt: mode === 'expired' ? actual.createdAt : '2026-12-13T00:00:00Z',
    },
    content: { status: 'approved' },
  };
  const ops = await syntheticPublishedOperations(candidate, snapshot.inventory, actual, time);
  const obs = {
    schemaVersion: 1,
    kind: 'post-deployment-reobservation',
    observer: {
      workflow: repo + '/.github/workflows/observe-deployment-8489665448.yml@refs/heads/main',
      runId: mode === 'wrong-observer' ? '123' : '48937028392',
      attempt: '1',
      workflowHead: observer,
      job: 'report',
    },
    subject: actual,
    qualificationDigest: hashValue(q),
    candidateDigest: cd,
    smoke: {
      schemaVersion: 1,
      status: 'passed',
      actual,
      checkedFiles: mode === 'files' ? 614 : 615,
      candidateDigest: cd,
      artifactDigest: candidate.artifactDigest,
      observedAt: time,
    },
    operations: ops,
  };
  expect(ops.targets).toHaveLength(18);
  if (mode === 'scope') ops.targets.pop();
  const files: Record<string, unknown> = {
    'candidate.json': candidate,
    'preparation.json': snapshot,
    'qualification.json': q,
    'reobservation.json': obs,
  };
  const inputs = body.slice(
    body.indexOf('const repository ='),
    body.indexOf('async function originalEvidence'),
  );
  const evidence = body.slice(
    body.indexOf('async function publicEvidence'),
    body.indexOf('const existing ='),
  );
  const script = new Script(
    '(async()=>{' + inputs + evidence + 'await actualDeployment();return publicEvidence()})()',
  );
  const status = {
    id: 24619316464,
    created_at: '2026-12-12T04:18:38Z',
    environment: 'github-pages',
    environment_url: site,
    state: 'success',
    log_url: 'https://github.com/' + repo + '/actions/runs/48917898308/job/150489543359',
  };
  const deployment = {
    id: mode === 'newer' ? 8489665449 : 8489665448,
    sha: source,
    ref: 'main',
    environment: 'github-pages',
    created_at: actual.createdAt,
  };
  return (await script.runInNewContext({
    createHash,
    process: { env: { GH_TOKEN: 'test' } },
    Buffer,
    AbortSignal,
    fetch: async (url: string) =>
      new Response(JSON.stringify(url.includes('statuses') ? [status] : [deployment])),
    readFile: async (name: string) => Buffer.from(JSON.stringify(files[name.split('/').pop()!])),
    writeFile: () => {},
  })) as unknown;
}
it('builds a verified v2 record bound to the original deployment and later observations', async () => {
  const record = AppRecordSchema.parse(await run('valid'));
  expect(record.candidate.recipe.sourceCommit).toBe(source);
  expect(record.observedAt).toBe(time);
  expect(record.deploymentId).toBe(actual.deploymentId);
});
it.each(['newer', 'wrong-observer', 'files', 'scope', 'expired'])(
  'stops before recording %s',
  async (mode) => {
    await expect(run(mode)).rejects.toThrow();
  },
);
async function exerciseWriter(mode: string, posts: string[]) {
  const record = AppRecordSchema.parse(await run('valid'));
  const currentSha = 'c'.repeat(40);
  const annotation = 'd'.repeat(40);
  const tag = 'tsumucode-app-48917898308-8489665448';
  const env = {
    GH_TOKEN: 'synthetic',
    GITHUB_SHA: currentSha,
    GITHUB_REPOSITORY: repo,
    GITHUB_REF: 'refs/heads/main',
    GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_RUN_ID: '111',
    GITHUB_RUN_NUMBER: mode === 'later' ? '2' : '1',
    GITHUB_RUN_ATTEMPT: '1',
  };
  const identity = { id: 1303564490, full_name: repo };
  const current = {
    id: 111,
    head_repository: identity,
    repository: identity,
    workflow_id: 333,
    path,
    run_number: Number(env.GITHUB_RUN_NUMBER),
    run_attempt: 1,
    status: 'in_progress',
    conclusion: null,
    head_sha: currentSha,
    event: 'workflow_dispatch',
    head_branch: 'main',
  };
  const ref = { ref: 'refs/tags/' + tag, object: { type: 'tag', sha: annotation } };
  const json = (row: unknown, status = 200) => new Response(JSON.stringify(row), { status });
  let exists = mode === 'conflict' || mode === 'reuse';
  let deploymentReads = 0;
  const object = {
    sha: annotation,
    tag,
    message: mode === 'conflict' ? '{}' : JSON.stringify(record),
    object: { type: 'commit', sha: source },
    tagger: {
      name: 'github-actions[bot]',
      email: '41898282+github-actions[bot]@users.noreply.github.com',
    },
  };
  const fetch = async (url: string, options: RequestInit) => {
    const relative = url.slice(('https://api.github.com/repos/' + repo).length);
    if (options.method === 'POST') {
      if (typeof options.body !== 'string') throw Error('Expected a JSON body');
      posts.push(relative);
      if (relative === '/git/tags') {
        expect(JSON.parse(options.body)).toEqual({
          tag,
          message: JSON.stringify(record),
          object: source,
          type: 'commit',
          tagger: object.tagger,
        });
        return json(object, 201);
      }
      expect(relative).toBe('/git/refs');
      expect(JSON.parse(options.body)).toEqual({ ref: ref.ref, sha: annotation });
      exists = mode !== 'lost-absent';
      if (mode.startsWith('lost-')) throw Error('transport failure');
      return json(ref, 201);
    }
    if (relative === '/actions/runs/48917898308')
      return json({
        ...current,
        id: 48917898308,
        workflow_id: 315500203,
        path: '.github/workflows/pages.yml',
        head_sha: source,
        status: 'completed',
        conclusion: 'failure',
      });
    if (relative === '/actions/runs/48937028392')
      return json({
        ...current,
        id: 48937028392,
        workflow_id: 450752160,
        path: '.github/workflows/observe-deployment-8489665448.yml',
        head_sha: observer,
        status: 'completed',
        conclusion: 'success',
      });
    if (relative === '/actions/runs/111') return json(current);
    if (relative === '/actions/workflows/333/runs?per_page=100')
      return json({ total_count: 1, workflow_runs: [current] });
    if (relative === '/git/ref/heads/main')
      return json({ ref: 'refs/heads/main', object: { type: 'commit', sha: currentSha } });
    if (relative.startsWith('/deployments?')) {
      deploymentReads++;
      const moved =
        (mode === 'before-tag' && deploymentReads === 2) ||
        (mode === 'before-ref' && deploymentReads === 3);
      return json([
        {
          id: moved ? 5 : 8489665448,
          sha: source,
          ref: 'main',
          environment: 'github-pages',
          created_at: actual.createdAt,
        },
      ]);
    }
    if (relative.startsWith('/deployments/8489665448/statuses'))
      return json([
        {
          id: 24619316464,
          created_at: '2026-12-12T04:18:38Z',
          state: 'success',
          environment_url: site,
          environment: 'github-pages',
          log_url: 'https://github.com/' + repo + '/actions/runs/48917898308/job/150489543359',
        },
      ]);
    if (relative === '/git/ref/tags/' + tag) return exists ? json(ref) : json({}, 404);
    if (relative === '/git/tags/' + annotation) return json(object);
    throw Error('Unexpected read ' + relative);
  };
  // Exercise the workflow's unmodified write and reconciliation branches with a validated record.
  const writer =
    body.slice(0, body.indexOf('async function originalEvidence')) +
    body.slice(body.indexOf('const actualDeployment ='));
  const script = new Script('(async()=>{' + writer + '})()');
  await script.runInNewContext({
    createHash,
    process: { env },
    Buffer,
    AbortSignal,
    fetch,
    console,
    setTimeout: (fn: () => void) => {
      fn();
    },
    writeFile: () => {},
    originalEvidence: () => {},
    publicEvidence: () => record,
  });
}
it.each(['create', 'lost-visible', 'reuse'])(
  'records %s without repeating a POST',
  async (mode) => {
    const posts: string[] = [];
    await exerciseWriter(mode, posts);
    expect(posts).toEqual(mode === 'reuse' ? [] : ['/git/tags', '/git/refs']);
  },
);
it.each([
  ['later', 0],
  ['conflict', 0],
  ['before-tag', 0],
  ['before-ref', 1],
  ['lost-absent', 2],
] as const)('rejects %s after %i POSTs', async (mode, count) => {
  const posts: string[] = [];
  await expect(exerciseWriter(mode, posts)).rejects.toThrow();
  expect(posts).toHaveLength(count);
});
