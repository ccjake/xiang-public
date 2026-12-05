/**
 * 《棋理透视》Zustand 全局状态管理
 * 负责：棋盘状态、历史回溯/悔棋、战术目镜 4 图层开关、按谱演练与错着战术诊断。
 */

import { create } from 'zustand';
import { LESSONS, LessonScenario, getLessonById } from '../data/lessons';
import { BoardAnalysis, analyzeBoard } from '../engine/analyzer';
import {
  BoardState,
  Move,
  Position,
  applyMove,
  getGameStatus,
  getPieceLabel,
  parseFen,
  posKey,
  samePos,
  toChineseNotation,
} from '../engine/xiangqi';
import { soundFX } from '../utils/sound';

export interface TacticalLayers {
  /** 1. 安全状态光环与攻防重数角标 */
  safetyHalo: boolean;
  /** 2. 落点质量透视（选中/悬停棋子时显示安全绿点与危险红叉） */
  moveQuality: boolean;
  /** 3. 战术连线与炮架射线 */
  tacticalLines: boolean;
  /** 4. 控制力场热力图 */
  controlHeatmap: boolean;
}

export interface HistoryEntry {
  state: BoardState;
  lastMove: Move | null;
  notation: string | null;
  commentary: string;
  gogglesTip?: string;
}

export interface MistakeFeedback {
  attemptedNotation: string;
  expectedNotation: string;
  expectedFrom: Position;
  expectedTo: Position;
  /** 战术诊断要点：高亮展示走错后哪颗子变红警报或控制力/攻防重数如何恶化 */
  diagnostics: string[];
  /** 需要棋盘上特别脉冲高亮提示的问题子坐标 */
  highlightedPositions: Position[];
}

interface GameStoreState {
  lesson: LessonScenario;
  /** 是否开启“按谱演练”引导模式（关掉即自由拆解） */
  isGuidedMode: boolean;
  /** 历史快照栈，支持随时悔棋与步数回溯 */
  history: HistoryEntry[];
  /** 当前所处历史步索引（0 = 初始局面） */
  currentIndex: number;
  /** 当前按谱演练进度索引（对应 lesson.steps） */
  lessonStepIndex: number;
  /** 当前是否已通关当前教学/残局 */
  lessonCompleted: boolean;
  /** 当前点击选中的棋子 */
  selectedPos: Position | null;
  /** 当前鼠标悬停的棋子（仅在不冲突时预览落点与连线） */
  hoveredPos: Position | null;
  /** 战术目镜 4 个图层开关 */
  layers: TacticalLayers;
  /** 音效开关 */
  soundEnabled: boolean;
  /** 错着后的棋理可视化诊断反馈 */
  mistakeFeedback: MistakeFeedback | null;
  /** 自动演示/AI 应招中标志 */
  isAutoPlaying: boolean;

  // Actions
  selectLesson: (lessonId: string) => void;
  setGuidedMode: (guided: boolean) => void;
  toggleLayer: (layer: keyof TacticalLayers) => void;
  setAllLayers: (enabled: boolean) => void;
  toggleSound: () => void;
  setSelectedPos: (pos: Position | null) => void;
  setHoveredPos: (pos: Position | null) => void;
  attemptMove: (from: Position, to: Position) => boolean;
  stepBack: () => void;
  stepForward: () => void;
  jumpToHistory: (index: number) => void;
  loadHistorySnapshot: (entries: HistoryEntry[], targetIndex: number) => void;
  resetCurrentLesson: () => void;
  playNextDemoStep: () => void;
  clearMistakeFeedback: () => void;
}

/** 对比走法前后的局势分析，生成“为何此步不如棋谱正着”的可视化诊断 */
function buildMistakeDiagnostics(
  beforeState: BoardState,
  afterAttemptState: BoardState,
  attemptedMove: Move,
  expectedMove: Move,
  expectedNotation: string,
  attemptedNotation: string
): MistakeFeedback {
  const beforeAnalysis: BoardAnalysis = analyzeBoard(beforeState);
  const afterAnalysis: BoardAnalysis = analyzeBoard(afterAttemptState);
  const movingSide = attemptedMove.piece.side;

  const diagnostics: string[] = [];
  const highlightedPositions: Position[] = [];

  // 1. 检查走完这步后，己方是否有新变红（无根挂起/danger）的棋子
  const beforeDangerIds = new Set(
    (movingSide === 'red'
      ? beforeAnalysis.summary.redDangerPieces
      : beforeAnalysis.summary.blackDangerPieces
    ).map((p) => p.piece.id)
  );
  const afterDanger =
    movingSide === 'red'
      ? afterAnalysis.summary.redDangerPieces
      : afterAnalysis.summary.blackDangerPieces;

  for (const dp of afterDanger) {
    if (!beforeDangerIds.has(dp.piece.id)) {
      const label = getPieceLabel(dp.piece);
      diagnostics.push(
        `红色警报恶化：这步【${attemptedNotation}】导致己方「${label}」陷入无根挂起状态（🛡️0 vs ⚔️${dp.attackersCount}），面临白送风险！`
      );
      highlightedPositions.push(dp.pos);
    }
  }

  // 2. 检查是否有高价值子变成黄色亏损预警（warning）
  const beforeWarnIds = new Set(
    (movingSide === 'red'
      ? beforeAnalysis.summary.redWarningPieces
      : beforeAnalysis.summary.blackWarningPieces
    ).map((p) => p.piece.id)
  );
  const afterWarn =
    movingSide === 'red'
      ? afterAnalysis.summary.redWarningPieces
      : afterAnalysis.summary.blackWarningPieces;

  for (const wp of afterWarn) {
    if (!beforeWarnIds.has(wp.piece.id)) {
      const label = getPieceLabel(wp.piece);
      diagnostics.push(
        `兑子亏损预警：己方「${label}」遭到敌方低价值子力瞄准或火力压制（🛡️${wp.protectorsCount} vs ⚔️${wp.attackersCount}）。`
      );
      highlightedPositions.push(wp.pos);
    }
  }

  // 3. 对比与棋谱正着的控制力场差值
  const { nextState: expectedAfter } = applyMove(
    beforeState,
    expectedMove.from,
    expectedMove.to
  );
  const expectedAnalysis = analyzeBoard(expectedAfter);

  const attemptControl =
    movingSide === 'red'
      ? afterAnalysis.summary.redControlTotal -
        afterAnalysis.summary.blackControlTotal
      : afterAnalysis.summary.blackControlTotal -
        afterAnalysis.summary.redControlTotal;
  const expectedControl =
    movingSide === 'red'
      ? expectedAnalysis.summary.redControlTotal -
        expectedAnalysis.summary.blackControlTotal
      : expectedAnalysis.summary.blackControlTotal -
        expectedAnalysis.summary.redControlTotal;

  const expectedStatus = getGameStatus(expectedAfter);
  if (expectedStatus.status === 'checkmate') {
    diagnostics.push(
      `错失绝杀良机：此时走正着【${expectedNotation}】可直接将死对方，而【${attemptedNotation}】放走了黑将。`
    );
  } else if (expectedStatus.inCheck) {
    diagnostics.push(
      `节奏偏缓：正着【${expectedNotation}】可直接将军夺取先手并压缩对方退路。`
    );
  } else if (expectedControl - attemptControl >= 0.4) {
    diagnostics.push(
      `控制力场不及正着：正着【${expectedNotation}】净控制力高出 ${(
        expectedControl - attemptControl
      ).toFixed(1)} 点，能更有效抢占关键咽喉。`
    );
  }

  // 4. 检查落子点自身的攻防重数
  const movedSafety = afterAnalysis.pieceSafetyMap[posKey(attemptedMove.to)];
  if (
    movedSafety &&
    movedSafety.attackersCount > movedSafety.protectorsCount &&
    diagnostics.length === 0
  ) {
    diagnostics.push(
      `落点攻防失衡：「${getPieceLabel(attemptedMove.piece)}」落位后保护仅 🛡️${
        movedSafety.protectorsCount
      }，却受到 ⚔️${movedSafety.attackersCount} 重威胁。`
    );
    highlightedPositions.push(attemptedMove.to);
  }

  if (diagnostics.length === 0) {
    diagnostics.push(
      `这步【${attemptedNotation}】虽无直接送子，但偏离了本课核心棋理。推荐观察绿色高亮箭头，尝试正着【${expectedNotation}】体会子力协同！`
    );
  }

  if (highlightedPositions.length === 0) {
    highlightedPositions.push(attemptedMove.to);
  }

  return {
    attemptedNotation,
    expectedNotation,
    expectedFrom: expectedMove.from,
    expectedTo: expectedMove.to,
    diagnostics,
    highlightedPositions,
  };
}

function createInitialHistoryForLesson(lesson: LessonScenario): HistoryEntry[] {
  return [
    {
      state: parseFen(lesson.initialFen),
      lastMove: null,
      notation: null,
      commentary: lesson.introCommentary,
    },
  ];
}

let autoReplyTimer: ReturnType<typeof setTimeout> | null = null;

function clearAutoReplyTimer() {
  if (autoReplyTimer !== null) {
    clearTimeout(autoReplyTimer);
    autoReplyTimer = null;
  }
}

const defaultLesson = LESSONS[1]; // 默认展示经典定式或标准开局，此处以标准开局首屏呈现更清爽
const initialLesson = LESSONS[0] ?? defaultLesson;

export const useGameStore = create<GameStoreState>((set, get) => ({
  lesson: initialLesson,
  isGuidedMode: initialLesson.mode !== 'free',
  history: createInitialHistoryForLesson(initialLesson),
  currentIndex: 0,
  lessonStepIndex: 0,
  lessonCompleted: false,
  selectedPos: null,
  hoveredPos: null,
  layers: { ...initialLesson.recommendedLayers },
  soundEnabled: true,
  mistakeFeedback: null,
  isAutoPlaying: false,

  selectLesson: (lessonId: string) => {
    clearAutoReplyTimer();
    const lesson = getLessonById(lessonId);
    set({
      lesson,
      isGuidedMode: lesson.mode !== 'free',
      history: createInitialHistoryForLesson(lesson),
      currentIndex: 0,
      lessonStepIndex: 0,
      lessonCompleted: false,
      selectedPos: null,
      hoveredPos: null,
      layers: { ...lesson.recommendedLayers },
      mistakeFeedback: null,
      isAutoPlaying: false,
    });
  },

  setGuidedMode: (guided: boolean) => {
    clearAutoReplyTimer();
    const { lesson } = get();
    if (guided && lesson.steps.length === 0) return;
    if (guided) {
      // 切回按谱演练时重置到初始局面，保证谱步同步
      set({
        isGuidedMode: true,
        history: createInitialHistoryForLesson(lesson),
        currentIndex: 0,
        lessonStepIndex: 0,
        lessonCompleted: false,
        selectedPos: null,
        mistakeFeedback: null,
        isAutoPlaying: false,
      });
    } else {
      set({
        isGuidedMode: false,
        mistakeFeedback: null,
        isAutoPlaying: false,
      });
    }
  },

  toggleLayer: (layer) =>
    set((state) => ({
      layers: {
        ...state.layers,
        [layer]: !state.layers[layer],
      },
    })),

  setAllLayers: (enabled: boolean) =>
    set({
      layers: {
        safetyHalo: enabled,
        moveQuality: enabled,
        tacticalLines: enabled,
        controlHeatmap: enabled,
      },
    }),

  toggleSound: () =>
    set((state) => {
      const next = !state.soundEnabled;
      soundFX.setEnabled(next);
      return { soundEnabled: next };
    }),

  setSelectedPos: (pos) => set({ selectedPos: pos }),
  setHoveredPos: (pos) => set({ hoveredPos: pos }),
  clearMistakeFeedback: () => set({ mistakeFeedback: null }),

  attemptMove: (from: Position, to: Position): boolean => {
    const store = get();
    if (store.isAutoPlaying) return false;

    const currentEntry = store.history[store.currentIndex];
    const currentState = currentEntry.state;
    const currentStatus = getGameStatus(currentState);
    if (
      currentStatus.status === 'checkmate' ||
      currentStatus.status === 'stalemate'
    ) {
      return false;
    }

    // 先验证规则引擎合法性
    let result: { nextState: BoardState; move: Move };
    try {
      result = applyMove(currentState, from, to);
    } catch {
      return false;
    }

    const notation = toChineseNotation(currentState.grid, result.move);

    // 若处于按谱演练模式且当前有谱步待走
    if (
      store.isGuidedMode &&
      store.lesson.steps.length > 0 &&
      store.lessonStepIndex < store.lesson.steps.length &&
      store.currentIndex === store.lessonStepIndex
    ) {
      const expectedStep = store.lesson.steps[store.lessonStepIndex];
      const matchesExpected =
        samePos(from, expectedStep.from) && samePos(to, expectedStep.to);

      if (!matchesExpected) {
        // 走错棋谱正着：不报错崩溃，而是生成可视化战术诊断，高亮红警报与正着引导！
        const expectedPiece =
          currentState.grid[expectedStep.from.row][expectedStep.from.col];
        const expectedMove: Move = {
          from: expectedStep.from,
          to: expectedStep.to,
          piece: expectedPiece ?? result.move.piece,
          captured: currentState.grid[expectedStep.to.row][expectedStep.to.col],
        };

        const feedback = buildMistakeDiagnostics(
          currentState,
          result.nextState,
          result.move,
          expectedMove,
          expectedStep.notation,
          notation
        );

        soundFX.playMistake();
        set({
          selectedPos: null,
          mistakeFeedback: feedback,
        });
        return false;
      }

      // 走对了棋谱正着！
      const nextStepIdx = store.lessonStepIndex + 1;
      const completed = nextStepIdx >= store.lesson.steps.length;
      const newEntry: HistoryEntry = {
        state: result.nextState,
        lastMove: result.move,
        notation,
        commentary: expectedStep.commentary,
        gogglesTip: expectedStep.gogglesTip,
      };
      const nextHistory = [
        ...store.history.slice(0, store.currentIndex + 1),
        newEntry,
      ];

      const statusAfter = getGameStatus(result.nextState);
      if (statusAfter.status === 'checkmate' || completed) {
        soundFX.playVictory();
      } else if (statusAfter.inCheck) {
        soundFX.playCheck();
      } else if (result.move.captured) {
        soundFX.playCapture();
      } else {
        soundFX.playMove();
      }

      set({
        history: nextHistory,
        currentIndex: nextHistory.length - 1,
        lessonStepIndex: nextStepIdx,
        lessonCompleted: completed,
        selectedPos: null,
        mistakeFeedback: null,
      });

      // 若下一步轮到系统一方（如黑方自动应招），延迟 520ms 平滑落子
      if (!completed) {
        const nextStep = store.lesson.steps[nextStepIdx];
        if (
          store.lesson.playerSide !== 'both' &&
          nextStep.side !== store.lesson.playerSide
        ) {
          set({ isAutoPlaying: true });
          clearAutoReplyTimer();
          autoReplyTimer = setTimeout(() => {
            const latest = get();
            if (!latest.isGuidedMode || latest.lessonStepIndex !== nextStepIdx) {
              set({ isAutoPlaying: false });
              return;
            }
            const cur = latest.history[latest.currentIndex].state;
            try {
              const autoRes = applyMove(cur, nextStep.from, nextStep.to);
              const autoNotation = toChineseNotation(cur.grid, autoRes.move);
              const afterAutoIdx = nextStepIdx + 1;
              const autoCompleted = afterAutoIdx >= latest.lesson.steps.length;
              const autoEntry: HistoryEntry = {
                state: autoRes.nextState,
                lastMove: autoRes.move,
                notation: autoNotation,
                commentary: nextStep.commentary,
                gogglesTip: nextStep.gogglesTip,
              };
              const updatedHistory = [
                ...latest.history.slice(0, latest.currentIndex + 1),
                autoEntry,
              ];
              const autoStatus = getGameStatus(autoRes.nextState);
              if (autoCompleted) {
                soundFX.playVictory();
              } else if (autoStatus.inCheck) {
                soundFX.playCheck();
              } else if (autoRes.move.captured) {
                soundFX.playCapture();
              } else {
                soundFX.playMove();
              }
              set({
                history: updatedHistory,
                currentIndex: updatedHistory.length - 1,
                lessonStepIndex: afterAutoIdx,
                lessonCompleted: autoCompleted,
                isAutoPlaying: false,
              });
            } catch {
              set({ isAutoPlaying: false });
            }
          }, 520);
        }
      }

      return true;
    }

    // 自由对弈 / 拆解模式
    const statusAfter = getGameStatus(result.nextState);
    let autoCommentary = `${result.move.piece.side === 'red' ? '红方' : '黑方'}走【${notation}】`;
    if (statusAfter.status === 'checkmate') {
      autoCommentary += ` —— 绝杀！${statusAfter.winner === 'red' ? '红方' : '黑方'}获胜！`;
      soundFX.playVictory();
    } else if (statusAfter.status === 'stalemate') {
      autoCommentary += ` —— 困毙！${statusAfter.winner === 'red' ? '红方' : '黑方'}获胜！`;
      soundFX.playVictory();
    } else if (statusAfter.inCheck) {
      autoCommentary += ' —— 将军！注意观察保护网与解将路线。';
      soundFX.playCheck();
    } else if (result.move.captured) {
      autoCommentary += `，吃掉对方「${getPieceLabel(result.move.captured)}」。`;
      soundFX.playCapture();
    } else {
      autoCommentary += '。观察棋盘光环与攻防重数变化。';
      soundFX.playMove();
    }

    const newEntry: HistoryEntry = {
      state: result.nextState,
      lastMove: result.move,
      notation,
      commentary: autoCommentary,
    };

    const nextHistory = [
      ...store.history.slice(0, store.currentIndex + 1),
      newEntry,
    ];

    set({
      history: nextHistory,
      currentIndex: nextHistory.length - 1,
      selectedPos: null,
      mistakeFeedback: null,
    });
    return true;
  },

  playNextDemoStep: () => {
    const store = get();
    if (store.isAutoPlaying) return;
    if (store.lesson.steps.length === 0) return;
    if (store.lessonStepIndex >= store.lesson.steps.length) return;

    // 若用户正在历史回看，先跳回最新步
    if (store.currentIndex !== store.history.length - 1) {
      set({ currentIndex: store.history.length - 1 });
    }

    const step = store.lesson.steps[store.lessonStepIndex];
    const currentState = get().history[get().currentIndex].state;
    try {
      const res = applyMove(currentState, step.from, step.to);
      const notation = toChineseNotation(currentState.grid, res.move);
      const nextStepIdx = store.lessonStepIndex + 1;
      const completed = nextStepIdx >= store.lesson.steps.length;
      const entry: HistoryEntry = {
        state: res.nextState,
        lastMove: res.move,
        notation,
        commentary: step.commentary,
        gogglesTip: step.gogglesTip,
      };
      const nextHistory = [...get().history, entry];
      const status = getGameStatus(res.nextState);
      if (status.status === 'checkmate' || completed) soundFX.playVictory();
      else if (status.inCheck) soundFX.playCheck();
      else if (res.move.captured) soundFX.playCapture();
      else soundFX.playMove();

      set({
        history: nextHistory,
        currentIndex: nextHistory.length - 1,
        lessonStepIndex: nextStepIdx,
        lessonCompleted: completed,
        selectedPos: null,
        mistakeFeedback: null,
      });
    } catch {
      // ignore if out of sync
    }
  },

  stepBack: () => {
    clearAutoReplyTimer();
    const { currentIndex, isGuidedMode, lesson } = get();
    if (currentIndex <= 0) return;

    // 在按谱演练且单方执棋模式下，悔棋回退到上一个玩家回合
    let targetIndex = currentIndex - 1;
    if (
      isGuidedMode &&
      lesson.playerSide !== 'both' &&
      targetIndex > 0 &&
      get().history[targetIndex].state.turn !== lesson.playerSide
    ) {
      targetIndex = Math.max(0, targetIndex - 1);
    }

    set({
      currentIndex: targetIndex,
      lessonStepIndex: isGuidedMode ? targetIndex : get().lessonStepIndex,
      lessonCompleted: false,
      selectedPos: null,
      mistakeFeedback: null,
      isAutoPlaying: false,
    });
  },

  stepForward: () => {
    clearAutoReplyTimer();
    const { currentIndex, history, isGuidedMode, lesson } = get();
    if (currentIndex >= history.length - 1) return;
    const nextIdx = currentIndex + 1;
    set({
      currentIndex: nextIdx,
      lessonStepIndex: isGuidedMode ? nextIdx : get().lessonStepIndex,
      lessonCompleted: isGuidedMode && nextIdx >= lesson.steps.length,
      selectedPos: null,
      mistakeFeedback: null,
      isAutoPlaying: false,
    });
  },

  jumpToHistory: (index: number) => {
    clearAutoReplyTimer();
    const { history, isGuidedMode, lesson } = get();
    if (index < 0 || index >= history.length) return;
    set({
      currentIndex: index,
      lessonStepIndex: isGuidedMode ? index : get().lessonStepIndex,
      lessonCompleted: isGuidedMode && index >= lesson.steps.length,
      selectedPos: null,
      mistakeFeedback: null,
      isAutoPlaying: false,
    });
  },

  loadHistorySnapshot: (entries: HistoryEntry[], targetIndex: number) => {
    clearAutoReplyTimer();
    if (entries.length === 0) return;
    const clampedIdx = Math.max(0, Math.min(entries.length - 1, targetIndex));
    set({
      isGuidedMode: false,
      history: entries,
      currentIndex: clampedIdx,
      lessonStepIndex: 0,
      lessonCompleted: false,
      selectedPos: null,
      hoveredPos: null,
      mistakeFeedback: null,
      isAutoPlaying: false,
    });
  },

  resetCurrentLesson: () => {
    clearAutoReplyTimer();
    const { lesson } = get();
    set({
      history: createInitialHistoryForLesson(lesson),
      currentIndex: 0,
      lessonStepIndex: 0,
      lessonCompleted: false,
      selectedPos: null,
      hoveredPos: null,
      mistakeFeedback: null,
      isAutoPlaying: false,
    });
  },
}));
