import path from 'node:path';
import { unzipSync } from 'fflate';
import { readBoundedRegularFile } from './boundedFile';
import { hashBytes } from './identity';
import { parseUniqueHistoryJson } from './uniqueHistoryJson';
import { archives } from './recordedArchiveTransport';

// Check the complete ZIP before decompression. Never extract a path or copy reports into a bundle.
export async function readPythonFirstArchive(
  directory: string,
  id: (typeof archives)[number]['id'],
) {
  const bytes = await readBoundedRegularFile(path.join(directory, id + '.zip'), 1024 * 1024);
  if (hashBytes(bytes) !== archives.find((row) => row.id === id)?.digest)
    throw Error('Recorded archive bytes differ: ' + id);
  const metadata = id === '13816160734' || id === '14419947400';
  const names = metadata
    ? ['preparation.json', 'execution-plan.json', 'candidate.json', 'baseline.json']
    : ['qualification.json'];
  const files = unzipSync(bytes, { filter: (row) => names.includes(row.name) });
  const read = (name: string) => {
    const file = files[name];
    if (!file) throw Error('Missing historical member: ' + name);
    return parseUniqueHistoryJson(new TextDecoder('utf-8', { fatal: true }).decode(file));
  };
  return metadata
    ? {
        snapshot: read('preparation.json'),
        executionPlan: read('execution-plan.json'),
        candidate: read('candidate.json'),
        capturedBaseline: read('baseline.json'),
      }
    : read('qualification.json');
}
