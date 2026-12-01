import path from 'node:path';
import { unzipSync } from 'fflate';
import { readBoundedRegularFile } from './boundedFile';
import { hashBytes } from './identity';
import { parseUniqueHistoryJson } from './uniqueHistoryJson';

const pins = {
  '13816160734': 'd027d2a742ff6106ef42575651fc68f86813329cb7006756229af1b92b591729',
  '13820014017': 'b3b95aa76a554946707369e392966222539f6e554dd61115d0b0545fce83c9ee',
  '14419947400': '889307fbc668263d32e0d610e72f826e18959ce0a2b39f4d73ca9963f7487b0c',
  '14430180591': '7a8fa05ef40e6ebb1f5fb037b1de8f0f5519e5b06bcfa250e38174fad7a1d05a',
} as const;

// Check the complete ZIP before decompression. Never extract a path or copy reports into a bundle.
export async function readPythonFirstArchive(directory: string, id: keyof typeof pins) {
  const bytes = await readBoundedRegularFile(path.join(directory, id + '.zip'), 1024 * 1024);
  if (hashBytes(bytes) !== pins[id]) throw Error('Recorded archive bytes differ: ' + id);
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
