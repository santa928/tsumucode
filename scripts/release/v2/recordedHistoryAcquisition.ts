// Runs without the network credential. The workflow owns both fixed directories.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { validateCapturedBaseline } from './parent';
import { buildRecordedHistory, recordedHistoryMember } from './recordedHistoryFile';
import { recordedPythonSuccessorSource } from './recordedPythonSuccessor';
import { readMovementPolicyFile } from './movement';

async function needsHistory() {
  const { baseline } = validateCapturedBaseline(
    JSON.parse(await readFile('.release-v2/baseline.json', 'utf8')) as unknown,
  );
  if (baseline.sourceCommit !== recordedPythonSuccessorSource) return false;
  const declaration = await readMovementPolicyFile(process.cwd());
  return declaration?.body.stage === 'react-after-python';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  switch (process.argv[2]) {
    case 'needed':
      process.stdout.write((await needsHistory()) ? 'true' : 'false');
      break;
    case 'collect':
      if (!(await needsHistory())) throw Error('Unexpected historical acquisition');
      await writeFile(
        recordedHistoryMember,
        await buildRecordedHistory(process.cwd(), '/archives'),
        { flag: 'wx', mode: 0o644 },
      );
      break;
    default:
      throw Error('Invalid history operation');
  }
}
