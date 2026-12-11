// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { repositoryEnvironment } from '../../../../scripts/release/v2/identity';

export const repository = 'santa928/tsumucode';
export const december = {
  id: 8475102583,
  source: '25ee91791d77a715520fcd38890a80801bb6b31e',
  run: 48793239354,
  job: 150078720373,
  parentId: 7883955817,
  parentSha: '820f572c29d6477b722394c29349d57611931855',
  parentRun: '44287505917',
  statusIds: [24572253621, 24572238169, 24572233647, 24572233487, 24572231504],
  times: [
    '2026-12-11T15:20:20Z',
    '2026-12-11T15:20:12Z',
    '2026-12-11T15:20:09Z',
    '2026-12-11T15:20:09Z',
    '2026-12-11T15:20:08Z',
  ],
};
export const november = {
  id: 7675216444,
  source: '9d00cd6dfd12f096c87d486175acdcd6d9795c67',
  run: 42758114561,
  job: 129670621435,
  parentId: 7593230441,
  parentSha: 'eb2fe6f8e06409569f173efb2fe6275c46a535cf',
  parentRun: '42154759825',
  statusIds: [21828353186, 21828345728, 21828344399, 21828344164, 21828342972],
  times: [] as string[],
};
export const prefix = 'https://api.github.com/repos/' + repository;

async function original(file: string, source: string) {
  const env = await repositoryEnvironment(process.cwd());
  return execFileSync('git', ['show', `${source}:${file}`], { env }).toString('base64');
}

export async function evidence(pin = november) {
  const { source } = pin;
  const logUrl =
    'https://github.com/' +
    repository +
    '/actions/runs/' +
    String(pin.run) +
    '/job/' +
    String(pin.job);
  const deployment = { id: pin.id, sha: source, ref: 'main', environment: 'github-pages' };
  const names = [
    'Set up job',
    'Download exact same-run public bytes',
    'Download exact same-run build metadata',
    'Download pinned same-run aggregate qualification',
    'Recheck fixed bytes and actual parent after Environment',
    'Package the same verified files for Pages',
    'Deploy the same verified files',
    'Complete job',
  ];
  const results = [
    'success',
    'success',
    'success',
    'success',
    'failure',
    'skipped',
    'skipped',
    'success',
  ];
  const statuses = ['failure', 'in_progress', 'queued', 'queued', 'waiting'].map(
    (state, index) => ({
      id: pin.statusIds[index],
      created_at: pin.times[index],
      updated_at: pin.times[index],
      state,
      log_url: logUrl,
      environment_url: '',
    }),
  );
  const run = {
    id: pin.run,
    run_attempt: 1,
    workflow_id: 315500203,
    path: '.github/workflows/pages.yml',
    head_sha: source,
    event: 'workflow_dispatch',
    head_branch: 'main',
    status: 'completed',
    conclusion: 'failure',
  };
  const job = {
    id: pin.job,
    run_id: pin.run,
    run_attempt: 1,
    head_sha: source,
    name: 'publish / deploy',
    status: 'completed',
    conclusion: 'failure',
    steps: names.map((name, index) => ({
      name,
      number: index + 1,
      status: 'completed',
      conclusion: results[index],
    })),
  };
  const pages = {
    encoding: 'base64',
    content: await original('.github/workflows/pages.yml', source),
  };
  const publish = {
    encoding: 'base64',
    content: await original('.github/workflows/release-v2-publish.yml', source),
  };
  const responses: Record<string, unknown> = {
    [`${prefix}/deployments/${String(pin.id)}/statuses?per_page=100`]: statuses,
    [`${prefix}/actions/runs/${String(pin.run)}`]: run,
    [`${prefix}/actions/runs/${String(pin.run)}/attempts/1`]: run,
    [`${prefix}/actions/jobs/${String(pin.job)}`]: job,
    [`${prefix}/contents/.github/workflows/pages.yml?ref=${source}`]: pages,
    [`${prefix}/contents/.github/workflows/release-v2-publish.yml?ref=${source}`]: publish,
    [`${prefix}/deployments/7883955817/statuses`]: [
      {
        id: 22524515747,
        state: 'success',
        created_at: '2026-11-18T13:00:52Z',
        log_url: 'https://github.com/santa928/tsumucode/actions/runs/44287505917/job/134819093526',
        environment_url: 'https://santa928.github.io/tsumucode/',
      },
    ],
    [`${prefix}/deployments?environment=github-pages&per_page=2`]: [
      deployment,
      {
        id: pin.parentId,
        sha: pin.parentSha,
        ref: 'main',
        environment: 'github-pages',
      },
    ],
  };
  const read = async (url: string) => {
    if (!(url in responses)) throw Error('Unexpected or missing evidence');
    return responses[url];
  };
  return { deployment, statuses, run, job, pages, publish, responses, read };
}
