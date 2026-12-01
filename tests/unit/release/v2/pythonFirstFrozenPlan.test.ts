// @vitest-environment node
import { expect, it } from 'vitest';
import {
  createExecutionPlan,
  replayPythonFirstExecutionPlan,
} from '../../../../scripts/release/v2/executionPlan';
import { releaseFixture } from './releaseFixture';

it('keeps the current eleven-suite plan and rejects a candidate presented as the historical plan', () => {
  const {
    executionPlan,
    snapshot: { plan },
  } = releaseFixture();
  const ten = executionPlan.testManifests.filter((row) => row.suite !== 'native-python-fixtures');
  expect(() => createExecutionPlan(plan, ten, executionPlan.publicContentDigest)).toThrow();
  expect(() =>
    replayPythonFirstExecutionPlan(plan, ten, executionPlan.publicContentDigest!),
  ).toThrow(/fixed Python-first/);
});
