// Mounted at /workspace/.preflight-verify.mts in the fixed verifier image. The
// candidate supplies Git objects and reviewed policy blobs, never module paths.
import { writeFile } from 'node:fs/promises';

const root = '/workspace';
const scratch = root + '/.release-v2';
const contentCommit = 'fbabc62216e397f4b47ce438c7ab15be0ecd6993';
const originalFile = root + '/docs/quality/movement-react-baseline-proof-v2.json';

// These modules are delivered by the verifier pin, not by the tooling branch.
const protocol = (name: string) =>
  import(new URL(name + '.ts', 'file:///workspace/scripts/release/v2/').href);
async function verify() {
  const { readBoundedRegularFile } = await protocol('boundedFile');
  const { hashBytes, hashValue } = await protocol('identity');
  const { BaselineProofSchema, validateCapturedBaseline } = await protocol('parent');
  const { assertRetiredMovementParent } = await protocol('retiredMovementFiles');
  const { buildRecordedHistory, parseRecordedHistory, recordedHistoryMember } =
    await protocol('recordedHistoryFile');
  const { verifyRecordedPythonSuccessor } = await protocol('recordedPythonSuccessor');
  const { readMovementPolicyFile, verifyMovementInputs } = await protocol('movement');
  const { readMovementBaselineProofs } = await protocol('movementBaseline');
  const { runCli } = await protocol('cli');

  const originalBytes = await readBoundedRegularFile(originalFile, 64 * 1024).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined;
      throw error;
    },
  );
  const original = originalBytes && BaselineProofSchema.parse(JSON.parse(originalBytes));
  const capture = validateCapturedBaseline(
    JSON.parse(await readBoundedRegularFile(scratch + '/baseline.json', 4 * 1024 * 1024)),
  );
  await assertRetiredMovementParent(root, capture);
  const compressed = await buildRecordedHistory(root, '/archives');
  const history = parseRecordedHistory(compressed);
  const declaration = await readMovementPolicyFile(root);
  if (
    declaration &&
    (!original ||
      declaration.body.stage !== 'react-after-python' ||
      declaration.body.candidateContentCommit !== contentCommit)
  )
    throw Error('Unexpected movement scope');

  // Without a committed observation, verify the actual parent but never export
  // an authoring digest tied to this run's ephemeral observation time.
  let proof = capture.proof;
  let baseline = capture.baseline;
  if (original) {
    const binding = {
      sourceCommit: baseline.sourceCommit,
      deploymentId: baseline.deploymentId,
      inventoryDigest: proof.inventoryDigest,
      sourceRecordDigest: hashValue(original),
    };
    // The pinned reader loads the original from Git HEAD and permits only a new
    // observation time. Also bind the mounted bytes and the observation order.
    const proofs = await readMovementBaselineProofs(
      root,
      binding,
      baseline,
      proof,
      'react-after-python',
    );
    if (
      !proofs ||
      hashValue(proofs.original) !== binding.sourceRecordDigest ||
      Date.parse(proofs.original.observedAt) > Date.parse(proofs.current.observedAt)
    )
      throw Error('Different original observation');
    proof = proofs.original;
    baseline = { ...baseline, sourceRecordDigest: binding.sourceRecordDigest };
  }
  const predecessor = { kind: 'recorded-python-successor-v1', proof, ...history };
  const predecessorDigest = hashValue(predecessor);
  verifyRecordedPythonSuccessor(predecessor, baseline, predecessorDigest, verifyMovementInputs);
  if (!original) return { verdict: 'incomplete', stage: 'missing-original-proof' };
  if (!declaration)
    return { verdict: 'incomplete', stage: 'missing-declaration', predecessorDigest };
  if (declaration.body.predecessorDigest !== predecessorDigest)
    throw Error('Different predecessor');

  // All non-public outputs live on the task's disposable scratch mount. Run
  // the official preparation and content stages unchanged, with the retirement
  // policy and the exact same parent and history that produced the digest.
  await writeFile(root + '/' + recordedHistoryMember, compressed, { flag: 'wx', mode: 0o600 });
  const preparation = scratch + '/preparation.json';
  const policy = ['--retirement-policy', 'python-first-v1'];
  await runCli([
    'prepare',
    ...policy,
    '--baseline',
    scratch + '/baseline.json',
    '--public-output',
    scratch + '/generated/content',
    '--output',
    preparation,
  ]);
  await runCli(['stage-content', ...policy, '--output', scratch + '/content-receipts.json']);
  const preparationDigest = hashBytes(await readBoundedRegularFile(preparation, 4 * 1024 * 1024));
  return { verdict: 'passed', stage: 'prepared-content', predecessorDigest, preparationDigest };
}

try {
  if (process.cwd() !== root) throw Error('Wrong verifier workspace');
  const result = await verify();
  process.stdout.write(JSON.stringify(result) + '\n');
  if (result.verdict !== 'passed') process.exitCode = 1;
} catch {
  process.stdout.write('{"verdict":"failed","stage":"verification"}\n');
  process.exitCode = 1;
}
