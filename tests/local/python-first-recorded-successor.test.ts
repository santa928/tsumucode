// Run explicitly with the original four ZIPs in TSUMUCODE_HISTORICAL_ARCHIVES.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { hashValue } from '../../scripts/release/v2/identity';
import { readPythonFirstArchive } from '../../scripts/release/v2/pythonFirstArchives';
import {
  inspectRecordedPythonSuccessor,
  verifyRecordedPythonSuccessor,
} from '../../scripts/release/v2/recordedPythonSuccessor';
import { assertFixedPythonFirstAnchor } from '../../scripts/release/v2/pythonFirstAnchorIdentity';
import { verifyPythonMovementPredecessor } from '../../scripts/release/v2/movementPredecessor';
import { verifyMovementInputs } from '../../scripts/release/v2/movement';

const directory = process.env.TSUMUCODE_HISTORICAL_ARCHIVES;
if (!directory) throw Error('Set TSUMUCODE_HISTORICAL_ARCHIVES to the private ZIP directory');
const tag = (id: string) => execFileSync('git', ['cat-file', 'tag', id], { encoding: 'utf8' });
const publication = {
  tagObject: tag('4e2968b18283886dbc311f942245cc23fd9eabfd'),
  bundle: await readPythonFirstArchive(directory, '14419947400'),
  qualification: await readPythonFirstArchive(directory, '14430180591'),
};
const oldTag = tag('fa87f692442cb3876b07ef33e583e29b438dae31');
const result = inspectRecordedPythonSuccessor(publication);

await test('the qualified retirement publication captured the pinned Python-first deployment', () => {
  assertFixedPythonFirstAnchor(result.captured.proof, Buffer.from(oldTag));
  assert.equal(
    result.captured.baseline.sourceRecordDigest,
    'd98aa8131a30b9c52e53124521b780a735ade87cad8a6cef5f7bdbd45499178d',
  );
  assert.equal(result.captured.baseline.deploymentId, '7699435659');
  assert.equal(result.publicFiles, 479);
});

await test('an exchanged tag, missing bundle, altered parent or technical expiration is rejected', () => {
  assert.throws(() => inspectRecordedPythonSuccessor({ ...publication, tagObject: oldTag }));
  assert.throws(() => inspectRecordedPythonSuccessor({ ...publication, bundle: {} }));
  for (const name of ['parent', 'technical']) {
    assert.throws(() =>
      inspectRecordedPythonSuccessor({
        ...publication,
        qualification: {
          ...(publication.qualification as object),
          [name]: {},
        },
      }),
    );
  }
});

await test('the original Python-first bundle, four learner carries and original ten suites replay', async () => {
  const original = {
    tagObject: oldTag,
    proof: result.captured.proof,
    bundle: await readPythonFirstArchive(directory, '13816160734'),
    qualification: await readPythonFirstArchive(directory, '13820014017'),
  };
  const verify = (value: typeof original) =>
    verifyPythonMovementPredecessor(
      value,
      result.captured.baseline,
      hashValue(value),
      verifyMovementInputs,
    );
  assert.equal(verify(original).movedFixtureCount, 28);
  assert.equal(verify(original).replacementIntentCount, 10);
  assert.throws(() => verify({ ...original, qualification: publication.qualification }));
  const input = { kind: 'recorded-python-successor-v1', pythonFirst: original, publication };
  assert.throws(() =>
    verifyRecordedPythonSuccessor(
      input,
      result.captured.baseline,
      hashValue(input),
      verifyMovementInputs,
    ),
  );
});

await test('the same-run history member can be reopened without raw ZIPs, with only the two recorded publications', async () => {
  const {
    buildRecordedHistory,
    parseRecordedHistory,
    readRecordedHistory,
    recordedHistoryReference,
    recordedHistoryMember,
  } = await import('../../scripts/release/v2/recordedHistoryFile');
  const bytes = await buildRecordedHistory(process.cwd(), directory);
  assert.ok(bytes.length < 2 * 1024 * 1024);
  const history = parseRecordedHistory(bytes);
  assert.deepEqual(history.publication, publication);
  assert.equal(
    verifyPythonMovementPredecessor(
      history.pythonFirst,
      result.captured.baseline,
      hashValue(history.pythonFirst),
      verifyMovementInputs,
    ).replacementIntentCount,
    10,
  );
  const root = await mkdtemp('/tmp/tsumucode-history-replay-');
  try {
    await assert.rejects(readRecordedHistory(root, recordedHistoryReference));
    await mkdir(path.join(root, '.release-v2'));
    await writeFile(path.join(root, recordedHistoryMember), bytes, { flag: 'wx' });
    assert.deepEqual(await readRecordedHistory(root, recordedHistoryReference), history);
    await assert.rejects(
      readRecordedHistory(root, { ...recordedHistoryReference, path: '/elsewhere' }),
    );
    await assert.rejects(
      readRecordedHistory(root, { ...recordedHistoryReference, digest: '0'.repeat(64) }),
    );
    const relabeled = {
      ...result.captured.baseline,
      sourceCommit: '820f572c29d6477b722394c29349d57611931855',
    };
    const wrong = {
      kind: 'recorded-python-successor-v1',
      proof: result.captured.proof,
      ...history,
    };
    assert.throws(
      () => verifyRecordedPythonSuccessor(wrong, relabeled, hashValue(wrong), verifyMovementInputs),
      /identity differs/,
    );
    const recursive = { ...wrong, pythonFirst: wrong };
    assert.throws(() =>
      verifyRecordedPythonSuccessor(
        recursive,
        relabeled,
        hashValue(recursive),
        verifyMovementInputs,
      ),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  const corrupt = Buffer.from(bytes);
  corrupt[50] = corrupt[50]! ^ 32;
  assert.throws(() => parseRecordedHistory(corrupt));
});
