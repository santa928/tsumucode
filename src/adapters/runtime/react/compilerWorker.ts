import { analyzeReadingList } from './checkReadingListSource';
import { isReadingScaffold } from './readingListScaffold';
/// <reference lib="webworker" />
import { compileReactTypeScript, createSeededReactCompiler } from '../typescript/compileTypeScript';
import fixedTypeCheckSeed from 'virtual:tsumucode-react-typecheck-seed';
import { analyzeInteractiveState } from './checkInteractiveStateSource';
import { isInteractiveStateScaffold } from './interactiveStateScaffold';
import { analyzeControlledForm } from './checkControlledFormSource';
import { isControlledFormScaffold } from './controlledFormScaffold';
import { analyzeReducer } from './checkReducerSource';
import { analyzeContext } from './checkContextSource';
import { isReducerContextScaffold } from './reducerContextScaffold';
import { analyzeQuizSource } from './checkQuizSource';
import { isQuizScaffold } from './quizScaffold';
import { isHookScaffold } from './hookScaffold';
import { analyzeRef } from './checkRefSource';
import { analyzeExternalSource } from './checkExternalSource';
import { checkPropsSource } from './checkPropsSource';
import { isReactCompileInput } from './compilerContract';
import { analyzeStaticComponents } from './checkStaticComponentsSource';
import { isStaticComponentsScaffold } from './staticComponentsScaffold';
import { analyzeComponentDesign } from './checkComponentDesignSource';
import { isComponentDesignScaffold } from './componentDesignScaffold';

// 固定lockのlibだけを読む。学習者のURLやnpm指定を受け付けない。
const sources = import.meta.glob<string>('/node_modules/typescript/lib/lib.*.d.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const libraries = Object.fromEntries(
  Object.entries(sources).map(([name, source]) => [name.slice(name.lastIndexOf('/') + 1), source]),
);
const fixedTypes = import.meta.glob<string>(
  [
    '/node_modules/@types/react/index.d.ts',
    '/node_modules/@types/react/global.d.ts',
    '/node_modules/@types/react/jsx-runtime.d.ts',
    '/node_modules/@types/react-dom/index.d.ts',
    '/node_modules/@types/react-dom/client.d.ts',
    '/node_modules/csstype/index.d.ts',
  ],
  { query: '?raw', import: 'default', eager: true },
);
const reactLibraries = Object.fromEntries(
  Object.entries(fixedTypes).map(([name, source]) => [
    name.replace('/node_modules/@types/', '').replace('/node_modules/', ''),
    source,
  ]),
);
const compiler = createSeededReactCompiler(libraries, reactLibraries, fixedTypeCheckSeed).catch(
  () => (files: Readonly<Record<string, string>>) =>
    compileReactTypeScript(files, libraries, reactLibraries),
);

/** compileだけのstrict要求を同じ世代へ返す。学習者コードはWorkerで実行しない。 */
self.onmessage = async (event: MessageEvent<unknown>): Promise<void> => {
  if (!event.data || typeof event.data !== 'object') return;
  const value = event.data as Record<string, unknown>;
  if (
    Object.keys(value).sort().join(',') !== 'input,kind,requestId' ||
    value.kind !== 'compile' ||
    typeof value.requestId !== 'string' ||
    !value.requestId ||
    value.requestId.length > 128 ||
    !isReactCompileInput(value.input) ||
    !value.input.profile
  )
    return;
  const input = value.input;
  const profile = value.input.profile;
  const analysis = (() => {
    switch (profile) {
      case 'component-design-v1':
        return analyzeComponentDesign(input.files['components.tsx'] ?? '');
      case 'reading-card-v1':
      case 'reading-state-v1':
      case 'reading-filter-v1':
        return analyzeReadingList(input.files);
      case 'quiz-workshop-v1':
      case 'quiz-capstone-v1':
        return analyzeQuizSource(input.files, profile === 'quiz-capstone-v1');
      case 'ref-focus-v1':
        return analyzeRef(input.files['components.tsx'] ?? '');
      case 'effect-sync-v1':
        return analyzeExternalSource(input.files['components.tsx'] ?? '', false);
      case 'custom-source-hook-v1':
        return analyzeExternalSource(input.files['sourceHook.ts'] ?? '', true);
      case 'reducer-form-v1':
        return analyzeReducer(input.files['reducer.ts'] ?? '');
      case 'context-sharing-v1':
        return analyzeContext(input.files['components.tsx'] ?? '');
      case 'controlled-form-v1':
        return analyzeControlledForm(input.files['components.tsx'] ?? '');
      case 'static-components-v1':
        return analyzeStaticComponents(input.files['components.tsx'] ?? '');
      case 'interactive-state-v1':
        return analyzeInteractiveState(input.files['components.tsx'] ?? '');
      default:
        return undefined;
    }
  })();
  const hooks = ['ref-focus-v1', 'effect-sync-v1', 'custom-source-hook-v1'].includes(profile);
  const quiz = profile === 'quiz-workshop-v1' || profile === 'quiz-capstone-v1';
  const reading = ['reading-card-v1', 'reading-state-v1', 'reading-filter-v1'].includes(profile);
  const fixed =
    profile === 'component-design-v1'
      ? isComponentDesignScaffold(input.files)
      : reading
        ? isReadingScaffold(input.files, profile)
        : quiz
          ? isQuizScaffold(input.files, profile)
          : hooks
            ? isHookScaffold(input.files, profile)
            : Object.keys(input.files).sort().join(',') ===
                (profile === 'reducer-form-v1'
                  ? 'components.tsx,main.tsx,reducer.ts,types.ts'
                  : profile === 'context-sharing-v1'
                    ? 'components.tsx,main.tsx,nameContext.ts,types.ts'
                    : 'components.tsx,main.tsx,types.ts') &&
              (['reducer-form-v1', 'context-sharing-v1'].includes(profile)
                ? isReducerContextScaffold(input.files, profile)
                : profile === 'controlled-form-v1'
                  ? isControlledFormScaffold(input.files)
                  : profile === 'interactive-state-v1'
                    ? isInteractiveStateScaffold(input.files)
                    : isStaticComponentsScaffold(input.files));
  const diagnostics = analysis
    ? fixed
      ? analysis.diagnostics
      : [{ code: 0, message: '読み取り専用の起動処理と型定義を元に戻してください。' }]
    : checkPropsSource(input.files);
  const compiled = diagnostics.length
    ? { status: 'type-error', origin: 'lesson', diagnostics }
    : (await compiler)(input.files);
  self.postMessage({
    kind: 'compile',
    requestId: value.requestId,
    sessionId: value.input.sessionId,
    revision: value.input.revision,
    result:
      compiled.status === 'ready' && analysis ? { ...compiled, facts: analysis.facts } : compiled,
  });
};
