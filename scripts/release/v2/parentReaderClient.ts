import { get } from 'node:http';
import { Readable } from 'node:stream';
import { fetchBytes } from './captureBaseline';

const api = 'https://api.github.com/repos/santa928/tsumucode/';
export async function readParentJson(socketPath: string, url: string): Promise<unknown> {
  if (!url.startsWith(api)) throw Error('Unexpected parent repository');
  const bytes = await fetchBytes(
    url,
    (_url, init) =>
      new Promise((resolve, reject) => {
        get(
          {
            socketPath,
            path: url.slice(api.length - 1),
            signal: init.signal ?? undefined,
            agent: false,
          },
          (res) => {
            const headers = new Headers();
            for (const name of ['x-ratelimit-remaining', 'x-ratelimit-reset', 'retry-after']) {
              const value = res.headers[name];
              if (typeof value === 'string') headers.set(name, value);
            }
            resolve(
              new Response(Readable.toWeb(res) as ReadableStream<Uint8Array<ArrayBuffer>>, {
                status: res.statusCode ?? 500,
                headers,
              }),
            );
          },
        ).on('error', reject);
      }),
  );
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
}
