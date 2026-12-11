// Only this built-in-only entrypoint receives the Actions read credential.
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const first = { run: 42929117936, source: 'b9306eb3414e69a2068603cfdbf2706ebe4e9284' };
const retirement = { run: 44287505917, source: '820f572c29d6477b722394c29349d57611931855' };
export const archives = [
  {
    ...first,
    id: '13816160734',
    name: 'candidate-metadata-42929117936-1',
    size: 693996,
    digest: 'd027d2a742ff6106ef42575651fc68f86813329cb7006756229af1b92b591729',
  },
  {
    ...first,
    id: '13820014017',
    name: 'qualification-42929117936-1',
    size: 2107,
    digest: 'b3b95aa76a554946707369e392966222539f6e554dd61115d0b0545fce83c9ee',
  },
  {
    ...retirement,
    id: '14419947400',
    name: 'candidate-metadata-44287505917-1',
    size: 605818,
    digest: '889307fbc668263d32e0d610e72f826e18959ce0a2b39f4d73ca9963f7487b0c',
  },
  {
    ...retirement,
    id: '14430180591',
    name: 'qualification-44287505917-2',
    size: 3679,
    digest: '7a8fa05ef40e6ebb1f5fb037b1de8f0f5519e5b06bcfa250e38174fad7a1d05a',
  },
] as const;
type Archive = (typeof archives)[number];
const repositoryId = 1303564490;
const api = 'https://api.github.com/repos/santa928/tsumucode/actions/artifacts/';

export function checkArchiveMetadata(pin: Archive, value: unknown, now: number) {
  const row = value as Record<string, unknown> | null;
  const run = row?.workflow_run as Record<string, unknown> | undefined;
  if (
    !row ||
    row.id !== Number(pin.id) ||
    row.name !== pin.name ||
    row.size_in_bytes !== pin.size ||
    row.digest !== 'sha256:' + pin.digest ||
    row.expired !== false ||
    !(typeof row.expires_at === 'string' && Date.parse(row.expires_at) > now) ||
    row.url !== api + pin.id ||
    row.archive_download_url !== api + pin.id + '/zip' ||
    run?.id !== pin.run ||
    run.head_sha !== pin.source ||
    run.head_branch !== 'main' ||
    run.repository_id !== repositoryId ||
    run.head_repository_id !== repositoryId
  )
    throw Error('Historical artifact provenance differs: ' + pin.id);
}

// Only the authenticated fixed GitHub endpoint can issue this short-lived redirect.
export function archiveLocation(header: string | null) {
  const url = new URL(header ?? '');
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    !/^(?:[a-z0-9]+\.blob\.core\.windows\.net|results-receiver\.actions\.githubusercontent\.com)$/u.test(
      url.hostname,
    )
  )
    throw Error('Unexpected archive service');
  return url;
}
async function bounded(response: Response, limit: number) {
  if (response.status !== 200 || !response.body)
    throw Error('Missing historical artifact response');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks);
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        throw Error('Oversized historical response');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}
async function download() {
  const token = process.env.GH_TOKEN;
  if (!token) throw Error('Missing read credential');
  const headers = {
    Authorization: 'Bearer ' + token,
    'X-GitHub-Api-Version': '2022-11-28',
    Accept: 'application/vnd.github+json',
  };
  for (const pin of archives) {
    const request = { headers, signal: AbortSignal.timeout(30000), redirect: 'manual' as const };
    const metadata = await bounded(await fetch(api + pin.id, request), 64 * 1024);
    checkArchiveMetadata(pin, JSON.parse(metadata.toString('utf8')) as unknown, Date.now());
    const redirect = await fetch(api + pin.id + '/zip', request);
    await redirect.body?.cancel();
    if (redirect.status !== 302) throw Error('Missing authenticated archive redirect');
    const bytes = await bounded(
      await fetch(archiveLocation(redirect.headers.get('location')), {
        redirect: 'error',
        signal: request.signal,
        credentials: 'omit',
      }),
      pin.size,
    );
    if (
      bytes.length !== pin.size ||
      createHash('sha256').update(bytes).digest('hex') !== pin.digest
    )
      throw Error('Historical ZIP differs: ' + pin.id);
    await writeFile('/archives/' + pin.id + '.zip', bytes, { flag: 'wx', mode: 0o600 });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await download();
  } catch {
    process.stderr.write('Historical archive acquisition failed\n');
    process.exitCode = 1;
  }
}
