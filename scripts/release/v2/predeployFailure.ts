import { z } from 'zod';
import { hashBytes } from './identity';

const incidents = [
  {
    id: 7675216444,
    source: '9d00cd6dfd12f096c87d486175acdcd6d9795c67',
    run: 42758114561,
    job: 129670621435,
    parentId: 7593230441,
    parentSha: 'eb2fe6f8e06409569f173efb2fe6275c46a535cf',
    statusIds: [21828353186, 21828345728, 21828344399, 21828344164, 21828342972],
    pagesHash: 'e26a0e10dab9c29325a372569809691feb3084c39c7d1892ef39d15d12b4aa00',
    publisherHash: 'b0e7d952930b3ca64dd4677140bd98f96b5b5d71333d9c60b690b52abf207365',
  },
  {
    id: 8475102583,
    source: '25ee91791d77a715520fcd38890a80801bb6b31e',
    run: 48793239354,
    job: 150078720373,
    parentId: 7883955817,
    parentSha: '820f572c29d6477b722394c29349d57611931855',
    statusIds: [24572253621, 24572238169, 24572233647, 24572233487, 24572231504],
    statusTimes: [
      '2026-12-11T15:20:20Z',
      '2026-12-11T15:20:12Z',
      '2026-12-11T15:20:09Z',
      '2026-12-11T15:20:09Z',
      '2026-12-11T15:20:08Z',
    ],
    pagesHash: 'ce9df1bce065087a9cadbf463ba4f2f651bd0e7507fce5b3079486be3bd93389',
    publisherHash: '90e6e3fee6aee173b437270a3fe8e4318c276c36a0bad77216b2d62168dd74a6',
  },
] as const;
const repositoryName = 'santa928/tsumucode';
export function isKnownPredeployFailure(id: number): boolean {
  return incidents.some((incident) => incident.id === id);
}
function incidentFor(deployment: unknown) {
  const { id } = z.object({ id: z.number().int() }).parse(deployment);
  const incident = incidents.find((incident) => incident.id === id);
  if (!incident) throw new Error('Unknown pre-deploy failure');
  return incident;
}
const expectedSteps = [
  ['Set up job', 'success'],
  ['Download exact same-run public bytes', 'success'],
  ['Download exact same-run build metadata', 'success'],
  ['Download pinned same-run aggregate qualification', 'success'],
  ['Recheck fixed bytes and actual parent after Environment', 'failure'],
  ['Package the same verified files for Pages', 'skipped'],
  ['Deploy the same verified files', 'skipped'],
  ['Complete job', 'success'],
] as const;
/** Only the pinned incidents whose Pages packaging and deployment never ran. */
export async function verifyKnownPredeployFailure(
  repository: string,
  deployment: unknown,
  read: (url: string) => Promise<unknown>,
): Promise<void> {
  if (repository !== repositoryName) throw new Error('Unexpected pre-deploy repository');
  const incident = incidentFor(deployment);
  const { id, source, run, job } = incident;
  const jobUrl =
    'https://github.com/' + repository + '/actions/runs/' + String(run) + '/job/' + String(job);
  z.object({
    id: z.literal(id),
    sha: z.literal(source),
    ref: z.literal('main'),
    environment: z.literal('github-pages'),
  }).parse(deployment);
  const api = 'https://api.github.com/repos/' + repository;
  const statuses = z
    .array(
      z.object({
        id: z.number().int(),
        state: z.string(),
        log_url: z.literal(jobUrl),
        environment_url: z.literal(''),
        created_at: z.string().optional(),
        updated_at: z.string().optional(),
      }),
    )
    .length(5)
    .parse(await read(api + '/deployments/' + String(id) + '/statuses?per_page=100'));
  const expectedStates = ['failure', 'in_progress', 'queued', 'queued', 'waiting'];
  if (
    statuses.some(
      (status, index) =>
        status.id !== incident.statusIds[index] ||
        status.state !== expectedStates[index] ||
        ('statusTimes' in incident &&
          (status.created_at !== incident.statusTimes[index] ||
            status.updated_at !== incident.statusTimes[index])),
    )
  )
    throw new Error('Pre-deploy status history differs');
  const runSchema = z.object({
    id: z.literal(run),
    run_attempt: z.literal(1),
    workflow_id: z.literal(315500203),
    path: z.literal('.github/workflows/pages.yml'),
    head_sha: z.literal(source),
    event: z.literal('workflow_dispatch'),
    head_branch: z.literal('main'),
    status: z.literal('completed'),
    conclusion: z.literal('failure'),
  });
  runSchema.parse(await read(api + '/actions/runs/' + String(run)));
  runSchema.parse(await read(api + '/actions/runs/' + String(run) + '/attempts/1'));
  const actualJob = z
    .object({
      id: z.literal(job),
      run_id: z.literal(run),
      run_attempt: z.literal(1),
      head_sha: z.literal(source),
      name: z.literal('publish / deploy'),
      status: z.literal('completed'),
      conclusion: z.literal('failure'),
      steps: z
        .array(
          z.object({
            name: z.string(),
            number: z.number().int(),
            status: z.literal('completed'),
            conclusion: z.string(),
          }),
        )
        .length(expectedSteps.length),
    })
    .parse(await read(api + '/actions/jobs/' + String(job)));
  if (
    actualJob.steps.some(
      (step, index) =>
        step.number !== index + 1 ||
        step.name !== expectedSteps[index]![0] ||
        step.conclusion !== expectedSteps[index]![1],
    )
  )
    throw new Error('Pre-deploy job steps differ');
  for (const [file, digest] of [
    ['pages.yml', incident.pagesHash],
    ['release-v2-publish.yml', incident.publisherHash],
  ] as const) {
    const original = z
      .object({ encoding: z.literal('base64'), content: z.string().max(100000) })
      .parse(await read(api + '/contents/.github/workflows/' + file + '?ref=' + source));
    const encoded = original.content.replace(/\s/gu, '');
    const bytes = Buffer.from(encoded, 'base64');
    if (bytes.toString('base64') !== encoded || hashBytes(bytes) !== digest)
      throw new Error('Pre-deploy workflow bytes differ');
  }
}

/** 既知失敗の直前にある固定親以外は、成功していても回復候補にしない。 */
export async function recoverKnownPredeployParent(
  repository: string,
  deployment: unknown,
  read: (url: string) => Promise<unknown>,
) {
  await verifyKnownPredeployFailure(repository, deployment, read);
  const incident = incidentFor(deployment);
  const pair = z
    .array(
      z.object({
        id: z.number().int().positive(),
        sha: z.string(),
        created_at: z.iso.datetime().optional(),
        ref: z.string(),
        environment: z.string(),
      }),
    )
    .length(2)
    .parse(
      await read(
        'https://api.github.com/repos/' +
          repository +
          '/deployments?environment=github-pages&per_page=2',
      ),
    );
  if (
    pair[0]!.id !== incident.id ||
    pair[0]!.sha !== incident.source ||
    pair[0]!.ref !== 'main' ||
    pair[0]!.environment !== 'github-pages'
  )
    throw new Error('Pre-deploy failure is no longer latest');
  const parent = pair[1]!;
  if (
    parent.id !== incident.parentId ||
    parent.sha !== incident.parentSha ||
    parent.ref !== 'main' ||
    parent.environment !== 'github-pages'
  )
    throw new Error('Pre-deploy parent differs');
  if (incident.id === 8475102583) {
    const statuses = z
      .array(z.unknown())
      .min(1)
      .parse(
        await read(
          'https://api.github.com/repos/' + repository + '/deployments/7883955817/statuses',
        ),
      );
    z.object({
      id: z.literal(22524515747),
      state: z.literal('success'),
      created_at: z.literal('2026-11-18T13:00:52Z'),
      log_url: z.literal(
        'https://github.com/santa928/tsumucode/actions/runs/44287505917/job/134819093526',
      ),
      environment_url: z.literal('https://santa928.github.io/tsumucode/'),
    }).parse(statuses[0]);
  }
  return parent;
}
