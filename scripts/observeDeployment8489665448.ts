// Mounted in an ignored sibling of scripts in the deployed checkout. No GitHub credential enters this process.
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { z } from 'zod';
import { QualificationSchema } from '../scripts/release/v2/admission';
import { parseActualDeployment } from '../scripts/release/v2/baseline';
import { readRecipe } from '../scripts/release/v2/candidate';
import { hashArtifact, hashValue } from '../scripts/release/v2/identity';
import { readParentJson } from '../scripts/release/v2/parentReaderClient';
import { verifyPublicDeployment } from '../scripts/release/v2/publication';
import { publicationTransport } from '../scripts/release/v2/publicationService';
import { observePublishedOperations } from '../scripts/release/v2/publishedOperations';
import { loadExecutionBundle, readJson } from '../scripts/release/v2/runner';

const repository = 'santa928/tsumucode';
const release = '48917898308';
const source = 'ee259c15ce48ecd63cd18ac4cc4ee6d492d40c91';
const site = 'https://santa928.github.io/tsumucode/';
const workflow =
  repository + '/.github/workflows/observe-deployment-8489665448.yml@refs/heads/main';
export function assertObserver(env: NodeJS.ProcessEnv) {
  if (
    env.GITHUB_REPOSITORY !== repository ||
    env.GITHUB_REF !== 'refs/heads/main' ||
    env.GITHUB_WORKFLOW_REF !== workflow ||
    env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
    env.GITHUB_JOB !== 'report' ||
    env.GITHUB_RUN_ID === release
  )
    throw Error('Wrong observer identity');
  return {
    workflow,
    runId: z
      .string()
      .regex(/^[1-9]\d*$/u)
      .parse(env.GITHUB_RUN_ID),
    attempt: z
      .string()
      .regex(/^[1-9]\d*$/u)
      .parse(env.GITHUB_RUN_ATTEMPT),
    workflowHead: z
      .string()
      .regex(/^[a-f0-9]{40}$/u)
      .parse(env.GITHUB_SHA),
    job: 'report',
  };
}
export async function readSubject(read: (route: string) => Promise<unknown>) {
  const [deployment] = z
    .tuple([
      z
        .object({
          id: z.literal(8489665448),
          sha: z.literal(source),
          created_at: z.literal('2026-12-12T04:18:18Z'),
        })
        .loose(),
    ])
    .parse(await read('/deployments?environment=github-pages&per_page=1'));
  const [status] = z
    .array(z.object({}).loose())
    .min(1)
    .parse(await read('/deployments/8489665448/statuses'));
  z.object({
    id: z.literal(24619316464),
    created_at: z.literal('2026-12-12T04:18:38Z'),
    log_url: z.literal(
      'https://github.com/' + repository + '/actions/runs/' + release + '/job/150489543359',
    ),
  }).parse(status);
  return {
    repository,
    ...parseActualDeployment(deployment, status, repository, site),
    createdAt: deployment.created_at,
  };
}
async function browserReport(list: boolean) {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      'node_modules/@playwright/test/cli.js',
      'test',
      '--config',
      'playwright.published.config.ts',
      ...(list ? ['--list'] : []),
      '--reporter=json',
    ],
    {
      env: { ...process.env, TSUMUCODE_PUBLISHED_OPERATIONS: '1' },
      encoding: 'buffer',
      maxBuffer: 16 * 1024 * 1024,
      timeout: list ? 30000 : 15 * 60 * 1000,
      killSignal: 'SIGINT',
    },
  );
  return stdout;
}
async function observe() {
  const observer = assertObserver(process.env);
  const { candidate, snapshot } = await loadExecutionBundle('.');
  const qualification = QualificationSchema.parse(await readJson('.release-v2/qualification.json'));
  const recipe = await readRecipe('.', source, '/tsumucode/');
  const candidateDigest = hashValue(candidate);
  if (
    candidate.repository !== repository ||
    candidate.runId !== release ||
    candidate.artifactId !== '16592695399' ||
    candidate.buildAttempt !== 1 ||
    candidate.buildJobId !== 'build' ||
    hashValue(recipe) !== hashValue(candidate.recipe) ||
    qualification.candidateDigest !== candidateDigest ||
    qualification.technical.candidateDigest !== candidateDigest ||
    qualification.technical.buildAttempt !== candidate.buildAttempt ||
    hashValue(qualification.parent) !== hashValue(snapshot.plan.parent)
  )
    throw Error('Release input binding differs');
  const actual = () =>
    readSubject((route) =>
      readParentJson('/run/parent/read.sock', 'https://api.github.com/repos/' + repository + route),
    );
  const before = await actual();
  if (
    Date.parse(qualification.qualifiedAt) > Date.parse(before.createdAt) ||
    Date.parse(qualification.technical.expiresAt) <= Date.parse(before.createdAt)
  )
    throw Error('Qualification invalid at deployment');
  const files = await hashArtifact('dist');
  const fetchPublic = publicationTransport({}).publicFile;
  const sizes = new Map(files.files.map((file) => [file.path, file.bytes]));
  const smoke = await verifyPublicDeployment(
    candidate,
    files,
    actual,
    (relative) => {
      const size = sizes.get(relative);
      if (size === undefined) throw Error('Unknown public file');
      return fetchPublic(
        new URL(relative.split('/').map(encodeURIComponent).join('/'), site).href,
        size,
      );
    },
    new Date().toISOString(),
  );
  const start = await actual();
  if (hashValue(start) !== hashValue(smoke.actual))
    throw Error('Deployment moved after byte verification');
  const collection: unknown = JSON.parse((await browserReport(true)).toString('utf8'));
  const executed = await browserReport(false);
  if (hashValue(await actual()) !== hashValue(start))
    throw Error('Deployment moved during operations');
  const operations = observePublishedOperations(
    candidate,
    snapshot.inventory,
    start,
    collection,
    executed,
    new Date().toISOString(),
  );
  await writeFile(
    '.release-v2/reobservation.json',
    JSON.stringify({
      schemaVersion: 1,
      kind: 'post-deployment-reobservation',
      observer,
      subject: start,
      qualificationDigest: hashValue(qualification),
      candidateDigest,
      smoke,
      operations,
    }) + '\n',
    { flag: 'wx' },
  );
  console.log(
    'Reobserved',
    smoke.checkedFiles,
    'published files and',
    operations.targets.length,
    'public operations.',
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  observe().catch((error: unknown) => {
    // Browser subprocess errors can include raw report data. Keep that private.
    console.error(
      error instanceof Error && !('stdout' in error)
        ? error.message.slice(0, 300)
        : 'Public browser observation failed',
    );
    process.exitCode = 1;
  });
