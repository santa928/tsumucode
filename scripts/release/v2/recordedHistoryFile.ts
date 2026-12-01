// Only the selected, already published protocol members are forwarded to same-run jobs.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { canonicalJson } from '../../../src/core/persistence/canonicalJson';
import { readBoundedRegularFile } from './boundedFile';
import { hashBytes, hashValue, repositoryEnvironment } from './identity';
import type { MovementInputs } from './movement';
import { readPythonFirstArchive } from './pythonFirstArchives';
import {
  inspectRecordedPythonSuccessor,
  recordedPythonSuccessorSource,
} from './recordedPythonSuccessor';

const exec = promisify(execFile);
export const recordedHistoryMember = '.release-v2/python-successor-history.json.gz';
export const recordedHistoryReference = {
  kind: 'recorded-python-history-reference-v1',
  digest: '6ac021ae3b87357549b89b9fce8a9ad3a1b1c5011fd1d79c354fb8a5f06de4f7',
} as const;
const canonicalSize = 7115025;

async function annotatedTag(root: string, name: string, object: string) {
  const env = {
    ...(await repositoryEnvironment(root)),
    GIT_NO_REPLACE_OBJECTS: '1',
    GIT_NO_LAZY_FETCH: '1',
  };
  const options = { cwd: root, env, encoding: 'utf8' as const, timeout: 10000, maxBuffer: 16384 };
  if (
    (await exec('git', ['rev-parse', '--verify', 'refs/tags/' + name], options)).stdout.trim() !==
    object
  )
    throw Error('Published tag ref differs');
  return (await exec('git', ['cat-file', 'tag', object], options)).stdout;
}

async function recordedMembers(root: string, archives: string) {
  const publication = {
    tagObject: await annotatedTag(
      root,
      'tsumucode-app-44287505917-7883955817',
      '4e2968b18283886dbc311f942245cc23fd9eabfd',
    ),
    bundle: await readPythonFirstArchive(archives, '14419947400'),
    qualification: await readPythonFirstArchive(archives, '14430180591'),
  };
  const pythonFirst = {
    proof: inspectRecordedPythonSuccessor(publication).captured.proof,
    tagObject: await annotatedTag(
      root,
      'tsumucode-app-42929117936-7699435659',
      'fa87f692442cb3876b07ef33e583e29b438dae31',
    ),
    bundle: await readPythonFirstArchive(archives, '13816160734'),
    qualification: await readPythonFirstArchive(archives, '13820014017'),
  };
  return { publication, pythonFirst };
}

function checkBytes(bytes: Buffer) {
  if (bytes.length !== canonicalSize || hashBytes(bytes) !== recordedHistoryReference.digest)
    throw Error('Selected historical release members differ');
}

export async function buildRecordedHistory(root: string, archives: string) {
  const bytes = Buffer.from(canonicalJson(await recordedMembers(root, archives)));
  checkBytes(bytes);
  return gzipSync(bytes);
}

export function parseRecordedHistory(
  compressed: Buffer,
): Awaited<ReturnType<typeof recordedMembers>> {
  const bytes = gunzipSync(compressed, { maxOutputLength: canonicalSize });
  checkBytes(bytes);
  // These are the exact, locally pinned canonical bytes of both recorded publications.
  return JSON.parse(bytes.toString('utf8')) as Awaited<ReturnType<typeof recordedMembers>>;
}

export async function readRecordedHistory(root: string, reference: unknown) {
  if (!reference || hashValue(reference) !== hashValue(recordedHistoryReference))
    throw Error('Missing or different fixed history manifest');
  return parseRecordedHistory(
    await readBoundedRegularFile(path.join(root, recordedHistoryMember), 2 * 1024 * 1024),
  );
}

export async function expandRecordedPredecessor(
  root: string,
  inputs: MovementInputs,
): Promise<MovementInputs> {
  if (
    inputs.declaration.body.stage !== 'react-after-python' ||
    inputs.declaration.body.baseline.sourceCommit !== recordedPythonSuccessorSource
  )
    return inputs;
  if (!inputs.baselineProofs) throw Error('Missing original and current baseline proofs');
  const history = await readRecordedHistory(root, inputs.predecessor);
  return {
    ...inputs,
    predecessor: {
      kind: 'recorded-python-successor-v1',
      proof: inputs.baselineProofs.original,
      ...history,
    },
  };
}
