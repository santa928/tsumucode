// Standalone credential holder. The verification image can only reach its private Unix socket.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';

const api = 'https://api.github.com/repos/santa928/tsumucode';
const list = '/deployments?environment=github-pages&per_page=';
const incidents = [
  {
    id: 7675216444,
    parent: 7593230441,
    run: 42758114561,
    job: 129670621435,
    sha: '9d00cd6dfd12f096c87d486175acdcd6d9795c67',
  },
  {
    id: 8475102583,
    parent: 7883955817,
    run: 48793239354,
    job: 150078720373,
    sha: '25ee91791d77a715520fcd38890a80801bb6b31e',
  },
] as const;

type Incident = (typeof incidents)[number];
function incidentPaths({ id, run, job, sha }: Incident) {
  return [
    '/deployments/' + String(id) + '/statuses?per_page=100',
    '/actions/runs/' + String(run),
    '/actions/runs/' + String(run) + '/attempts/1',
    '/actions/jobs/' + String(job),
    '/contents/.github/workflows/pages.yml?ref=' + sha,
    '/contents/.github/workflows/release-v2-publish.yml?ref=' + sha,
  ];
}

async function readBody(response: Response) {
  if (!response.body) throw Error('Missing GitHub response');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks);
      size += value.length;
      if (size > 16 * 1024 * 1024) {
        void reader.cancel().catch(() => {});
        throw Error('Oversized GitHub response');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export function createParentReader(token: string, get: typeof fetch = fetch) {
  if (!token) throw Error('Missing parent read credential');
  let incident: Incident | undefined;
  let busy = false;
  const permitted = new Set<string>([list + '1']);
  // One capture currently needs at most 18 sequential reads. Allow its bounded transient retries.
  let remaining = 54;
  let denial: number | undefined;
  async function handle(request: IncomingMessage, response: ServerResponse) {
    const route = request.url ?? '';
    if (request.method !== 'GET' || !permitted.has(route)) {
      response.writeHead(400).end();
      return;
    }
    if (denial !== undefined || remaining === 0) {
      response.writeHead(denial ?? 429).end();
      return;
    }
    if (busy) {
      response.writeHead(409).end();
      return;
    }
    busy = true;
    remaining--;
    try {
      const upstream = await get(api + route, {
        method: 'GET',
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/vnd.github+json',
          'Cache-Control': 'no-cache',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      if (upstream.status !== 200) {
        if ([401, 403, 429].includes(upstream.status)) denial = upstream.status;
        void upstream.body?.cancel().catch(() => {});
        for (const name of ['x-ratelimit-remaining', 'x-ratelimit-reset', 'retry-after']) {
          const value = upstream.headers.get(name);
          if (value && /^[0-9]{1,12}$/u.test(value)) response.setHeader(name, value);
        }
        response.writeHead(upstream.status >= 400 ? upstream.status : 500).end();
        return;
      }
      const bytes = await readBody(upstream);
      if (route.startsWith(list)) {
        permitted.clear();
        permitted.add(list + '1');
        const deployments: unknown = JSON.parse(bytes.toString('utf8'));
        if (!Array.isArray(deployments) || deployments.length !== (route === list + '1' ? 1 : 2))
          throw Error('Invalid Pages deployment list');
        const ids = deployments.map((row: unknown) => {
          const id = (row as { id?: number } | null)?.id;
          if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0)
            throw Error('Invalid Pages deployment identity');
          return id;
        });
        if (route === list + '2') {
          if (!incident || ids[0] !== incident.id || ids[1] !== incident.parent)
            throw Error('Changed pre-deployment parent');
          permitted.add('/deployments/' + String(incident.parent) + '/statuses');
        } else {
          incident = incidents.find(({ id }) => id === ids[0]);
          if (!incident) permitted.add('/deployments/' + String(ids[0]) + '/statuses');
        }
        if (incident) {
          permitted.add(list + '2');
          for (const entry of incidentPaths(incident)) permitted.add(entry);
        }
      }
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(bytes);
    } catch {
      // A transport failure is terminal. Never forward tokens, upstream errors or redirects.
      response.writeHead(500).end();
    } finally {
      busy = false;
    }
  }
  const server = createServer((request, response) => {
    void handle(request, response).catch(() => {
      response.destroy();
    });
  });
  server.maxConnections = 1;
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  createParentReader(process.env.GH_TOKEN ?? '').listen('/run/parent/read.sock');
}
