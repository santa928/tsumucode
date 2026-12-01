// The one documented retirement publication between Python-first and the React move.
import { z } from 'zod';
import { AppRecordSchema } from './appRecord';
import { createExecutionPlan, ExecutionPlanSchema } from './executionPlan';
import { ArtifactManifestSchema, hashBytes, hashValue } from './identity';
import { BaselineProofSchema, CapturedBaselineSchema, validateCapturedBaseline } from './parent';
import { assertFixedPythonFirstAnchor } from './pythonFirstAnchorIdentity';
import {
  MovementPredecessorSummarySchema,
  verifyPythonMovementPredecessor,
} from './movementPredecessor';
import type { BaselineSchema } from './schema';
import { BuildIdentitySchema, DigestSchema, InventorySchema, PlanSchema } from './schema';

export const recordedPythonSuccessorSource = '820f572c29d6477b722394c29349d57611931855';
const tagName = 'tsumucode-app-44287505917-7883955817';
const tagDigest = '17ac99660fafd7337cb91102a45e6ae8168cc4154e3f13daedbb512b89e9b92a';
const publicationSchema = z
  .object({
    tagObject: z.string().max(16 * 1024),
    bundle: z
      .object({
        snapshot: z
          .object({
            schemaVersion: z.literal(1),
            inventory: InventorySchema,
            plan: PlanSchema,
            publicContent: ArtifactManifestSchema,
          })
          .strict(),
        executionPlan: ExecutionPlanSchema,
        candidate: BuildIdentitySchema,
        capturedBaseline: CapturedBaselineSchema,
      })
      .strict(),
    qualification: z.record(z.string(), z.json()),
  })
  .strict();

const qualificationSchema = z
  .object({
    status: z.literal('qualified'),
    candidateDigest: DigestSchema,
    parent: PlanSchema.shape.parent,
    qualifiedAt: z.iso.datetime(),
    technical: z
      .object({
        status: z.literal('technical-passed'),
        candidateDigest: DigestSchema,
        buildAttempt: z.number().int().positive(),
        expiresAt: z.iso.datetime(),
      })
      .loose(),
  })
  .loose();

// No current-parent claim is made here. Each bundle member is recovered from the recorded archive.
export function inspectRecordedPythonSuccessor(input: unknown) {
  const { tagObject, bundle, qualification } = publicationSchema.parse(input);
  if (
    hashBytes(tagObject) !== tagDigest ||
    hashValue(bundle) !== '912547d2d1395a0d70a4937a513166f0784a4fff4ae83367597066d7381ad6c7'
  )
    throw Error('Recorded retirement publication differs');
  const record = AppRecordSchema.parse(
    JSON.parse(tagObject.slice(tagObject.indexOf('\n\n') + 2)) as unknown,
  );
  const { snapshot, executionPlan, candidate } = bundle;
  const captured = validateCapturedBaseline(bundle.capturedBaseline);
  const parent = {
    deploymentId: captured.baseline.deploymentId,
    sourceRecordDigest: captured.baseline.sourceRecordDigest,
  };
  const q = qualificationSchema.parse(qualification);
  if (
    record.state !== 'verified' ||
    record.workflowHeadCommit !== recordedPythonSuccessorSource ||
    candidate.recipe.sourceCommit !== recordedPythonSuccessorSource ||
    hashValue(qualification) !== record.qualificationDigest ||
    hashValue(record.candidate) !== hashValue(candidate) ||
    q.candidateDigest !== hashValue(candidate) ||
    q.technical.candidateDigest !== q.candidateDigest ||
    q.technical.buildAttempt !== candidate.buildAttempt ||
    record.inventoryDigest !== hashValue(snapshot.inventory) ||
    record.publicContentDigest !== snapshot.publicContent.digest ||
    candidate.planDigest !== hashValue({ plan: snapshot.plan, executionPlan }) ||
    hashValue(executionPlan) !==
      hashValue(
        createExecutionPlan(
          snapshot.plan,
          executionPlan.testManifests,
          hashValue(snapshot.publicContent),
        ),
      ) ||
    hashValue(snapshot.plan.parent) !== hashValue(parent) ||
    hashValue(q.parent) !== hashValue(parent) ||
    Date.parse(captured.proof.observedAt) > Date.parse(q.qualifiedAt) ||
    Date.parse(q.qualifiedAt) >= Date.parse(q.technical.expiresAt) ||
    Date.parse(q.qualifiedAt) > Date.parse(record.observedAt)
  )
    throw Error('Retirement qualification, parent or frozen plan differs');
  return { captured, record, publicFiles: snapshot.publicContent.files.length };
}

const successorInput = z
  .object({
    kind: z.literal('recorded-python-successor-v1'),
    proof: BaselineProofSchema,
    publication: publicationSchema,
    pythonFirst: z
      .object({
        proof: BaselineProofSchema,
        tagObject: z.string().max(16 * 1024),
        qualification: z.record(z.string(), z.json()),
        bundle: z.unknown(),
      })
      .strict(),
  })
  .strict();

export function verifyRecordedPythonSuccessor(
  input: unknown,
  baseline: z.infer<typeof BaselineSchema>,
  expectedDigest: string,
  verifyPrior: Parameters<typeof verifyPythonMovementPredecessor>[3],
) {
  if (
    baseline.sourceCommit !== recordedPythonSuccessorSource ||
    hashValue(input) !== expectedDigest
  )
    throw Error('Different Python retirement parent or predecessor digest');
  const row = successorInput.parse(input);
  validateCapturedBaseline({ baseline, proof: row.proof });
  const { captured, record, publicFiles } = inspectRecordedPythonSuccessor(row.publication);
  const { proof } = row;
  if (
    proof.repository !== record.repository ||
    proof.workflowHeadCommit !== record.workflowHeadCommit ||
    proof.deploymentId !== record.deploymentId ||
    proof.runId !== record.candidate.runId ||
    proof.tag !== 'refs/tags/' + tagName ||
    proof.tagDigest !== tagDigest ||
    proof.inventoryDigest !== record.inventoryDigest ||
    proof.artifactDigest !== record.candidate.artifactDigest ||
    proof.publicContentDigest !== record.publicContentDigest ||
    proof.publicFiles !== publicFiles ||
    proof.artifactDigestFormat !== 'canonical-dist-v1' ||
    proof.projection !== 'authoring' ||
    Date.parse(record.observedAt) > Date.parse(proof.observedAt)
  )
    throw Error('Current authenticated parent differs from the retirement publication');
  assertFixedPythonFirstAnchor(captured.proof, Buffer.from(row.pythonFirst.tagObject));
  if (hashValue(row.pythonFirst.proof) !== hashValue(captured.proof))
    throw Error('Historical Python-first proof differs from the qualified parent');
  const summary = verifyPythonMovementPredecessor(
    row.pythonFirst,
    captured.baseline,
    hashValue(row.pythonFirst),
    verifyPrior,
  );
  const python = baseline.inventory.courses.find((course) => course.id === 'python-basics');
  if (!python || hashValue(python) !== summary.pythonCourseDigest)
    throw Error('Published Python course differs after retirement');
  return MovementPredecessorSummarySchema.parse({
    ...summary,
    successor: {
      sourceCommit: baseline.sourceCommit,
      deploymentId: baseline.deploymentId,
      sourceRecordDigest: baseline.sourceRecordDigest,
      qualificationDigest: record.qualificationDigest,
    },
  });
}
