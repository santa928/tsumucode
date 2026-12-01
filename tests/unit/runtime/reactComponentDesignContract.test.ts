import { expect, it } from 'vitest';
import {
  isReactCompileInput,
  isReactCompileResult,
} from '../../../src/adapters/runtime/react/compilerContract';
import { appOwnsTemperature } from '../../fixtures/reactComponentDesignSources';

it('温度の専用profileを既存の厳密なWorker境界で受理する', () => {
  const input = {
    sessionId: 'temperature-test',
    revision: 1,
    profile: 'component-design-v1',
    files: { 'components.tsx': appOwnsTemperature },
  };
  // 現在のprofile拒否で意味のあるREDになる。未知profileの開放を求めない。
  expect(isReactCompileInput(input)).toBe(true);
  expect(isReactCompileInput({ ...input, profile: 'component-design-v2' })).toBe(false);
  if (!isReactCompileInput(input)) return;
  const result = {
    status: 'ready',
    files: { 'components.js': '' },
    sourceMaps: { 'components.js': '' },
    facts: { rendersAuthoredDisplay: true, usesInteractiveState: true },
  };
  expect(isReactCompileResult(result, input)).toBe(true);
  for (const facts of [
    undefined,
    {},
    { rendersAuthoredDisplay: true },
    { ...result.facts, extra: true },
    { ...result.facts, usesInteractiveState: 'true' },
  ]) {
    expect(isReactCompileResult({ ...result, facts }, input)).toBe(false);
  }
  expect(isReactCompileResult(result, { ...input, profile: 'interactive-state-v1' })).toBe(false);
  expect(isReactCompileResult(result, { ...input, profile: 'static-components-v1' })).toBe(false);
});

it('教材診断の発生元は失敗結果だけに許し、診断と余分な出力を検証する', () => {
  const input = { sessionId: 'lesson-origin', revision: 1, files: { 'components.tsx': '' } };
  const result = { status: 'type-error', diagnostics: [{ code: 0, message: '確認' }] };
  expect(isReactCompileResult(result, input)).toBe(true);
  expect(isReactCompileResult({ ...result, origin: 'lesson' }, input)).toBe(true);
  for (const fields of [
    { origin: 'other' },
    { origin: 'lesson', status: 'syntax-error' },
    { origin: 'lesson', diagnostics: [] },
    { origin: 'lesson', files: {} },
  ])
    expect(isReactCompileResult({ ...result, ...fields }, input)).toBe(false);
});
