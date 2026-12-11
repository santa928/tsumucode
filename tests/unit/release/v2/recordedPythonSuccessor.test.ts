// @vitest-environment node
import { expect, it } from 'vitest';
import {
  inspectRecordedPythonSuccessor,
  verifyRecordedPythonSuccessor,
} from '../../../../scripts/release/v2/recordedPythonSuccessor';
import { hashValue } from '../../../../scripts/release/v2/identity';
import { releaseFixture } from './releaseFixture';

it('rejects unrelated and absent publication records and proofs', () => {
  const { capturedBaseline, ...bundle } = releaseFixture();
  expect(() =>
    inspectRecordedPythonSuccessor({ bundle, tagObject: 'another tag', qualification: {} }),
  ).toThrow();
  for (const input of [null, {}, { publication: bundle }, { proof: capturedBaseline.proof }]) {
    expect(() =>
      verifyRecordedPythonSuccessor(input, capturedBaseline.baseline, hashValue(input), () => {
        throw Error('unreachable');
      }),
    ).toThrow();
  }
});
