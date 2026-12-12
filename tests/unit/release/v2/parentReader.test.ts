// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { request } from 'node:http';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParentReader } from '../../../../scripts/release/v2/parentReader';
import { recoverKnownPredeployParent } from '../../../../scripts/release/v2/predeployFailure';
import { evidence, november, december, repository } from './predeployFailureFixture';
import { readParentJson } from '../../../../scripts/release/v2/parentReaderClient';

const api = 'https://api.github.com/repos/santa928/tsumucode';
const list = api + '/deployments?environment=github-pages&per_page=1';
const fetcher = vi.fn<typeof fetch>();
let root: string;
let socket: string;
let reader: ReturnType<typeof createParentReader>;
beforeEach(async () => {
  fetcher.mockReset();
  root = await mkdtemp(join(tmpdir(), 'parent-reader-'));
  socket = join(root, 'read.sock');
  reader = createParentReader('test-only', fetcher);
  reader.listen(socket);
  await once(reader, 'listening');
});
afterEach(async () => {
  await new Promise<void>((resolve) => {
    reader.close(() => {
      resolve();
    });
  });
  await rm(root, { recursive: true, force: true });
});
it('reads each observation afresh and limits status reads to returned Pages deployments', async () => {
  fetcher
    .mockResolvedValueOnce(Response.json([{ id: 12 }]))
    .mockResolvedValueOnce(Response.json([{ state: 'success' }]))
    .mockResolvedValueOnce(Response.json([{ id: 13 }]));
  await expect(readParentJson(socket, list)).resolves.toEqual([{ id: 12 }]);
  await expect(readParentJson(socket, api + '/deployments/12/statuses')).resolves.toEqual([
    { state: 'success' },
  ]);
  await expect(readParentJson(socket, list)).resolves.toEqual([{ id: 13 }]);
  expect(fetcher.mock.calls.map((call) => call[0])).toEqual([
    list,
    api + '/deployments/12/statuses',
    list,
  ]);
  for (const [, init] of fetcher.mock.calls) {
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-only');
    expect(init?.redirect).toBe('error');
  }
});
it('retains both historic incident pins and refuses unrelated or malformed targets before fetch', async () => {
  fetcher.mockResolvedValueOnce(Response.json([{ id: 8475102583 }]));
  await readParentJson(socket, list);
  for (const target of [
    '/actions/jobs/150078720373',
    '/actions/runs/48793239354/attempts/1',
    '/contents/.github/workflows/pages.yml?ref=25ee91791d77a715520fcd38890a80801bb6b31e',
  ]) {
    fetcher.mockResolvedValueOnce(Response.json({ observed: true }));
    await expect(readParentJson(socket, api + target)).resolves.toEqual({ observed: true });
  }
  for (const target of [
    'https://example.org/',
    'https://api.github.com/repos/other/repo/actions/jobs/150078720373',
    api + '/actions/jobs/99',
    api + '/actions/runs/48793239354/attempts/2',
    api + '/deployments/99/statuses',
    api + '/deployments?per_page=1',
    api + '/contents/.github/workflows/pages.yml?ref=main',
    api + '/actions/artifacts',
  ]) {
    await expect(readParentJson(socket, target)).rejects.toThrow();
  }
  fetcher.mockResolvedValueOnce(Response.json([{ id: 7675216444 }]));
  await readParentJson(socket, list);
  fetcher.mockResolvedValueOnce(Response.json({ observed: true }));
  await expect(
    readParentJson(socket, api + '/actions/runs/42758114561/attempts/1'),
  ).resolves.toEqual({ observed: true });
  expect(fetcher).toHaveBeenCalledTimes(6);
});
it('retains a rate-limit denial without retry, response body or credential disclosure', async () => {
  fetcher.mockResolvedValueOnce(
    new Response('private error details', {
      status: 403,
      headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '123' },
    }),
  );
  await expect(readParentJson(socket, list)).rejects.toThrow(/403 .*remaining=0; reset=123/);
  await expect(readParentJson(socket, list)).rejects.toThrow(/403/);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it.each([november, december])(
  'keeps the original parent verification and detects a changed recheck for $id',
  async (pin) => {
    const row = await evidence(pin);
    fetcher.mockImplementation(async (target) => {
      if (typeof target !== 'string') throw Error('Expected fixed GitHub URL');
      const url = target;
      return Response.json(url === list ? [row.deployment] : await row.read(url));
    });
    await readParentJson(socket, list);
    const read = (url: string) => readParentJson(socket, url);
    await expect(
      recoverKnownPredeployParent(repository, row.deployment, read),
    ).resolves.toHaveProperty('id', pin.parentId);
    row.job.steps[6]!.conclusion = 'success';
    await expect(recoverKnownPredeployParent(repository, row.deployment, read)).rejects.toThrow(
      'Pre-deploy job steps differ',
    );
  },
);

it('fails closed on an unexpected response without returning its location or bytes', async () => {
  fetcher.mockResolvedValueOnce(
    new Response(null, { status: 304, headers: { location: 'https://example.org/' } }),
  );
  await expect(readParentJson(socket, list)).rejects.toThrow(/500/);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('rejects writes at the socket before contacting GitHub', async () => {
  const status = await new Promise((resolve, reject) => {
    const req = request(
      {
        socketPath: socket,
        method: 'POST',
        path: '/deployments?environment=github-pages&per_page=1',
      },
      (response) => {
        response.resume();
        resolve(response.statusCode);
      },
    );
    req.on('error', reject).end();
  });
  expect(status).toBe(400);
  expect(fetcher).not.toHaveBeenCalled();
});

it.each([
  [december.id, 99],
  [november.id, november.parentId],
])('revokes historical reads when the adjacent pair changes', async (first, second) => {
  fetcher.mockResolvedValueOnce(Response.json([{ id: december.id }]));
  await readParentJson(socket, list);
  fetcher.mockResolvedValueOnce(Response.json([{ id: first }, { id: second }]));
  await expect(
    readParentJson(socket, api + '/deployments?environment=github-pages&per_page=2'),
  ).rejects.toThrow();
  for (const path of [
    '/actions/jobs/150078720373',
    '/deployments/' + String(second) + '/statuses',
  ]) {
    await expect(readParentJson(socket, api + path)).rejects.toThrow();
  }
  expect(fetcher).toHaveBeenCalledTimes(2);
});
