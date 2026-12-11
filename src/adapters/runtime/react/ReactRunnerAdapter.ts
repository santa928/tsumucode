import { z } from 'zod';
import { ReactExerciseRuntimeSchema } from '../../../core/content/schema';
import {
  DOM_OBSERVATION_INTERVAL_MS,
  DOM_OBSERVATION_TIMEOUT_MS,
  type InteractionRequest,
  type InteractionResult,
  type PreviewSnapshot,
  type RunnerAdapter,
  type RunnerDiagnostic,
  type RunnerInput,
  type RunnerRenderResult,
  type SnapshotRequest,
} from '../../../core/runtime/contracts';
import { JavaScriptRunnerAdapter } from '../javascript/runner/JavaScriptRunnerAdapter';
import { createReactCompilerClient } from './ReactCompilerClient';
import { prepareReactModules, ReactModuleAnalyzer } from './ReactModuleAnalyzer';
import { mapTypeScriptDiagnostics } from '../typescript/mapTypeScriptDiagnostics';
import type { TypeScriptCompileInput } from '../typescript/workerContract';
import { isReactCompileInput, type ReactCompileResult } from './compilerContract';
import { reactSourceHash } from './reactSourceHash';
import { isReactWorkspace } from './reactWorkspace';

const optionsSchema = z
  .object({
    runtime: ReactExerciseRuntimeSchema,
  })
  .strict();
interface CompilerPort {
  compile(input: TypeScriptCompileInput): Promise<ReactCompileResult>;
  dispose(): void;
}
interface RunnerOptions {
  readonly compilerFactory?: () => CompilerPort;
  readonly runnerFactory?: () => RunnerAdapter;
}
interface SourceContext {
  readonly profile: string;
  readonly maps: Readonly<Record<string, string>>;
  readonly files: Readonly<Record<string, string>>;
}
/** 型検査成功後だけ既存JS Runnerへ渡す。固定Reactを実DOMへ接続し、登録・採点・保存を行わないadapter。 */
export class ReactRunnerAdapter implements RunnerAdapter {
  readonly languageId = 'react';
  #frame: HTMLIFrameElement | undefined;
  #compiler: CompilerPort | undefined;
  #runner: RunnerAdapter | undefined;
  #source: SourceContext | undefined;
  #generation = 0;
  #disposed = false;
  #cleanup = Promise.resolve();
  #reject: ((error: Error) => void) | undefined;
  constructor(private readonly options: RunnerOptions = {}) {}

  /** 前の隔離環境を解放し、次の描画先を保持する。 */
  async prepare(frame: HTMLIFrameElement): Promise<void> {
    this.#invalidate();
    const generation = this.#generation;
    this.#frame = undefined;
    await this.#cleanup;
    this.#assertCurrent(generation);
    this.#frame = frame;
    frame.setAttribute('title', 'Reactコードのプレビュー');
  }

  /** 古いPreviewも停止してから型検査する。型エラー時に前の実行結果を再利用しない。 */
  render(input: RunnerInput): Promise<RunnerRenderResult> {
    this.#invalidate();
    const generation = this.#generation;
    const frame = this.#frame;
    if (this.#disposed || !frame) return Promise.reject(this.#abort());
    const snapshot = {
      ...input,
      files: { ...input.files },
      assets: input.assets.map((asset) => ({ ...asset })),
      viewport: { ...input.viewport },
    };
    const runtime = optionsSchema.safeParse(input.options);
    const cancelled = new Promise<never>((_resolve, reject) => {
      this.#reject = reject;
    });
    const operation = (async (): Promise<RunnerRenderResult> => {
      await this.#cleanup;
      this.#assertCurrent(generation);
      const files = Object.fromEntries(
        Object.entries(snapshot.files).filter(([file]) => /\.tsx?$/u.test(file)),
      );
      const compileInput = {
        sessionId: snapshot.exerciseSessionId,
        revision: snapshot.executionRevision,
        files,
        ...(runtime.success ? { profile: runtime.data.runtime.profile } : {}),
      };
      if (
        snapshot.languageId !== this.languageId ||
        !runtime.success ||
        !isReactWorkspace(snapshot.files, runtime.data.runtime.profile) ||
        !isReactCompileInput(compileInput) ||
        !Object.hasOwn(files, runtime.data.runtime.entryFile) ||
        Object.keys(snapshot.files).some((file) => !/\.(?:tsx?|html|css)$/u.test(file))
      ) {
        return this.#failure(snapshot, [
          {
            code: 'react-input',
            kind: 'system',
            severity: 'error',
            message: 'Invalid React preview input',
            learnerMessage: 'Reactの実行設定を確認してください。採点していません。',
          },
        ]);
      }
      const compiler = this.options.compilerFactory?.() ?? createReactCompilerClient();
      this.#compiler = compiler;
      const compiled = await compiler.compile(compileInput);
      this.#assertCurrent(generation);
      compiler.dispose();
      this.#compiler = undefined;
      if (compiled.status !== 'ready')
        return this.#failure(
          snapshot,
          compiled.diagnostics.map((item) => ({
            ...item,
            code: `react-${compiled.status}-${compiled.origin === 'lesson' ? '0' : String(item.code)}`,
            ...(compiled.origin === 'lesson' ? { lessonGuardCode: item.code } : {}),
            kind:
              compiled.status === 'type-error'
                ? 'reference'
                : compiled.status === 'syntax-error'
                  ? 'syntax'
                  : 'system',
            severity: 'error',
            learnerMessage: item.message,
          })),
        );
      const sourceHash = await reactSourceHash(
        snapshot.files,
        runtime.data.runtime,
        snapshot.exerciseSessionId,
        snapshot.executionRevision,
      );
      this.#assertCurrent(generation);
      const runner =
        this.options.runnerFactory?.() ??
        new JavaScriptRunnerAdapter({ analyzer: new ReactModuleAnalyzer() });
      this.#runner = runner;
      await runner.prepare(frame);
      frame.setAttribute('title', 'Reactコードのプレビュー');
      this.#assertCurrent(generation);
      const result = await runner.render({
        ...snapshot,
        languageId: 'javascript',
        files: {
          ...Object.fromEntries(
            Object.entries(snapshot.files).filter(([file]) => !/\.tsx?$/u.test(file)),
          ),
          ...prepareReactModules(compiled.files, runtime.data.runtime.profile),
        },
        options: {
          runtime: {
            kind: 'javascript',
            sourceType: 'module',
            capabilityProfile: ['controlled-form-v1', 'reducer-form-v1'].includes(
              runtime.data.runtime.profile,
            )
              ? 'dom-form'
              : 'dom',
            primaryOutput: 'preview',
            entryFile: runtime.data.runtime.entryFile.replace(/\.tsx?$/u, '.js'),
          },
        },
      });
      this.#assertCurrent(generation);
      if (
        result.exerciseSessionId !== snapshot.exerciseSessionId ||
        result.executionRevision !== snapshot.executionRevision
      )
        throw new Error('React runner identity mismatch');
      const initialDiagnostics =
        runtime.data.runtime.profile === 'effect-sync-v1' &&
        !result.diagnostics.some((item) => item.severity === 'error')
          ? await this.#observeInitialEffect(runner, snapshot, generation)
          : [];
      this.#assertCurrent(generation);
      this.#source = { maps: compiled.sourceMaps, files, profile: runtime.data.runtime.profile };
      return {
        ...result,
        diagnostics: this.#map([...result.diagnostics, ...initialDiagnostics]),
        evidence: [...result.evidence, { id: 'react.source-sha256', value: sourceHash }],
      };
    })();
    return Promise.race([operation, cancelled]).finally(() => {
      if (generation === this.#generation) {
        this.#reject = undefined;
        this.#compiler?.dispose();
        this.#compiler = undefined;
      }
    });
  }

  /** 固定購読が初期値を通知してもReactの再描画は次のタスクになる。未操作のフレームでそのcommitを待つ。 */
  async #observeInitialEffect(
    runner: RunnerAdapter,
    input: RunnerInput,
    generation: number,
  ): Promise<readonly RunnerDiagnostic[]> {
    const deadline = Date.now() + DOM_OBSERVATION_TIMEOUT_MS;
    for (;;) {
      this.#assertCurrent(generation);
      const probe = await runner.requestSnapshot({
        exerciseSessionId: input.exerciseSessionId,
        executionRevision: input.executionRevision,
        requestId: crypto.randomUUID(),
        preserveTimers: true,
        policy: {
          selectors: ['#source-a', '#observed'],
          inputValueSelectors: ['#source-a'],
          attributes: [],
          computedStyles: [],
          focusVisibleSelectors: [],
          focusVisibleComputedStyles: [],
          includeAllElements: false,
        },
      });
      this.#assertCurrent(generation);
      if (
        probe.exerciseSessionId !== input.exerciseSessionId ||
        probe.executionRevision !== input.executionRevision ||
        probe.viewport.id !== input.viewport.id ||
        probe.viewport.width !== input.viewport.width ||
        probe.viewport.height !== input.viewport.height
      )
        throw Error('Effect初期表示のSnapshotが今回の描画と一致しません');
      const diagnostics = probe.runtimeObservation?.diagnostics ?? [];
      const value = probe.nodes.find((node) =>
        node.matchedSelectors.includes('#source-a'),
      )?.inputValue;
      const observed = probe.nodes.find((node) =>
        node.matchedSelectors.includes('#observed'),
      )?.text;
      if (
        diagnostics.length ||
        (value !== undefined && observed === value) ||
        Date.now() >= deadline
      )
        return diagnostics;
      await new Promise<void>((resolve) =>
        setTimeout(
          resolve,
          Math.min(DOM_OBSERVATION_INTERVAL_MS, Math.max(0, deadline - Date.now())),
        ),
      );
    }
  }

  /** 同じactive runの認証済みSnapshotだけを既存Runnerから取得する。 */
  async requestSnapshot(request: SnapshotRequest): Promise<PreviewSnapshot> {
    const generation = this.#generation;
    if (!this.#source || !this.#runner) throw this.#abort();
    const result = await this.#runner.requestSnapshot(request);
    this.#assertCurrent(generation);
    return {
      ...result,
      ...(result.runtimeObservation
        ? {
            runtimeObservation: {
              ...result.runtimeObservation,
              diagnostics: this.#map(result.runtimeObservation.diagnostics),
            },
          }
        : {}),
    };
  }

  /** Interaction診断も元TSへ戻し、停止・置換後の応答は返さない。 */
  async interact(request: InteractionRequest): Promise<InteractionResult> {
    const generation = this.#generation;
    const source = this.#source;
    if (!source || !this.#runner?.interact) throw this.#abort();
    try {
      const result = await this.#runner.interact(request);
      this.#assertCurrent(generation);
      return {
        ...result,
        ...(result.diagnostics ? { diagnostics: this.#map(result.diagnostics) } : {}),
      };
    } catch (error) {
      this.#assertCurrent(generation);
      // 認証済みbridgeの既知エラーだけを、読書・温度課題の必要button不足として返す。
      // 未実行の操作を成功扱いせず、後続の採点はcode-errorで停止する。
      if (
        ![
          'reading-card-v1',
          'reading-state-v1',
          'reading-filter-v1',
          'component-design-v1',
        ].includes(source.profile) ||
        !(error instanceof Error) ||
        error.message !==
          'JavaScript interaction failed (target-not-found): Interaction target was not found'
      )
        throw error;
      return {
        exerciseSessionId: request.exerciseSessionId,
        executionRevision: request.executionRevision,
        frameGeneration: request.frameGeneration,
        requestId: request.requestId,
        console: [],
        diagnostics: [
          {
            code: 'react-interaction-target',
            kind: 'reference',
            severity: 'error',
            file: source.profile === 'reading-card-v1' ? 'BookCard.tsx' : 'components.tsx',
            message:
              source.profile === 'component-design-v1'
                ? 'Required temperature-panel interaction target was not found'
                : 'Required reading-list interaction target was not found',
            learnerMessage:
              '操作に必要なbuttonが見つかりません。演習で指定されたIDと、今の表示条件を確認してください。',
          },
        ],
      };
    }
  }

  /** 中止を即座に確定し、両Worker・iframeの解放完了まで待つ。 */
  async stop(): Promise<void> {
    this.#invalidate();
    this.#frame = undefined;
    await this.#cleanup;
  }
  /** 最終破棄後はprepare/renderを再開しない。 */
  async dispose(): Promise<void> {
    this.#disposed = true;
    await this.stop();
  }
  /** 生成JSのevidence/hashは改名せず、診断だけ対応可能なTS位置へ戻す。 */
  #map(diagnostics: readonly RunnerDiagnostic[]): readonly RunnerDiagnostic[] {
    const source = this.#source;
    return source
      ? diagnostics.flatMap((item) =>
          item.file?.endsWith('.js')
            ? mapTypeScriptDiagnostics([item], source.maps, source.files)
            : [item],
        )
      : diagnostics;
  }
  /** 失敗を実行証拠なしで返す。型エラーと基盤障害はcode/kindで区別する。 */
  #failure(input: RunnerInput, diagnostics: readonly RunnerDiagnostic[]): RunnerRenderResult {
    return {
      exerciseSessionId: input.exerciseSessionId,
      executionRevision: input.executionRevision,
      diagnostics,
      console: [],
      evidence: [],
    };
  }
  /** 旧要求の資源を切り離し、次の要求より先に解放する。 */
  #invalidate(): void {
    ++this.#generation;
    this.#reject?.(this.#abort());
    this.#reject = undefined;
    this.#compiler?.dispose();
    this.#compiler = undefined;
    const runner = this.#runner;
    this.#runner = undefined;
    this.#source = undefined;
    if (runner) this.#cleanup = this.#cleanup.then(() => runner.dispose());
  }
  /** 非同期境界で要求置換・画面離脱を判定する。 */
  #assertCurrent(generation: number): void {
    if (this.#disposed || generation !== this.#generation) throw this.#abort();
  }
  /** 取消を基盤エラーや学習者不正解と混ぜない。 */
  #abort(): Error {
    return new DOMException('React preview superseded', 'AbortError');
  }
}
