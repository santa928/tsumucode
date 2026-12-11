import { PortablePythonExport } from '../portable/PortablePythonExport';
/** Desktop編集SessionをRepository復元後だけEditor・Preview・判定へ接続する。 */
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router';
import type * as BrowserConsoleRuntimeModule from '../browserConsoleRuntime';
import type { exerciseLoader } from '../../../app/contentLoaders';
import { reactLessonCode } from '../../../core/runtime/reactLessonDiagnostics';
import type { Exercise } from '../../../core/content/types';
import { resolveAllWorkspaceExerciseLocations } from '../../../core/content/selectors';
import {
  findWorkspaceValidationTargets,
  recordWorkspaceDraftMutationFromIndex,
  recordValidationFromIndex,
} from '../../../core/persistence/progressUpdates';
import { LeaseFenceRejectedError } from '../../../core/persistence/contracts';
import type {
  ResolvedPreviewAsset,
  ExecutionPreparationProgress,
} from '../../../core/runtime/contracts';
import { BrowserExecutionService } from '../../../core/runtime/BrowserExecutionService';
import { localRuntime } from '@/features/learning/localRuntime';
import { RuntimeConsole } from '../components/RuntimeConsole';
import { PythonPreparationStatus } from '../components/PythonPreparationStatus';
import { WorkshopNotice } from '../../../design-system/components/WorkshopNotice';
import { resolvePublicAsset } from '../../../shared/lib/resolvePublicAsset';
import type { WorkspaceLeaseAccess } from '../../progress/WorkspaceLeaseGate';
import {
  ExerciseInstructionPane,
  ExerciseStatusDrawer,
  LearningDrawer,
  PreviewFrame,
  SaveStatus,
} from '../components';
import { SlideBlocks } from '../components/SlideBlocks';
import { CapstoneInstructions } from '../components/CapstoneInstructions';
import { SlideCodeReference } from '../components/SlideCodeReference';
import { createCodeMirrorEditor } from '../editor/createCodeMirrorEditor';
import { LearningToolRail } from '../layout/LearningToolRail';
import { LearningViewportShell } from '../layout/LearningViewportShell';
import { LearningSessionController, StaleExecutionError, useLearningSession } from '../session';
import {
  ExecutionNotGradableError,
  PreviewInteractionRequiredError,
  requiresPreviewInteraction,
} from '../session/LearningSessionController';
import { learningRuntimeServices } from '../runtimeServices';
import { useAdjacentLessonPrefetch } from '../useAdjacentLessonPrefetch';
import { PortableHtmlExport } from '../portable/PortableHtmlExport';
import { PortableTailwindExport } from '../portable/PortableTailwindExport';

const LazyCodeWorkspace = lazy(() =>
  import('../editor/CodeWorkspace').then((module) => ({ default: module.CodeWorkspace })),
);
const BrowserPythonPractice = lazy(() =>
  import('../components/BrowserPythonPractice').then((module) => ({
    default: module.BrowserPythonPractice,
  })),
);

type ExerciseLoaderData = Awaited<ReturnType<typeof exerciseLoader>>;
type InitializationState = 'loading' | 'ready' | 'error';
type RuntimePreparationState = 'loading' | 'ready' | 'error';
type BrowserConsoleRuntime = Pick<
  typeof BrowserConsoleRuntimeModule,
  'selectBrowserConsoleRuntime'
>;

interface RuntimePreparation {
  readonly consoleRuntime?: BrowserConsoleRuntime;
  readonly key: string;
  readonly state: RuntimePreparationState;
}
type OperationState = 'idle' | 'preview' | 'validate' | 'reset';

interface ExerciseViewState {
  readonly activeFilePath: string;
  readonly activeStepId: string | undefined;
  readonly drawerMode: 'feedback' | 'hint' | undefined;
  readonly relatedSlideId: string | undefined;
  readonly editorFocusRequestId: number;
}

interface EditableSessionProps extends ExerciseLoaderData {
  readonly consoleRuntime: BrowserConsoleRuntime | undefined;
  readonly lease: WorkspaceLeaseAccess;
  readonly onRetry: () => void;
}

interface EditableExercisePageProps extends ExerciseLoaderData {
  readonly lease: WorkspaceLeaseAccess;
}

/** workspace全ExerciseのAssetをIDでunionし、異なる同一ID定義を拒否する。 */
function resolveWorkspaceAssets(exercises: readonly Exercise[]): readonly ResolvedPreviewAsset[] {
  const byId = new Map<string, ResolvedPreviewAsset>();
  for (const asset of exercises.flatMap((item) => item.assets)) {
    const resolved: ResolvedPreviewAsset = {
      id: asset.id,
      mediaType: asset.mediaType,
      url: resolvePublicAsset(import.meta.env.BASE_URL, asset.path),
    };
    const previous = byId.get(asset.id);
    if (
      previous !== undefined &&
      (previous.mediaType !== resolved.mediaType || previous.url !== resolved.url)
    ) {
      throw new Error(`同じAsset IDの定義が一致しません: ${asset.id}`);
    }
    byId.set(asset.id, resolved);
  }
  return [...byId.values()];
}

/** 非同期操作の種別を学習者が次に行える操作へ変換する。 */
function operationErrorMessage(operation: Exclude<OperationState, 'idle' | 'reset'>): string {
  switch (operation) {
    case 'preview':
      return 'プレビューを更新できませんでした。少し待ってからもう一度試してください。';
    case 'validate':
      return '判定を完了できませんでした。編集内容は残っています。もう一度試してください。';
  }
}

/** iframe初期化失敗と描画失敗を区別し、必要な復旧操作を具体的に案内する。 */
function previewPreparationErrorMessage(): string {
  return 'プレビューを準備できませんでした。「プレビューを再準備」を押してください。';
}

/** retryごとにSession全体を再構築し、失敗済み初期化PromiseとRunnerを再利用しない。 */
export function EditableExercisePage({ lease, ...data }: EditableExercisePageProps) {
  useAdjacentLessonPrefetch(data.course, data.lesson.id);
  const [attempt, setAttempt] = useState(0);
  const runtimePreparationKey = JSON.stringify([
    data.course.id,
    data.course.runnerId,
    data.course.validatorId,
    attempt,
  ]);
  const [runtimePreparation, setRuntimePreparation] = useState<RuntimePreparation>({
    key: runtimePreparationKey,
    state: 'loading',
  });
  const currentRuntimePreparation =
    runtimePreparation.key === runtimePreparationKey ? runtimePreparation.state : 'loading';
  const runtimeErrorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const abortController = new AbortController();
    void import('../javascriptRuntimeServices')
      .then(async ({ ensureCourseRuntime }) => {
        if (['python-basics', 'python-practice', 'python-oop'].includes(data.course.id)) {
          const python = await import('../pythonRuntime');
          python.preparePythonCourse(data.course, learningRuntimeServices);
          return python;
        }
        await ensureCourseRuntime(data.course, learningRuntimeServices);
        return data.course.id === 'javascript' && localRuntime === undefined
          ? import('../browserConsoleRuntime')
          : undefined;
      })
      .then(
        (consoleRuntime) => {
          if (!abortController.signal.aborted) {
            setRuntimePreparation({
              key: runtimePreparationKey,
              state: 'ready',
              ...(consoleRuntime === undefined ? {} : { consoleRuntime }),
            });
          }
        },
        () => {
          if (!abortController.signal.aborted) {
            setRuntimePreparation({ key: runtimePreparationKey, state: 'error' });
          }
        },
      );
    return () => {
      abortController.abort();
    };
  }, [data.course, runtimePreparationKey]);

  useEffect(() => {
    if (currentRuntimePreparation === 'error') runtimeErrorRef.current?.focus();
  }, [currentRuntimePreparation]);

  if (currentRuntimePreparation === 'loading') {
    return <p role="status">演習環境を読み込んでいます</p>;
  }
  if (currentRuntimePreparation === 'error') {
    return (
      <div ref={runtimeErrorRef} role="alert" tabIndex={-1}>
        <WorkshopNotice tone="correction" title="演習環境を読み込めませんでした">
          <p>通信状態を確認してください。コードや下書きは変更せず、同じ画面で再試行できます。</p>
        </WorkshopNotice>
        <button
          type="button"
          onClick={() => {
            // 失敗したnative importを保持するブラウザでは、同じdocumentの再importで復帰しない。
            // 環境準備前は編集UIがなく、下書きを保持したまま同じURLから読み直せる。
            if (data.course.id === 'react') {
              window.location.reload();
              return;
            }
            setAttempt((current) => current + 1);
          }}
          className="mt-4 inline-flex min-h-11 items-center rounded-workshop-md bg-workshop-primary px-5 py-3 font-bold text-workshop-on-primary"
        >
          もう一度読み込む
        </button>
      </div>
    );
  }

  return (
    <EditableSession
      key={attempt}
      {...data}
      consoleRuntime={runtimePreparation.consoleRuntime}
      lease={lease}
      onRetry={() => {
        setAttempt((current) => current + 1);
      }}
    />
  );
}

/** 入力を保存領域から切り離し、実行器へ次回分の行だけを渡す画面専用buffer。 */
class PythonInputBuffer {
  #lines: readonly string[];

  constructor(lines: readonly string[]) {
    this.#lines = lines;
  }

  readonly read = (): readonly string[] => this.#lines;

  write(value: string): void {
    this.#lines = value.replaceAll('\r\n', '\n').split('\n');
  }
  /** 空文字列1行とは別に、明示した行不足の確認では入力0行を送る。 */
  clear(): void {
    this.#lines = [];
  }
}

/** 単一attemptのController lifecycleと全学習操作を画面へ接続する。 */
function EditableSession({
  course,
  lesson,
  exercise,
  workspaceLessons,
  lease,
  onRetry,
  consoleRuntime,
}: EditableSessionProps) {
  const navigate = useNavigate();
  const [operation, setOperation] = useState<OperationState>('idle');
  const [executionPreparation, setExecutionPreparation] = useState<{
    controller: LearningSessionController;
    progress: ExecutionPreparationProgress;
  }>();
  const [practiceBusy, setPracticeBusy] = useState(false);
  const PracticePanel =
    course.id === 'python-basics'
      ? (localRuntime?.PythonPracticePanel ??
        (exercise.runtime?.kind === 'python' &&
        ['input-echo-v1', 'age-branch-v1', 'range-loop-v1'].includes(exercise.runtime.profile)
          ? BrowserPythonPractice
          : undefined))
      : undefined;
  const [pythonInput, setPythonInput] = useState('');
  const [withoutPythonInput, setWithoutPythonInput] = useState(false);
  const acceptsPythonInput =
    exercise.runtime?.kind === 'python' &&
    ['input-echo-v1', 'age-branch-v1', 'exception-recovery-v1', 'console-project-v1'].includes(
      exercise.runtime.profile,
    );
  const pythonInputBuffer = useMemo(
    () => new PythonInputBuffer(acceptsPythonInput ? [''] : []),
    [acceptsPythonInput],
  );
  const [operationError, setOperationError] = useState<string>();
  const [executionFailure, setExecutionFailure] = useState<ExecutionNotGradableError>();
  const [previewNeedsPrepare, setPreviewNeedsPrepare] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [waitingForLease, setWaitingForLease] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'feedback' | 'hint'>();
  const [relatedSlideId, setRelatedSlideId] = useState<string>();
  const [editorFocusRequestId, setEditorFocusRequestId] = useState(0);
  const [restoreEditorFocus, setRestoreEditorFocus] = useState(false);
  const mountedRef = useRef(true);
  const operationGenerationRef = useRef(0);
  const operationAbortRef = useRef<AbortController | undefined>(undefined);
  const pendingFileSelection = useRef<AbortController | undefined>(undefined);
  const resetInFlightRef = useRef(false);
  const previewFrameRef = useRef<HTMLIFrameElement | undefined>(undefined);
  const hintTriggerRef = useRef<HTMLButtonElement>(null);
  const reviewTriggerRef = useRef<HTMLButtonElement>(null);
  const reviewReturnFocusRef = useRef<HTMLButtonElement | null>(null);
  const feedbackTriggerRef = useRef<HTMLButtonElement>(null);
  const validateTriggerRef = useRef<HTMLButtonElement>(null);
  const resetTriggerRef = useRef<HTMLButtonElement>(null);
  const resetCancelRef = useRef<HTMLButtonElement>(null);
  const statusReturnFocusRef = useRef<HTMLElement>(null);
  const validationTargets = useMemo(
    () => findWorkspaceValidationTargets(course, workspaceLessons, exercise.id),
    [course, exercise.id, workspaceLessons],
  );
  const allWorkspaceLocations = useMemo(
    () => resolveAllWorkspaceExerciseLocations(course, exercise.id),
    [course, exercise.id],
  );
  const resolvedWorkspaceAssets = useMemo(
    () => resolveWorkspaceAssets(validationTargets.map(({ exercise: target }) => target)),
    [validationTargets],
  );
  const browserConsole = useMemo(
    () =>
      consoleRuntime?.selectBrowserConsoleRuntime(
        exercise,
        validationTargets.map(({ exercise: target }) => target),
      ),
    [consoleRuntime, exercise, validationTargets],
  );
  const validator = useMemo(
    () =>
      localRuntime?.createValidator(exercise) ??
      browserConsole?.createValidator() ??
      learningRuntimeServices.validatorRegistry.create(course.validatorId),
    [course.validatorId, exercise, browserConsole],
  );
  const controller = useMemo(() => {
    const runner =
      localRuntime?.createExecution(exercise, course.revision, pythonInputBuffer.read) ??
      browserConsole?.createExecution(pythonInputBuffer.read, (progress) => {
        setExecutionPreparation({ controller: owner, progress });
      }) ??
      new BrowserExecutionService(learningRuntimeServices.runnerRegistry.create(course.runnerId));
    const owner = new LearningSessionController({
      courseId: course.id,
      lessonId: lesson.id,
      exercise,
      contentRevision: course.revision,
      validationExercises: validationTargets.map(({ exercise: target }) => target),
      resolvedAssets: resolvedWorkspaceAssets,
      repository: learningRuntimeServices.repository,
      onDirty: (draft) => {
        learningRuntimeServices.passFreshness.markDirty(
          draft.courseId,
          draft.workspaceId,
          allWorkspaceLocations.map(({ exerciseId }) => exerciseId),
          draft.editRevision,
        );
      },
      onBackgroundError: (error) => {
        // 未対応・停止の理由は実行状態とEditor診断に表示済み。
        if (error instanceof ExecutionNotGradableError) return;
        learningRuntimeServices.notices.reportError('exercise-preview', error);
      },
      onSaveError: (error) => {
        learningRuntimeServices.notices.reportError('exercise-save', error);
      },
      onSaveRecovered: () => {
        learningRuntimeServices.notices.dismiss('error:exercise-save');
      },
      saveDraft: async (draft) => {
        try {
          await lease.runFencedWrite(async (_token, proof) => {
            await learningRuntimeServices.runCourseProgressMutation(course.id, async () => {
              const current = await learningRuntimeServices.repository.getCourseVersioned(
                course.id,
              );
              const invalidated = recordWorkspaceDraftMutationFromIndex(
                current.progress,
                course,
                workspaceLessons,
                draft,
              );
              if (invalidated === undefined) {
                await learningRuntimeServices.repository.putDraftFenced(draft, proof);
              } else {
                await learningRuntimeServices.repository.putDraftAndCourseFenced(
                  draft,
                  invalidated,
                  proof,
                  current.version,
                );
              }
            });
          });
        } catch (error: unknown) {
          if (error instanceof LeaseFenceRejectedError) {
            learningRuntimeServices.progressService.retainEmergencyDraft(draft);
          }
          throw error;
        }
        learningRuntimeServices.notices.dismiss('error:exercise-save');
      },
      runner,
      validator,
      now: () => new Date().toISOString(),
    });
    return owner;
  }, [
    allWorkspaceLocations,
    browserConsole,
    course,
    exercise,
    lease,
    lesson.id,
    resolvedWorkspaceAssets,
    validationTargets,
    validator,
    pythonInputBuffer,
    workspaceLessons,
  ]);
  const state = useLearningSession(controller);
  // 両Python環境の今回の診断出力は、保存済みの成功出力と分けて表示する。
  const currentPythonOutput =
    (state.executionResult?.engine === 'cpython' ||
      state.executionResult?.engine === 'browser-python') &&
    state.executionResult.executionRevision === state.executionRevision &&
    (state.executionResult.status === 'unsupported' ||
      state.executionResult.status === 'code-error')
      ? state.executionResult.console
      : undefined;
  const consoleRecords = currentPythonOutput ?? state.runtimeOutput?.console ?? [];
  const consoleFreshness =
    currentPythonOutput === undefined ? (state.runtimeOutput?.freshness ?? 'current') : 'current';
  // JavaScript解析時の構文エラーはiframeを描画せず、同じ画面にあれば前の表示を保つ。
  const previewSyntaxError =
    state.previewRevision === state.executionRevision && state.runtimeOutput === undefined
      ? state.diagnostics.find(({ code }) => code === 'javascript-analyzer-syntax')
      : undefined;
  const previewErrorFile = previewSyntaxError?.file;
  const previewErrorTarget =
    previewErrorFile === undefined ? 'エディターで' : `「${previewErrorFile}」を開いて`;
  const previewStatus =
    previewSyntaxError === undefined
      ? ''
      : `コードにエラーがあるため、まだプレビューを表示できません。${previewErrorTarget}案内を確認し、直したら「プレビューを更新」を押してください。`;
  const initializationChain = useRef<
    | {
        controller: LearningSessionController;
        settled: Promise<void>;
      }
    | undefined
  >(undefined);
  // 同じURLのloader再検証でもControllerは交代する。旧Sessionのreadyを引き継がない。
  const [initializedSession, setInitializedSession] = useState<{
    controller: LearningSessionController;
    state: InitializationState;
  }>({ controller, state: 'loading' });
  const initialization =
    initializedSession.controller === controller ? initializedSession.state : 'loading';
  const starterFiles = useMemo(
    () => Object.fromEntries(exercise.files.map(({ path, content }) => [path, content])),
    [exercise.files],
  );
  const canReset = useMemo(() => {
    const currentPaths = Object.keys(state.files);
    const starterPaths = Object.keys(starterFiles);
    return (
      currentPaths.length !== starterPaths.length ||
      starterPaths.some((path) => state.files[path] !== starterFiles[path])
    );
  }, [starterFiles, state.files]);
  const lessonFailure =
    state.executionResult?.status === 'type-error' &&
    state.executionResult.diagnostics.some(
      ({ lessonGuardCode }) => lessonGuardCode !== undefined,
    ) &&
    state.executionResult.executionRevision === state.executionRevision;
  const lessonDiagnosticCode =
    lessonFailure && state.executionResult.diagnostics.length === 1
      ? state.executionResult.diagnostics[0]?.lessonGuardCode
      : undefined;
  const showStarterGuidance = !canReset && lessonDiagnosticCode === reactLessonCode.missingState;
  // 実行失敗の案内はその実行結果だけに結び付け、自動再描画での復帰後に残さない。
  // 保存・Resetなど別操作の失敗は従来のoperationErrorとして保持する。
  const displayedOperationError =
    operationError ??
    (!showStarterGuidance && executionFailure?.result === state.executionResult
      ? executionFailure?.message
      : undefined);
  const lessonErrorStatus = showStarterGuidance
    ? '処理は未実装です。手順1から始めましょう。まだ実行・採点していません。'
    : lessonDiagnosticCode === reactLessonCode.immediateCleanup
      ? '購読を解除する手順を確認してください。まだ実行・採点していません。'
      : '課題の手順とコード診断を確認してください。まだ実行・採点していません。';
  const workspaceFiles = useMemo(
    () => (operation === 'reset' ? { ...state.files } : state.files),
    [operation, state.files],
  );
  const editor = useMemo(
    () => createCodeMirrorEditor(learningRuntimeServices.editorLanguageRegistry),
    [],
  );
  const result = state.validationHistory.at(-1);
  const pythonPreparation =
    executionPreparation?.controller === controller &&
    executionPreparation.progress.executionRevision === state.executionRevision &&
    executionPreparation.progress.stage !== 'finished'
      ? executionPreparation.progress
      : undefined;
  const busy = operation !== 'idle' || practiceBusy;
  const viewState: ExerciseViewState = {
    activeFilePath: state.selectedFile,
    activeStepId: state.activeStepId,
    drawerMode,
    relatedSlideId,
    editorFocusRequestId,
  };
  const relatedLesson =
    viewState.relatedSlideId === undefined
      ? undefined
      : workspaceLessons.find(({ slides }) =>
          slides.some(({ id }) => id === viewState.relatedSlideId),
        );
  const relatedSlide = relatedLesson?.slides.find(({ id }) => id === viewState.relatedSlideId);
  const reviewStartSlideId = lesson.slides.at(-1)?.id;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pendingFileSelection.current?.abort();
      operationGenerationRef.current += 1;
      operationAbortRef.current?.abort();
    };
  }, [controller]);

  useEffect(() => {
    if (!restoreEditorFocus) return;
    const frame = requestAnimationFrame(() => {
      setEditorFocusRequestId((current) => current + 1);
      setRestoreEditorFocus(false);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [restoreEditorFocus]);

  /** 画面操作の世代を進め、古いPromise callbackを後続操作から分離する。 */
  const beginOperation = useCallback((): number => {
    pendingFileSelection.current?.abort();
    // 同じSourceの取得中runはqueue内で続くため、画面操作の予約だけでは進捗を消さない。
    operationAbortRef.current?.abort();
    operationAbortRef.current = new AbortController();
    setWaitingForLease(false);
    operationGenerationRef.current += 1;
    return operationGenerationRef.current;
  }, []);

  /** 現在mount中かつ最新世代の画面操作だけがUI副作用を実行できる。 */
  const isCurrentOperation = useCallback(
    (generation: number): boolean =>
      mountedRef.current && operationGenerationRef.current === generation,
    [],
  );

  useEffect(() => {
    const abortController = new AbortController();
    const predecessor = initializationChain.current;
    /** awaitの前後で離脱状態を読み直し、旧処理による通知・UI更新を防ぐ。 */
    const isActive = (): boolean => !abortController.signal.aborted;
    const settled = (async () => {
      try {
        // 旧Controllerのdebounce保存を新しいDraft読込より先に完了させる。
        // 連続再検証でも直前だけでなく、それ以前の保存待ちを引き継ぐ。
        await predecessor?.settled;
        if (predecessor !== undefined && predecessor.controller !== controller) {
          await predecessor.controller.flush();
        }
        await learningRuntimeServices.ready;
        if (!isActive()) return;
        await controller.initialize();
        if (isActive()) {
          learningRuntimeServices.notices.dismiss('error:exercise-initialize');
          setInitializedSession({ controller, state: 'ready' });
        }
      } catch (error: unknown) {
        if (!isActive() || error instanceof StaleExecutionError) return;
        learningRuntimeServices.notices.reportError('exercise-initialize', error);
        setInitializedSession({ controller, state: 'error' });
      }
    })();
    initializationChain.current = { controller, settled };
    return () => {
      abortController.abort();
    };
  }, [controller]);

  useEffect(() => lease.registerBeforeYield(() => controller.flush()), [controller, lease]);

  useLayoutEffect(() => {
    if (initialization !== 'ready' || state.reviewReturn === undefined) return;
    const { scrollOffset } = state.reviewReturn;
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: scrollOffset, behavior: 'auto' });
      controller.closeReview();
      void controller.flush().catch((error: unknown) => {
        learningRuntimeServices.notices.reportError('exercise-save', error);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [controller, initialization, state.reviewReturn]);

  /** 受け付けた操作は自タブの編集権再確認後だけ再開し、古い画面・操作では実行しない。 */
  const waitForOperationLease = useCallback(
    async (generation: number): Promise<boolean> => {
      const signal = operationAbortRef.current?.signal;
      if (signal === undefined || !isCurrentOperation(generation)) return false;
      setWaitingForLease(!lease.isWritable());
      try {
        const writable = await lease.waitUntilWritable(signal);
        return writable && !signal.aborted && isCurrentOperation(generation) && lease.isWritable();
      } finally {
        if (isCurrentOperation(generation)) setWaitingForLease(false);
      }
    },
    [isCurrentOperation, lease],
  );

  /** 必要なら同じiframeを再初期化し、描画までを一つのbusy/error境界で実行する。 */
  const executePreview = useCallback(
    (
      frame: HTMLIFrameElement | undefined,
      shouldPrepare: boolean,
      waitForLease = false,
      viewportId?: string,
    ): void => {
      const generation = beginOperation();
      setOperation('preview');
      setOperationError(undefined);
      setExecutionFailure(undefined);
      void (async () => {
        try {
          if (waitForLease && !(await waitForOperationLease(generation))) return;
          if (shouldPrepare && frame !== undefined) {
            try {
              await controller.prepare(frame);
              if (isCurrentOperation(generation)) setPreviewNeedsPrepare(false);
            } catch (error: unknown) {
              if (isCurrentOperation(generation) && !(error instanceof StaleExecutionError)) {
                setPreviewNeedsPrepare(true);
                setOperationError(previewPreparationErrorMessage());
              }
              return;
            }
          }
          try {
            await controller.previewNow(viewportId);
            if (isCurrentOperation(generation)) {
              setPreviewNeedsPrepare(false);
              learningRuntimeServices.notices.dismiss('error:exercise-preview');
            }
          } catch (error: unknown) {
            if (isCurrentOperation(generation) && !(error instanceof StaleExecutionError)) {
              if (error instanceof ExecutionNotGradableError) setExecutionFailure(error);
              else
                setOperationError(
                  error instanceof PreviewInteractionRequiredError
                    ? error.message
                    : operationErrorMessage('preview'),
                );
            }
          }
        } finally {
          if (isCurrentOperation(generation)) setOperation('idle');
        }
      })();
    },
    [beginOperation, controller, isCurrentOperation, waitForOperationLease],
  );

  useEffect(() => {
    if (
      initialization === 'ready' &&
      controller.environment.backend === 'browser' &&
      controller.environment.mode === 'console'
    ) {
      const frame = requestAnimationFrame(() => {
        executePreview(undefined, false);
      });
      return () => {
        cancelAnimationFrame(frame);
      };
    }
  }, [controller, executePreview, initialization]);

  /** 初回frameを保持し、失敗後も同じsandboxへ再prepareできるようにする。 */
  const preparePreview = useCallback(
    (frame: HTMLIFrameElement): void => {
      previewFrameRef.current = frame;
      executePreview(frame, true);
    },
    [executePreview],
  );

  /** 手動Preview更新を未処理rejectionなしで実行する。 */
  const updatePreview = (): void => {
    if (busy) return;
    const frame = previewFrameRef.current;
    if (frame === undefined && controller.environment.mode !== 'console') {
      setPreviewNeedsPrepare(true);
      setOperationError(previewPreparationErrorMessage());
      return;
    }
    executePreview(frame, previewNeedsPrepare, true);
  };

  /** 判定batch・最新Draft・進捗を同じrevisionで原子的に保存する。 */
  const validate = (): void => {
    if (busy) return;
    statusReturnFocusRef.current = validateTriggerRef.current;
    const generation = beginOperation();
    setOperation('validate');
    setOperationError(undefined);
    setDrawerMode(undefined);
    void (async () => {
      try {
        if (!(await waitForOperationLease(generation))) return;
        const nextResult = await controller.validateNow();
        const executionRevision = nextResult.executionRevision;
        if (executionRevision === null) throw new Error('判定revisionがありません');
        if (nextResult.status !== 'pass' && isCurrentOperation(generation)) {
          setDrawerMode('feedback');
        }
        let persisted;
        try {
          persisted = await lease.runFencedWrite(async (_token, proof) =>
            learningRuntimeServices.runCourseProgressMutation(course.id, async () => {
              const current = await learningRuntimeServices.repository.getCourseVersioned(
                course.id,
              );
              const resultsById = new Map(
                controller
                  .getLastValidationBatch()
                  .map(({ exercise: target, result: targetResult }) => [target.id, targetResult]),
              );
              const progressBatch = validationTargets.map((target) => {
                const targetResult = resultsById.get(target.exercise.id);
                if (targetResult === undefined) {
                  throw new Error(`Workspace判定結果がありません: ${target.exercise.id}`);
                }
                return {
                  ...target,
                  result: {
                    ...targetResult,
                    executionRevision,
                    evaluatedAt: nextResult.evaluatedAt,
                  },
                };
              });
              const firstTarget = progressBatch[0];
              if (firstTarget === undefined) throw new Error('Workspace判定対象がありません');
              let updated = recordValidationFromIndex(
                current.progress,
                course,
                firstTarget.lesson,
                firstTarget.exercise,
                firstTarget.result,
              );
              for (const target of progressBatch.slice(1)) {
                updated = recordValidationFromIndex(
                  updated,
                  course,
                  target.lesson,
                  target.exercise,
                  target.result,
                );
              }
              const draft = controller.getLastValidationDraft(executionRevision);
              const passedIds = progressBatch
                .filter(({ result: targetResult }) => targetResult.status === 'pass')
                .map(({ exercise: target }) => target.id);
              const snapshotsAreCurrent = passedIds.every((id) => {
                const snapshot = draft?.lastPassingSnapshots[id];
                return (
                  snapshot?.editRevision === executionRevision &&
                  snapshot.contentRevision === course.revision
                );
              });
              if (
                draft === undefined ||
                draft.editRevision !== executionRevision ||
                !snapshotsAreCurrent
              ) {
                throw new StaleExecutionError();
              }
              await learningRuntimeServices.repository.putDraftAndCourseFenced(
                draft,
                updated,
                proof,
                current.version,
              );
              return { updated, passedIds };
            }),
          );
        } catch (error: unknown) {
          if (!(error instanceof StaleExecutionError)) {
            learningRuntimeServices.notices.reportError('exercise-save', error);
          }
          throw error;
        }
        if (isCurrentOperation(generation)) {
          learningRuntimeServices.notices.dismiss('error:exercise-save');
        }
        if (persisted.passedIds.length > 0) {
          learningRuntimeServices.passFreshness.markPassed(
            course.id,
            exercise.workspaceId,
            persisted.passedIds,
            executionRevision,
          );
        }
        if (isCurrentOperation(generation)) {
          if (
            nextResult.status === 'pass' &&
            persisted.updated.lessons[lesson.id]?.currentComplete === true
          ) {
            await navigate('completion');
          } else {
            setDrawerMode('feedback');
          }
        }
      } catch (error: unknown) {
        if (isCurrentOperation(generation)) {
          if (error instanceof StaleExecutionError) setDrawerMode(undefined);
          if (error instanceof ExecutionNotGradableError) setExecutionFailure(error);
          else
            setOperationError(
              error instanceof StaleExecutionError
                ? '編集中の内容が変わりました。最新のコードでもう一度判定してください。'
                : error instanceof PreviewInteractionRequiredError
                  ? error.message
                  : operationErrorMessage('validate'),
            );
        }
      } finally {
        if (isCurrentOperation(generation)) setOperation('idle');
      }
    })();
  };

  /** 同じ画面で説明を開き、直接開いた場合は復帰先のボタンも保持する。 */
  const review = (slideId: string, returnFocusTarget?: HTMLButtonElement | null): void => {
    if (!lease.isWritable()) return;
    reviewReturnFocusRef.current = returnFocusTarget ?? null;
    setDrawerMode(undefined);
    setRelatedSlideId(slideId);
  };

  /** 次のHintを開示し、単一Drawer SlotをHintへ切り替える。 */
  const revealNextHint = (): void => {
    if (!lease.isWritable()) return;
    controller.revealNextHint();
    setDrawerMode('hint');
  };

  const selectFile = (path: string): void => {
    pendingFileSelection.current?.abort();
    if (resetInFlightRef.current) return;
    if (lease.isWritable()) {
      controller.selectFile(path);
      return;
    }
    // プレビューから戻る最初のクリックは、自タブの編集権再確認と重なることがある。
    const request = new AbortController();
    pendingFileSelection.current = request;
    void lease.waitUntilWritable(request.signal).then((writable) => {
      if (writable && !request.signal.aborted && lease.isWritable()) controller.selectFile(path);
      if (pendingFileSelection.current === request) pendingFileSelection.current = undefined;
    });
  };

  /** Structured Stepと対象Fileを同じ操作で現在地へ揃える。 */
  const selectStep = (stepId: string): void => {
    const step = exercise.steps.find(({ id }) => id === stepId);
    if (step === undefined) return;
    pendingFileSelection.current?.abort();
    if (lease.isWritable()) controller.selectStep(step.id);
  };

  const briefFirstCapstone = course.id === 'html-css' && lesson.kind === 'capstone';
  const instructionPane = (
    <ExerciseInstructionPane
      steps={exercise.steps}
      activeStepId={viewState.activeStepId}
      onStepChange={selectStep}
      fallbackInstructions={exercise.instructions}
      fallbackAssets={exercise.assets}
      baseUrl={import.meta.env.BASE_URL}
    />
  );

  /** 直接見直した説明はボタンへ、判定からの見直しは従来どおりEditorへ戻す。 */
  const closeRelatedSlide = (): void => {
    setRelatedSlideId(undefined);
    setRestoreEditorFocus(reviewReturnFocusRef.current === null);
  };

  /** 全Starter復元を保存・Previewへ直列化し、失敗時も復元済みstateを保持する。 */
  const resetToStarter = (): void => {
    if (!lease.isWritable() || busy || !canReset) return;
    resetInFlightRef.current = true;
    const generation = beginOperation();
    setOperation('reset');
    setOperationError(undefined);
    setDrawerMode(undefined);
    setRelatedSlideId(undefined);

    let changed: boolean;
    try {
      changed = controller.resetToStarter();
    } catch (error: unknown) {
      resetInFlightRef.current = false;
      learningRuntimeServices.notices.reportError('exercise-save', error);
      setOperationError('最初のコードに戻せませんでした。編集内容はそのまま残っています。');
      setOperation('idle');
      return;
    }
    if (!changed) {
      resetInFlightRef.current = false;
      setResetOpen(false);
      setOperation('idle');
      return;
    }
    setResetOpen(false);

    void (async () => {
      try {
        let saveFailed = false;
        try {
          await controller.flush();
        } catch {
          saveFailed = true;
          if (isCurrentOperation(generation)) {
            setOperationError('最初のコードには戻りましたが、自動保存を完了できませんでした。');
          }
        }
        if (!isCurrentOperation(generation)) return;

        const frame = previewFrameRef.current;
        if (frame === undefined && controller.environment.mode !== 'console') {
          setPreviewNeedsPrepare(true);
          if (!saveFailed) setOperationError(previewPreparationErrorMessage());
          return;
        }
        try {
          await controller.previewNow();
          if (isCurrentOperation(generation)) {
            setPreviewNeedsPrepare(false);
            learningRuntimeServices.notices.dismiss('error:exercise-preview');
          }
        } catch (error: unknown) {
          if (isCurrentOperation(generation) && !(error instanceof StaleExecutionError)) {
            setPreviewNeedsPrepare(true);
            learningRuntimeServices.notices.reportError('exercise-preview', error);
            if (!saveFailed) {
              setOperationError('最初のコードに戻しました。プレビューだけ更新できませんでした。');
            }
          }
        }
      } finally {
        resetInFlightRef.current = false;
        if (isCurrentOperation(generation)) {
          setOperation('idle');
          setRestoreEditorFocus(true);
        }
      }
    })();
  };

  if (initialization === 'loading') {
    return <p role="status">演習を準備しています</p>;
  }
  if (initialization === 'error') {
    return (
      <div role="alert">
        <WorkshopNotice tone="correction" title="演習を準備できませんでした">
          <p>端末の保存領域を確認して、もう一度試してください。</p>
        </WorkshopNotice>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex min-h-11 items-center rounded-workshop-md bg-workshop-primary px-5 py-3 font-bold text-workshop-on-primary"
        >
          もう一度準備する
        </button>
      </div>
    );
  }

  return (
    <LearningViewportShell
      label="コード演習"
      header={
        <LearningToolRail coursePath={`/courses/${course.id}`} lessonTitle={lesson.title}>
          <SaveStatus status={state.saveStatus} />
        </LearningToolRail>
      }
      pager={
        <div className="tc-exercise-pager">
          {displayedOperationError !== undefined ? (
            <p role="alert" className="tc-exercise-operation-error">
              {displayedOperationError}
            </p>
          ) : null}
          <div className="tc-exercise-pager-actions">
            {reviewStartSlideId !== undefined ? (
              <button
                ref={reviewTriggerRef}
                type="button"
                disabled={busy}
                onClick={() => {
                  review(reviewStartSlideId, reviewTriggerRef.current);
                }}
                className="tc-exercise-pager-secondary"
              >
                説明を見直す
              </button>
            ) : null}
            <button
              ref={hintTriggerRef}
              type="button"
              disabled={busy}
              onClick={() => {
                statusReturnFocusRef.current = hintTriggerRef.current;
                setDrawerMode('hint');
              }}
              className="tc-exercise-pager-secondary"
            >
              ヒントを見る
            </button>
            {result !== undefined ? (
              <button
                ref={feedbackTriggerRef}
                type="button"
                disabled={busy}
                onClick={() => {
                  statusReturnFocusRef.current = feedbackTriggerRef.current;
                  setDrawerMode('feedback');
                }}
                className="tc-exercise-pager-secondary"
              >
                判定結果を見る
              </button>
            ) : null}
            <button
              type="button"
              disabled={busy}
              onClick={updatePreview}
              className="tc-exercise-pager-secondary"
            >
              {operation === 'preview' && waitingForLease
                ? '編集権を確認しています'
                : operation === 'preview'
                  ? previewNeedsPrepare
                    ? '再準備しています'
                    : '更新しています'
                  : previewNeedsPrepare
                    ? 'プレビューを再準備'
                    : 'プレビューを更新'}
            </button>
            <button
              ref={validateTriggerRef}
              type="button"
              disabled={busy}
              onClick={validate}
              className="tc-exercise-pager-primary"
            >
              {operation === 'validate'
                ? waitingForLease
                  ? '編集権を確認しています'
                  : '判定しています'
                : '判定する'}
            </button>
            {(controller.environment.mode === 'console' &&
              (operation !== 'idle' || pythonPreparation !== undefined)) ||
            (['typescript', 'react'].includes(exercise.runtime?.kind ?? '') &&
              (operation === 'preview' || operation === 'validate')) ? (
              <button
                type="button"
                className="tc-exercise-pager-secondary"
                onClick={() => {
                  const generation = beginOperation();
                  setExecutionPreparation(undefined);
                  void controller
                    .stop()
                    .then(() => {
                      if (isCurrentOperation(generation))
                        setOperationError('実行を停止しました。採点していません。');
                    })
                    .catch(() => {
                      if (isCurrentOperation(generation))
                        setOperationError(
                          controller.environment.backend === 'local'
                            ? '停止を確認できません。Dockerと学習モードを確認してください。'
                            : '停止を確認できません。編集内容を保存して画面を開き直してください。',
                        );
                    })
                    .finally(() => {
                      if (isCurrentOperation(generation)) setOperation('idle');
                    });
                }}
              >
                実行を停止
              </button>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="tc-exercise-stage-stack">
        {pythonPreparation !== undefined ? (
          <PythonPreparationStatus progress={pythonPreparation} />
        ) : null}
        <div
          className={`tc-exercise-workspace${previewExpanded ? ' tc-exercise-workspace-preview-expanded' : ''}`}
        >
          <aside className="tc-exercise-instructions" aria-label="工程票" tabIndex={0}>
            <header className="tc-exercise-instruction-title">
              <p>コード演習</p>
              <p aria-label="実行環境">
                {controller.environment.backend === 'browser'
                  ? controller.environment.mode === 'console'
                    ? 'ブラウザで実行（Console専用）'
                    : 'ブラウザで実行'
                  : `ローカル ${controller.environment.engine === 'cpython' ? 'CPython' : 'Node.js'}${state.executionResult?.engineVersion ? ` ${state.executionResult.engineVersion}` : ''}で実行`}
              </p>
              {state.executionResult !== undefined &&
              state.executionResult.executionRevision === state.executionRevision ? (
                <p role="status">
                  {state.executionResult.status === 'succeeded'
                    ? '実行できました（合否は「判定する」で確認）'
                    : state.executionResult.status === 'type-error'
                      ? lessonFailure
                        ? lessonErrorStatus
                        : '型を確認してください。まだ実行・採点していません。'
                      : state.executionResult.status === 'unsupported'
                        ? 'この環境では未対応です。採点していません。'
                        : state.executionResult.status === 'stopped'
                          ? '実行を停止しました。採点していません。'
                          : state.executionResult.status === 'system-error'
                            ? '実行環境で問題が起きました。採点していません。'
                            : 'コードのエラーを確認してください。'}
                </p>
              ) : null}
              <h1>{exercise.title}</h1>
            </header>
            {lesson.completion.kind === 'standard' &&
            !lesson.completion.requiredExerciseIds.includes(exercise.id) ? (
              <details open className="tc-exercise-project-brief">
                <summary>追加練習の説明とルール</summary>
                <div>
                  <SlideBlocks
                    blocks={exercise.instructions}
                    assets={exercise.assets}
                    baseUrl={import.meta.env.BASE_URL}
                  />
                </div>
              </details>
            ) : null}
            {lesson.kind !== 'standard' && !briefFirstCapstone ? (
              <details className="tc-exercise-project-brief">
                <summary>制作ブリーフと工程ガイド</summary>
                <div>
                  <SlideBlocks
                    blocks={lesson.project.brief}
                    assets={exercise.assets}
                    baseUrl={import.meta.env.BASE_URL}
                  />
                  <SlideBlocks
                    blocks={lesson.project.guide}
                    assets={exercise.assets}
                    baseUrl={import.meta.env.BASE_URL}
                  />
                </div>
              </details>
            ) : null}
            {briefFirstCapstone ? (
              <CapstoneInstructions
                brief={lesson.project.brief}
                guide={lesson.project.guide}
                assets={exercise.assets}
                baseUrl={import.meta.env.BASE_URL}
              >
                {instructionPane}
              </CapstoneInstructions>
            ) : (
              instructionPane
            )}
            {course.id === 'html-css' && exercise.id === 'html-css-ch00-l01-e01' ? (
              <PortableHtmlExport files={workspaceFiles} disabled={busy} />
            ) : null}
            {course.id === 'tailwind' && exercise.id === 'tailwind-ch02-l01-e01' ? (
              <PortableTailwindExport
                workspaceId={exercise.workspaceId}
                files={workspaceFiles}
                disabled={busy}
              />
            ) : null}
            {exercise.runtime?.kind === 'python' &&
            ['module-import-v1', 'exception-recovery-v1', 'console-project-v1'].includes(
              exercise.runtime.profile,
            ) ? (
              <PortablePythonExport
                workspaceId={exercise.workspaceId}
                files={workspaceFiles}
                disabled={busy}
              />
            ) : null}
          </aside>

          <div
            data-testid="code-workspace"
            className="tc-exercise-editor"
            aria-busy={operation === 'reset'}
            inert={operation === 'reset'}
          >
            <Suspense fallback={<p role="status">エディターを準備しています</p>}>
              <LazyCodeWorkspace
                adapter={editor}
                files={workspaceFiles}
                languages={Object.fromEntries(
                  exercise.files.map(({ path, language }) => [path, language]),
                )}
                selectedFile={viewState.activeFilePath}
                contentRevision={state.executionRevision}
                readOnly={!lease.isWritable() || operation === 'reset'}
                cursors={state.cursors}
                diagnostics={showStarterGuidance ? [] : state.diagnostics}
                editorFocusRequestId={viewState.editorFocusRequestId}
                headerAction={
                  <button
                    ref={resetTriggerRef}
                    type="button"
                    disabled={!canReset || busy}
                    className="inline-flex min-h-11 items-center rounded-workshop-sm border border-workshop-border bg-workshop-surface px-3 py-2 text-sm font-black text-workshop-muted transition-colors duration-[var(--tc-motion-fast)] hover:bg-workshop-raised disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={() => {
                      // 確認画面を開く操作は保存しない。実際のResetは再検証後のleaseで囲う。
                      if (canReset && !busy) setResetOpen(true);
                    }}
                  >
                    最初に戻す
                  </button>
                }
                onChange={(path, content) => {
                  if (!lease.isWritable() || resetInFlightRef.current) return undefined;
                  return controller.edit(path, content);
                }}
                onCursorChange={(path, cursor) => {
                  if (!lease.isWritable() || resetInFlightRef.current) return;
                  controller.setCursor(path, cursor);
                }}
                onSelectedFileChange={selectFile}
              />
            </Suspense>
          </div>

          <div className="tc-exercise-preview">
            <div
              data-testid="runtime-preview-frame"
              data-runtime-mode={controller.environment.mode}
            >
              {controller.environment.mode === 'console' ? (
                <div>
                  <p>
                    {exercise.runtime?.kind === 'python'
                      ? ['python-practice', 'python-oop'].includes(course.id)
                        ? controller.environment.engine === 'cpython'
                          ? '「プレビューを更新」で編集したコードを実行し、出力欄へ結果を表示します。この実行は未採点です。「判定する」は同じコードを固定テストで別実行し、教材のコード条件と実出力を確認します。この教材は入力を使いません。'
                          : 'コードを編集すると出力を自動更新します。「プレビューを更新」で再実行もできます。この実行は未採点です。「判定する」は教材のコード条件と実出力を確認します。この教材は入力を使いません。'
                        : controller.environment.engine === 'cpython'
                          ? '「プレビューを更新」は事前入力で実行します。「練習実行」は対話入力を使える未採点の実行です。「判定する」は練習入力を使わず、同じSourceを固定テストで別実行し、教材のコード条件と全ケースの実出力を確認します。package追加・外部通信は扱いません。'
                          : `コードを編集すると出力を自動更新します。入力欄だけを変えた場合や、同じコードをもう一度実行する場合は「プレビューを更新」を押します。「判定する」は事前入力と教材のコード条件を確認します。${PracticePanel ? '対話入力の対応状況と操作は下の欄で確認できます。' : '実行中の追加入力は未対応です。'}入力行不足は採点しません。`
                      : controller.environment.backend === 'local'
                        ? '編集後に「プレビューを更新」でNode.jsを実行します。Docker切断時は学習モードを再起動し、もう一度実行してください。'
                        : 'script.jsを編集するとConsoleを更新します。配列・オブジェクトの添字と有限のPromise処理に対応します。HTML/CSSの描画・DOM・タイマー・外部通信は使えません。'}
                  </p>
                  {exercise.runtime?.kind === 'python' &&
                  controller.environment.backend === 'browser' ? (
                    <p>
                      <a
                        href={`${import.meta.env.BASE_URL}python-runtime/314.0.7/NOTICES.html`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold underline"
                      >
                        Python実行環境のライセンスと対象ソース（別タブ）
                      </a>
                    </p>
                  ) : null}
                  {acceptsPythonInput ? (
                    <div>
                      {exercise.runtime?.kind === 'python' &&
                      ['exception-recovery-v1', 'console-project-v1'].includes(
                        exercise.runtime.profile,
                      ) ? (
                        <label className="mb-2 flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={withoutPythonInput}
                            disabled={busy}
                            onChange={(event) => {
                              const checked = event.target.checked;
                              setWithoutPythonInput(checked);
                              if (checked) pythonInputBuffer.clear();
                              else pythonInputBuffer.write(pythonInput);
                            }}
                          />
                          入力を渡さない（行不足を確認する）
                        </label>
                      ) : null}
                      <label htmlFor="python-stdin">実行前の入力（1行につきinput 1回）</label>
                      <textarea
                        id="python-stdin"
                        rows={3}
                        maxLength={1024}
                        value={pythonInput}
                        disabled={busy || withoutPythonInput}
                        aria-describedby="python-stdin-help"
                        onChange={(event) => {
                          const value = event.target.value;
                          pythonInputBuffer.write(value);
                          setPythonInput(value);
                        }}
                        className="w-full rounded border p-2"
                      />
                      <p id="python-stdin-help">
                        空欄は空文字列1行です。最大16行・UTF-8で1
                        KiB。実行開始時点の入力で実行します。入力は保存・共有されません。
                        {controller.environment.engine === 'cpython'
                          ? 'この欄は事前入力のプレビュー専用です。対話練習と固定テスト採点は別の操作です。'
                          : PracticePanel
                            ? '対話練習の対応状況と入力欄は下に表示します。練習の結果は採点へ反映しません。'
                            : '実行中の入力待ちは未対応です。'}
                      </p>
                      <p role="status">
                        {practiceBusy
                          ? '練習用の入力は下の専用欄で受け付けます'
                          : controller.environment.engine === 'cpython' && operation === 'validate'
                            ? '採点は固定入力で実行しています'
                            : busy
                              ? '入力を確定して実行しています'
                              : '実行前の入力を受け付けています'}
                      </p>
                    </div>
                  ) : null}
                  {PracticePanel ? (
                    <Suspense fallback={<p>対話練習を準備しています。</p>}>
                      <PracticePanel
                        key={`${exercise.id}:${String(state.executionRevision)}`}
                        exerciseId={exercise.id}
                        contentRevision={course.revision}
                        exerciseSessionId={`${course.id}:${exercise.id}`}
                        executionRevision={state.executionRevision}
                        files={state.files}
                        disabled={operation !== 'idle' || !lease.isWritable()}
                        onBusyChange={setPracticeBusy}
                        prepare={() => controller.stop()}
                      />
                    </Suspense>
                  ) : null}
                  <RuntimeConsole
                    records={consoleRecords.slice(0, 200)}
                    freshness={consoleFreshness}
                  />
                  {consoleRecords.length > 200 ? (
                    <p>表示は先頭200行までです。出力を減らして再実行してください。</p>
                  ) : null}
                </div>
              ) : (
                <>
                  {requiresPreviewInteraction(
                    validationTargets.map(({ exercise: target }) => target),
                  ) ? (
                    <p>
                      プレビュー内のボタンをクリックするか、Tabで移動してEnterまたはSpaceで操作してから採点してください。
                    </p>
                  ) : null}
                  {previewExpanded && lessonFailure ? (
                    <p role="status">
                      {lessonErrorStatus}「編集画面に戻す」でコードを確認できます。
                    </p>
                  ) : null}
                  <PreviewFrame
                    key={`${course.id}:${exercise.id}`}
                    onReady={preparePreview}
                    viewports={exercise.previewViewports}
                    selectedViewportId={controller.getPreviewViewportId()}
                    controlsDisabled={busy}
                    onViewportChange={(id) => {
                      if (busy) return;
                      executePreview(previewFrameRef.current, previewNeedsPrepare, true, id);
                    }}
                    expanded={previewExpanded}
                    onExpandedChange={setPreviewExpanded}
                    consoleEnabled={exercise.runtime !== undefined}
                    primaryOutput={exercise.runtime?.primaryOutput ?? 'preview'}
                    previewStatus={exercise.runtime?.kind === 'javascript' ? previewStatus : undefined}
                    consoleRecords={state.runtimeOutput?.console ?? []}
                    consoleFreshness={state.runtimeOutput?.freshness ?? 'current'}
                    {...(state.runtimeOutput === undefined
                      ? {}
                      : { consoleUpdateSequence: state.runtimeOutput.updateSequence })}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <div data-testid="validation-feedback">
        <ExerciseStatusDrawer
          mode={viewState.drawerMode}
          result={result}
          hints={exercise.hints}
          revealedHintIds={state.revealedHintIds}
          placement="side"
          busy={busy}
          returnFocusRef={statusReturnFocusRef}
          onClose={() => {
            setDrawerMode(undefined);
          }}
          onRevealNextHint={revealNextHint}
          onReviewSlide={review}
          onResolveCodeError={() => {
            setDrawerMode(undefined);
            setEditorFocusRequestId((current) => current + 1);
          }}
          onRetrySystemError={() => {
            setDrawerMode(undefined);
            validate();
          }}
        />
      </div>

      <LearningDrawer
        open={resetOpen}
        title="最初のコードに戻しますか？"
        placement="bottom"
        initialFocusRef={resetCancelRef}
        returnFocusRef={resetTriggerRef}
        onClose={() => {
          if (!busy) setResetOpen(false);
        }}
      >
        <div className="space-y-4">
          <p className="text-workshop-muted">
            現在の編集内容と全ファイルを演習開始時のコードへ戻します。開示したヒントと判定結果も消えます。
          </p>
          <div className="flex flex-wrap justify-end gap-3">
            <button
              ref={resetCancelRef}
              type="button"
              disabled={busy}
              className="inline-flex min-h-11 items-center justify-center rounded-workshop-sm border border-workshop-border bg-workshop-surface px-4 py-2 font-black text-workshop-muted disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => {
                setResetOpen(false);
              }}
            >
              編集を続ける
            </button>
            <button
              type="button"
              disabled={busy || !canReset || !lease.isWritable()}
              className="inline-flex min-h-11 items-center justify-center rounded-workshop-sm bg-workshop-correction px-4 py-2 font-black text-workshop-on-primary disabled:cursor-not-allowed disabled:opacity-50"
              onClick={resetToStarter}
            >
              最初のコードに戻す
            </button>
          </div>
        </div>
      </LearningDrawer>

      <LearningDrawer
        open={relatedSlide !== undefined}
        title={relatedSlide === undefined ? '関連スライド' : `関連スライド：${relatedSlide.title}`}
        placement="side"
        returnFocusRef={reviewReturnFocusRef}
        onClose={closeRelatedSlide}
      >
        {relatedSlide !== undefined ? (
          <div className="tc-exercise-related-slide min-w-0 grid-cols-1">
            <p>コードと判定履歴を保ったまま、直前の説明を確認できます。</p>
            <label className="grid min-w-0 gap-2 font-bold">
              見直す説明
              <select
                aria-label="見直す説明"
                value={relatedSlide.id}
                onChange={(event) => {
                  if (lease.isWritable()) setRelatedSlideId(event.currentTarget.value);
                }}
                className="min-h-11 w-full min-w-0 rounded-workshop-sm border border-workshop-border bg-workshop-surface px-3 py-2"
              >
                {relatedLesson?.slides.map((slide, index) => (
                  <option key={slide.id} value={slide.id}>
                    {index + 1}. {slide.title}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <SlideCodeReference
                slide={workspaceLessons
                  .find(({ slides }) => slides.some(({ id }) => id === relatedSlide.id))
                  ?.slides.find(({ id }) => id === relatedSlide.codeReferenceSlideId)}
                baseUrl={import.meta.env.BASE_URL}
              />
              <SlideBlocks
                key={relatedSlide.id}
                blocks={relatedSlide.blocks}
                assets={relatedSlide.assets}
                baseUrl={import.meta.env.BASE_URL}
              />
            </div>
            <button type="button" onClick={closeRelatedSlide} className="tc-exercise-pager-primary">
              演習へ戻る
            </button>
          </div>
        ) : null}
      </LearningDrawer>
    </LearningViewportShell>
  );
}
