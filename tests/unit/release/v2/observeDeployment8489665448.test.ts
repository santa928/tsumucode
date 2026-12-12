import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { assertObserver, readSubject } from '../../../../scripts/observeDeployment8489665448';

const site = 'https://santa928.github.io/tsumucode/';
const subjectSha = 'ee259c15ce48ecd63cd18ac4cc4ee6d492d40c91';
const deployment = {
  id: 8489665448,
  sha: subjectSha,
  ref: 'main',
  environment: 'github-pages',
  created_at: '2026-12-12T04:18:18Z',
};
const status = {
  id: 24619316464,
  state: 'success',
  environment_url: site,
  log_url: 'https://github.com/santa928/tsumucode/actions/runs/48917898308/job/150489543359',
  created_at: '2026-12-12T04:18:38Z',
};
const read =
  (first = deployment, latest = status) =>
  async (relative: string) => {
    if (relative === '/deployments?environment=github-pages&per_page=1') return [first];
    if (relative === '/deployments/8489665448/statuses') return [latest];
    throw Error('Unexpected route');
  };
const producer = {
  GITHUB_REPOSITORY: 'santa928/tsumucode',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_RUN_ID: '5555',
  GITHUB_RUN_ATTEMPT: '1',
  GITHUB_JOB: 'report',
  GITHUB_SHA: 'a'.repeat(40),
  GITHUB_WORKFLOW_REF:
    'santa928/tsumucode/.github/workflows/observe-deployment-8489665448.yml@refs/heads/main',
};
describe('post-deployment observation', () => {
  it('retains the original deployment and separate real producer', async () => {
    expect((await readSubject(read())).runId).toBe('48917898308');
    expect(assertObserver(producer)).toMatchObject({
      runId: '5555',
      workflowHead: producer.GITHUB_SHA,
    });
  });
  it('rejects another source, deployment, status or deploy job', async () => {
    for (const wrong of [
      { ...deployment, id: 6 },
      { ...deployment, sha: 'b'.repeat(40) },
    ])
      await expect(readSubject(read(wrong))).rejects.toThrow();
    for (const wrong of [
      { ...status, id: 6 },
      { ...status, state: 'failure' },
      { ...status, log_url: status.log_url + '0' },
    ])
      await expect(readSubject(read(deployment, wrong))).rejects.toThrow();
  });
  it('rejects another workflow, branch, or an observer impersonating the release', () => {
    for (const replacement of [
      { GITHUB_RUN_ID: '48917898308' },
      { GITHUB_REF: 'refs/heads/other' },
      { GITHUB_WORKFLOW_REF: 'other' },
      { GITHUB_JOB: 'record' },
      { GITHUB_EVENT_NAME: 'push' },
    ])
      expect(() => assertObserver({ ...producer, ...replacement })).toThrow();
  });
  it('exposes only the manual read-only observer, with separate frozen source', () => {
    const raw = readFileSync('.github/workflows/observe-deployment-8489665448.yml', 'utf8');
    const workflow = parse(raw) as {
      on: Record<string, unknown>;
      concurrency: { group: string };
      permissions: Record<string, string>;
      jobs: {
        report: {
          permissions: Record<string, string>;
          environment?: string;
          steps: { name?: string; run?: string; with?: Record<string, unknown> }[];
        };
      };
    };
    expect(workflow.concurrency.group).toBe('observe-deployment-8489665448');
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
    expect(workflow.permissions).toEqual({});
    expect(Object.keys(workflow.jobs)).toEqual(['report']);
    expect(workflow.jobs.report.permissions).toEqual({
      contents: 'read',
      actions: 'read',
      deployments: 'read',
    });
    expect(workflow.jobs.report.environment).toBeUndefined();
    expect(raw).not.toMatch(
      /pages: write|contents: write|id-token: write|deploy-pages|upload-pages|GITHUB_RUN_ID: ['"]?48917898308/u,
    );
    const steps = workflow.jobs.report.steps;
    expect(steps.find((s) => s.with?.path === 'source')?.with).toMatchObject({
      ref: subjectSha,
      'persist-credentials': false,
      'fetch-depth': 0,
    });
    const observer = steps.find((s) => s.name === 'Observe deployed bytes and operations');
    expect(observer?.run).toContain('frozen-public-observer');
    expect(observer?.run).not.toMatch(/GH_TOKEN|GITHUB_TOKEN|github\.token|docker\.sock/u);
  });
});
