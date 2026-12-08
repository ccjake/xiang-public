import { Bot, ChevronLeft, Compass, Crown, Eye, History, RotateCcw, Settings } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DIFFICULTY_PRESETS } from './ai';
import { useAISparring } from './ai/useAISparring';
import { Board, type ReviewArrow } from './components/Board';
import { useBranchAnalysis } from './review/useBranchAnalysis';
import { BountyCelebrationModal } from './components/BountyCelebrationModal';
import { GameLibrary } from './components/GameLibrary';
import { GameOverModal } from './components/GameOverModal';
import { OpeningRateBar } from './components/OpeningRateBar';
import { ReviewBar } from './components/ReviewBar';
import { SettingsDrawer } from './components/SettingsDrawer';
import {
  SkillPracticeMode,
  SkillPracticeView,
} from './components/SkillPracticeView';
import { SkillTreeView } from './components/SkillTreeView';
import { StartScreen, type StartStep } from './components/StartScreen';
import { RecordImport } from './components/RecordImport';
import { useBackNavigation } from './useBackNavigation';
import { FEATURES } from './config/features';
import {
  rebuildLibraryHistory,
  type LibraryGame,
  type LibrarySummary,
  type OpeningFilter,
} from './data/gameLibrary';
import { getOpeningRates, getOutcomeMeta } from './data/openingStats';
import { analyzeBoard } from './engine/analyzer';
import { detectBountyTrigger } from './engine/skillDetector';
import {
  Move,
  Position,
  Side,
  applyMove,
  getGameStatus,
  getPieceLabel,
  parseFen,
  samePos,
  toChineseNotation,
  toFen,
} from './engine/xiangqi';
import {
  deleteSavedMatch,
  extractReviewPuzzles,
  listSavedMatches,
  rebuildHistoryFromSavedMatch,
  runGameReviewAnalysis,
  saveMatchRecord,
  type ReviewPuzzleItem,
  type SavedMatchRecord,
} from './review';
import { useAIStore, type PresetDifficulty } from './store/useAIStore';
import { useGameStore, type HistoryEntry } from './store/gameStore';
import { useReviewStore } from './store/useReviewStore';
import { getSkillDisplayName, useSkillStore } from './store/useSkillStore';
import { activeTheme, type EntrancePhase } from './themes';
import { SkillNode } from './types/skill';
import { soundFX } from './utils/sound';

const { fallMs: ENTRANCE_FALL_MS, pullMs: ENTRANCE_PULL_MS, getSpawnSchedule } =
  activeTheme.entrance;

type AppViewMode = 'board' | 'skill-tree' | 'skill-practice';

export default function App() {
  const {
    lesson,
    isGuidedMode,
    history,
    currentIndex,
    lessonStepIndex,
    lessonCompleted,
    selectedPos,
    hoveredPos,
    layers,
    soundEnabled,
    mistakeFeedback,
    isAutoPlaying,
    selectLesson,
    setGuidedMode,
    toggleLayer,
    setAllLayers,
    toggleSound,
    setSelectedPos,
    setHoveredPos,
    attemptMove,
    stepBack,
    stepForward,
    jumpToHistory,
    loadHistorySnapshot,
    resetCurrentLesson,
    playNextDemoStep,
    clearMistakeFeedback,
  } = useGameStore();

  const {
    isReviewMode,
    isAutoPlayingReview,
    branchOriginIndex,
    branchLabel,
    report: reviewReport,
    drillQueue,
    drillIndex,
    drillStatus,
    drillFeedback,
    drillShowHint,
    drillSolvedCount,
  } = useReviewStore();

  const {
    skills,
    activeBountySkillId,
    setActiveBounty,
    setCustomSkillName,
  } = useSkillStore();

  const [activeView, setActiveView] = useState<AppViewMode>('board');
  const [practiceTarget, setPracticeTarget] = useState<{
    skillId: string;
    mode: SkillPracticeMode;
  } | null>(null);
  const [celebration, setCelebration] = useState<{
    skill: SkillNode;
    reason: string;
  } | null>(null);

  const [atStart, setAtStart] = useState(true);
  const [startStep, setStartStep] = useState<StartStep>('menu');
  const [libraryTab, setLibraryTab] = useState<'browse' | 'compare'>('browse');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [libraryRecord, setLibraryRecord] = useState<{
    summary: LibrarySummary;
    playablePlies: number;
    opening?: OpeningFilter;
    openingPath?: string;
  } | null>(null);
  const [entrancePhase, setEntrancePhase] = useState<EntrancePhase>('done');
  const entering = entrancePhase !== 'done';
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showAdvancedStats, setShowAdvancedStats] = useState(false);
  const [gameOverModalOpen, setGameOverModalOpen] = useState(false);
  const [gameOverDismissed, setGameOverDismissed] = useState(false);
  const [savedMatches, setSavedMatches] = useState<SavedMatchRecord[]>(() =>
    listSavedMatches()
  );
  const reviewAbortRef = useRef<AbortController | null>(null);
  const lastSavedMatchKeyRef = useRef<string | null>(null);

  const currentEntry = history[currentIndex];
  const boardState = currentEntry.state;

  const analysis = useMemo(
    () => analyzeBoard(boardState, selectedPos),
    [boardState, selectedPos]
  );

  const gameStatus = useMemo(() => getGameStatus(boardState), [boardState]);
  const isGameOver =
    gameStatus.status === 'checkmate' || gameStatus.status === 'stalemate';

  const activeBountySkill = activeBountySkillId
    ? skills[activeBountySkillId] ?? null
    : null;

  const totalSkillCount = Object.keys(skills).length;
  const unlockedSkillCount = useMemo(
    () => Object.values(skills).filter((s) => s.tier >= 1).length,
    [skills]
  );

  // 实战棋盘落子处理：支持复盘错题重练判题 & 复盘主线无损变招试演
  const handleBoardAttemptMove = useCallback((from: Position, to: Position) => {
    const preGame = useGameStore.getState();
    const reviewStore = useReviewStore.getState();
    const beforeState = preGame.history[preGame.currentIndex].state;

    // L3 错题重练判题模式
    if (
      reviewStore.drillStatus === 'solving' ||
      reviewStore.drillStatus === 'wrong'
    ) {
      const puzzle = reviewStore.drillQueue[reviewStore.drillIndex];
      if (!puzzle) return;

      let res: { nextState: typeof beforeState; move: Move };
      try {
        res = applyMove(beforeState, from, to);
      } catch {
        return;
      }

      if (
        samePos(from, puzzle.expectedFrom) &&
        samePos(to, puzzle.expectedTo)
      ) {
        const moved = attemptMove(from, to);
        if (!moved) return;
        soundFX.playVictory();
        reviewStore.markDrillSolved(
          `解答正确！正着【${puzzle.expectedNotation}】破解了原局失误。`
        );
      } else {
        const attemptedNotation = toChineseNotation(beforeState.grid, res.move);
        soundFX.playMistake();
        preGame.setSelectedPos(null);
        reviewStore.markDrillWrong(
          `【${attemptedNotation}】还不是最优解，请再观察棋盘保护网与提示重试（或点右侧「提示正着」）。`
        );
      }
      return;
    }

    const shouldBranchFromMain =
      reviewStore.isReviewMode && reviewStore.branchOriginIndex === null;
    const branchSnapshot = shouldBranchFromMain ? [...preGame.history] : null;
    const branchOrigin = preGame.currentIndex;

    const moved = attemptMove(from, to);
    if (!moved) return;

    if (shouldBranchFromMain && branchSnapshot) {
      reviewStore.startBranch(branchOrigin, branchSnapshot, '变招试演');
    } else if (reviewStore.isReviewMode && reviewStore.branchLabel === '推荐变化推演' &&
      reviewStore.mainHistorySnapshot && reviewStore.branchOriginIndex !== null) {
      reviewStore.startBranch(reviewStore.branchOriginIndex, reviewStore.mainHistorySnapshot, '变招试演');
    }

    const latestGame = useGameStore.getState();
    const latestSkillStore = useSkillStore.getState();
    const bountyId = latestSkillStore.activeBountySkillId;
    if (latestGame.isGuidedMode || reviewStore.isReviewMode || !bountyId) return;

    const bountySkill = latestSkillStore.skills[bountyId];
    const latestEntry = latestGame.history[latestGame.currentIndex];
    if (!bountySkill || !latestEntry?.lastMove) return;

    const recentMoves: Move[] = latestGame.history
      .slice(1, latestGame.currentIndex + 1)
      .map((h) => h.lastMove)
      .filter((m): m is Move => m !== null);

    const detection = detectBountyTrigger({
      skill: bountySkill,
      beforeState,
      afterState: latestEntry.state,
      lastMove: latestEntry.lastMove,
      recentMoves,
    });

    if (detection.triggered) {
      latestSkillStore.completeBountyInMatch(bountySkill.id);
      const updatedSkill =
        useSkillStore.getState().skills[bountySkill.id] ?? bountySkill;
      soundFX.playVictory();
      setCelebration({
        skill: updatedSkill,
        reason: detection.reason ?? '实战亲手触发武学精髓，晋升金色大成！',
      });
    }
  }, [attemptMove]);

  const aiSparring = useAISparring({
    active:
      FEATURES.ai &&
      !atStart &&
      activeView === 'board' &&
      entrancePhase === 'done' &&
      !isReviewMode,
    boardState,
    gameStatus,
    isGuidedMode,
    isAutoPlaying,
    isLatestMove: currentIndex === history.length - 1,
    onExecuteMove: handleBoardAttemptMove,
  });

  const handleOpenTutorial = (skillId: string) => {
    setPracticeTarget({ skillId, mode: 'tutorial' });
    setActiveView('skill-practice');
  };

  const handleOpenQuiz = (skillId: string) => {
    setPracticeTarget({ skillId, mode: 'quiz' });
    setActiveView('skill-practice');
  };

  const handleGoToFreePlayWithBounty = () => {
    selectLesson('standard-opening');
    setGuidedMode(false);
    setActiveView('board');
  };

  useEffect(() => {
    activeTheme.preload?.();
  }, []);

  useEffect(() => {
    if (entrancePhase === 'done') return;
    const next: Record<Exclude<EntrancePhase, 'done'>, EntrancePhase> = {
      fall: 'pull',
      pull: 'spawn',
      spawn: 'done',
    };
    const game = useGameStore.getState();
    const ms =
      entrancePhase === 'fall'
        ? ENTRANCE_FALL_MS
        : entrancePhase === 'pull'
          ? ENTRANCE_PULL_MS
          : getSpawnSchedule(game.history[game.currentIndex].state.grid).totalMs;
    const timer = window.setTimeout(() => setEntrancePhase(next[entrancePhase]), ms);
    return () => window.clearTimeout(timer);
  }, [entrancePhase]);

  const stopReviewAnalysis = useCallback(() => {
    if (reviewAbortRef.current) {
      reviewAbortRef.current.abort();
      reviewAbortRef.current = null;
      const review = useReviewStore.getState();
      if (review.report?.status === 'running') {
        review.setReport({ ...review.report, status: 'aborted' });
      }
    }
  }, []);

  const handleStartLesson = (lessonId: string) => {
    stopReviewAnalysis();
    useReviewStore.getState().resetReviewState();
    lastSavedMatchKeyRef.current = null;
    aiSparring.cancelSearch();
    useAIStore.getState().setEnabled(false);
    selectLesson(lessonId);
    setSettingsOpen(false);
    setActiveView('board');
    window.scrollTo(0, 0);
    setAtStart(false);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setEntrancePhase(reduceMotion ? 'done' : 'fall');
  };

  const handleStartAISparring = (config: {
    aiSide: Side;
    difficulty: PresetDifficulty;
  }) => {
    stopReviewAnalysis();
    useReviewStore.getState().resetReviewState();
    lastSavedMatchKeyRef.current = null;
    aiSparring.cancelSearch();
    useAIStore.getState().configureSparring({
      enabled: true,
      aiSide: config.aiSide,
      difficulty: config.difficulty,
    });
    selectLesson('standard-opening');
    setGuidedMode(false);
    setSettingsOpen(false);
    setActiveView('board');
    window.scrollTo(0, 0);
    setAtStart(false);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setEntrancePhase(reduceMotion ? 'done' : 'fall');
  };

  const handleOpenSkillTree = () => {
    stopReviewAnalysis();
    useReviewStore.getState().resetReviewState();
    aiSparring.cancelSearch();
    setSettingsOpen(false);
    setEntrancePhase('done');
    setActiveView('skill-tree');
    window.scrollTo(0, 0);
    setAtStart(false);
  };

  const handleReturnToStart = () => {
    stopReviewAnalysis();
    useReviewStore.getState().resetReviewState();
    aiSparring.cancelSearch();
    setCelebration(null);
    setGameOverModalOpen(false);
    setGameOverDismissed(false);
    setSettingsOpen(false);
    setEntrancePhase('done');
    setActiveView('board');
    setLibraryRecord(null);
    setAtStart(true);
  };

  const openRecordReview = (
    entries: HistoryEntry[],
    summary: LibraryGame[0],
    startAnalysis: boolean,
    opening?: OpeningFilter,
    openingPath?: string,
  ) => {
    stopReviewAnalysis();
    aiSparring.cancelSearch();
    useAIStore.getState().setEnabled(false);
    useReviewStore.getState().resetReviewState();
    selectLesson('standard-opening');
    setGuidedMode(false);
    loadHistorySnapshot(entries, 0);
    useReviewStore.getState().enterReview();
    setLibraryRecord({
      summary,
      playablePlies: entries.length - 1,
      opening,
      openingPath,
    });
    setActiveView('board');
    setAtStart(false);
    setEntrancePhase('done');
    setSettingsOpen(false);
    setGameOverModalOpen(false);
    window.scrollTo(0, 0);
    if (startAnalysis) handleStartAIReview(true);
  };

  const handleOpenLibraryGame = (record: LibraryGame, startAnalysis: boolean, opening?: OpeningFilter, openingPath?: string) => {
    const entries = rebuildLibraryHistory(record);
    if (entries.length <= 1) throw new Error('这盘棋谱的首着无法回放。');
    openRecordReview(entries, record[0], startAnalysis, opening, openingPath);
  };

  const handleEnterReview = useCallback(() => {
    aiSparring.cancelSearch();
    setGameOverDismissed(true);
    setGameOverModalOpen(false);
    setSettingsOpen(false);
    useGameStore.getState().setGuidedMode(false);
    useReviewStore.getState().enterReview();
  }, [aiSparring.cancelSearch]);

  const handleExitReview = useCallback(() => {
    stopReviewAnalysis();
    const review = useReviewStore.getState();
    if (review.mainHistorySnapshot && review.branchOriginIndex !== null) {
      loadHistorySnapshot(review.mainHistorySnapshot, review.branchOriginIndex);
    }
    review.exitReview();
  }, [stopReviewAnalysis, loadHistorySnapshot]);

  const handleExitBranch = useCallback(() => {
    const review = useReviewStore.getState();
    if (review.mainHistorySnapshot && review.branchOriginIndex !== null) {
      loadHistorySnapshot(review.mainHistorySnapshot, review.branchOriginIndex);
    }
    review.clearBranch();
  }, [loadHistorySnapshot]);

  const handleStartAIReview = useCallback((detectOnlyMoves = false) => {
    if (!FEATURES.ai) return;
    stopReviewAnalysis();
    const review = useReviewStore.getState();
    const sourceHistory = review.mainHistorySnapshot ?? useGameStore.getState().history;
    if (sourceHistory.length <= 1) return;

    const controller = new AbortController();
    reviewAbortRef.current = controller;
    const engineId = useAIStore.getState().engineId;

    void runGameReviewAnalysis({
      history: sourceHistory,
      engineId,
      detectOnlyMoves,
      depth: 6,
      movetimeMs: 240,
      signal: controller.signal,
      onProgress: (nextReport) => {
        if (reviewAbortRef.current === controller) {
          useReviewStore.getState().setReport(nextReport);
        }
      },
    }).finally(() => {
      if (reviewAbortRef.current === controller) {
        reviewAbortRef.current = null;
      }
    });
  }, [stopReviewAnalysis]);

  const handlePlayRecommendedPv = useCallback(
    (ply: number) => {
      const review = useReviewStore.getState();
      const item = review.report?.items[ply];
      if (!item || item.pv.length === 0) return;

      const mainHistory = review.mainHistorySnapshot ?? useGameStore.getState().history;
      if (ply - 1 < 0 || ply - 1 >= mainHistory.length) return;

      if (review.branchOriginIndex === null) {
        review.startBranch(ply, [...mainHistory], '推荐变化推演');
      } else {
        review.startBranch(review.branchOriginIndex, mainHistory, '推荐变化推演');
      }

      const prefix = mainHistory.slice(0, ply);
      let cursor = mainHistory[ply - 1].state;
      const pvEntries: HistoryEntry[] = [...prefix];

      for (const mv of item.pv.slice(0, 4)) {
        try {
          const res = applyMove(cursor, mv.from, mv.to);
          const notation = toChineseNotation(cursor.grid, res.move);
          const status = getGameStatus(res.nextState);
          let commentary = `引擎推荐变化：${res.move.piece.side === 'red' ? '红方' : '黑方'}走【${notation}】`;
          if (status.status === 'checkmate') commentary += '（绝杀）';
          else if (status.inCheck) commentary += '（将军）';
          else if (res.move.captured) commentary += `（吃${getPieceLabel(res.move.captured)}）`;
          pvEntries.push({
            state: res.nextState,
            lastMove: res.move,
            notation,
            commentary,
          });
          cursor = res.nextState;
        } catch {
          break;
        }
      }

      const firstStepIdx = Math.min(pvEntries.length - 1, ply);
      loadHistorySnapshot(pvEntries, firstStepIdx);
    },
    [loadHistorySnapshot]
  );

  const loadDrillPuzzle = useCallback(
    (puzzle: ReviewPuzzleItem) => {
      const state = parseFen(puzzle.fen);
      loadHistorySnapshot(
        [
          {
            state,
            lastMove: null,
            notation: null,
            commentary: `错题重练：原局第 ${puzzle.ply} 步误走【${puzzle.playedNotation}】`,
          },
        ],
        0
      );
    },
    [loadHistorySnapshot]
  );

  const reviewPuzzles = useMemo(
    () => extractReviewPuzzles(reviewReport, 3),
    [reviewReport]
  );

  const handleStartDrill = useCallback(() => {
    if (reviewPuzzles.length === 0) return;
    const review = useReviewStore.getState();
    const game = useGameStore.getState();
    const mainHistory = review.mainHistorySnapshot ?? [...game.history];
    const originIdx =
      review.branchOriginIndex !== null
        ? review.branchOriginIndex
        : game.currentIndex;

    review.startDrill(reviewPuzzles, originIdx, mainHistory);
    loadDrillPuzzle(reviewPuzzles[0]);
  }, [reviewPuzzles, loadDrillPuzzle]);

  const handleNextDrill = useCallback(() => {
    const review = useReviewStore.getState();
    const nextIndex = review.drillIndex + 1;
    review.advanceDrill();
    if (nextIndex < review.drillQueue.length) {
      loadDrillPuzzle(review.drillQueue[nextIndex]);
    }
  }, [loadDrillPuzzle]);

  const handleExitDrill = useCallback(() => {
    const review = useReviewStore.getState();
    if (review.mainHistorySnapshot && review.branchOriginIndex !== null) {
      loadHistorySnapshot(review.mainHistorySnapshot, review.branchOriginIndex);
    }
    review.exitDrill();
  }, [loadHistorySnapshot]);

  const handleOpenSavedMatch = useCallback(
    (record: SavedMatchRecord) => {
      stopReviewAnalysis();
      aiSparring.cancelSearch();
      useAIStore.getState().setEnabled(false);
      useReviewStore.getState().resetReviewState();
      const entries = rebuildHistoryFromSavedMatch(record);
      loadHistorySnapshot(entries, entries.length - 1);
      useReviewStore.getState().enterReview();
      setActiveView('board');
      setAtStart(false);
      setEntrancePhase('done');
      setGameOverModalOpen(false);
      setGameOverDismissed(true);
    },
    [stopReviewAnalysis, aiSparring.cancelSearch, loadHistorySnapshot]
  );

  const handleDeleteSavedMatch = useCallback((id: string) => {
    setSavedMatches(deleteSavedMatch(id));
  }, []);

  useEffect(() => {
    if (!isGameOver || atStart || activeView !== 'board' || isReviewMode) {
      setGameOverModalOpen(false);
      if (!isGameOver) setGameOverDismissed(false);
      return;
    }
    aiSparring.cancelSearch();
    if (entrancePhase !== 'done' || gameOverDismissed || celebration) return;

    const timer = window.setTimeout(() => {
      setGameOverModalOpen(true);
    }, 460);
    return () => window.clearTimeout(timer);
  }, [
    isGameOver,
    atStart,
    activeView,
    isReviewMode,
    entrancePhase,
    gameOverDismissed,
    celebration,
    aiSparring.cancelSearch,
  ]);

  // 自动保存完赛对局到本地历史存档（仅主对弈线完赛且至少走过 1 步）
  useEffect(() => {
    if (
      !isGameOver ||
      atStart ||
      activeView !== 'board' ||
      isReviewMode ||
      branchOriginIndex !== null ||
      history.length <= 1
    ) {
      return;
    }
    const moves = history
      .slice(1)
      .filter((h): h is HistoryEntry & { lastMove: Move } => h.lastMove !== null)
      .map((h) => ({
        from: h.lastMove.from,
        to: h.lastMove.to,
        notation: h.notation ?? '',
      }));
    if (moves.length === 0) return;

    const initialFen = toFen(history[0].state);
    const saveKey = `${initialFen}|${moves.map((m) => m.notation).join(',')}`;
    if (lastSavedMatchKeyRef.current === saveKey) return;
    lastSavedMatchKeyRef.current = saveKey;

    const aiState = useAIStore.getState();
    const record: SavedMatchRecord = {
      id: `match-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      savedAt: Date.now(),
      title: aiState.enabled
        ? `人机陪练（${DIFFICULTY_PRESETS[aiState.difficulty].label}）`
        : lesson.title,
      initialFen,
      mode: aiState.enabled
        ? 'ai-sparring'
        : lesson.id === 'standard-opening'
          ? 'standard'
          : 'preset',
      ...(aiState.enabled
        ? { aiDifficulty: aiState.difficulty, aiSide: aiState.aiSide }
        : {}),
      winner: gameStatus.winner,
      finishReason: gameStatus.status as 'checkmate' | 'stalemate',
      moves,
    };
    setSavedMatches(saveMatchRecord(record));
  }, [
    isGameOver,
    atStart,
    activeView,
    isReviewMode,
    branchOriginIndex,
    history,
    lesson,
    gameStatus.winner,
    gameStatus.status,
  ]);

  // 复盘自动播放定时器（1.2s / 步，到末步自动暂停）
  useEffect(() => {
    if (!isReviewMode || !isAutoPlayingReview) return;
    if (currentIndex >= history.length - 1) {
      useReviewStore.getState().setAutoPlayingReview(false);
      return;
    }
    const timer = window.setTimeout(() => {
      jumpToHistory(currentIndex + 1);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    isReviewMode,
    isAutoPlayingReview,
    currentIndex,
    history.length,
    jumpToHistory,
  ]);

  useEffect(() => {
    return () => stopReviewAnalysis();
  }, [stopReviewAnalysis]);

  const handleStepBack = () => {
    aiSparring.cancelSearch();
    if (
      aiSparring.enabled &&
      !isGuidedMode &&
      boardState.turn !== aiSparring.aiSide &&
      currentIndex >= 2
    ) {
      stepBack();
      stepBack();
      return;
    }
    stepBack();
  };

  const handleStepForward = () => {
    aiSparring.cancelSearch();
    stepForward();
  };

  const handleResetLesson = () => {
    stopReviewAnalysis();
    useReviewStore.getState().resetReviewState();
    lastSavedMatchKeyRef.current = null;
    aiSparring.cancelSearch();
    useAIStore.getState().clearError();
    setGameOverModalOpen(false);
    setGameOverDismissed(false);
    resetCurrentLesson();
  };

  const handleJumpToHistory = (index: number) => {
    aiSparring.cancelSearch();
    jumpToHistory(index);
  };

  const handleSetGuidedModeFromDrawer = (guided: boolean) => {
    aiSparring.cancelSearch();
    if (guided) {
      useAIStore.getState().setEnabled(false);
    }
    setGuidedMode(guided);
  };

  const reviewEngineId = useAIStore(state => state.engineId);
  const branchAI = FEATURES.ai && isReviewMode && branchLabel === '变招试演' && drillStatus === 'idle';
  const branchAnalysis = useBranchAnalysis(history, currentIndex, branchAI ? branchOriginIndex : null, reviewEngineId);
  const branchSuggestion = branchAnalysis.current?.bestMove;
  const branchOnlyMove = branchAnalysis.current?.onlyMove;
  const reviewArrows = useMemo<ReviewArrow[] | undefined>(() => {
    if (branchSuggestion) {
      return [{ ...branchSuggestion, kind: branchOnlyMove ? 'only-move' : 'engine-best' }];
    }
    if (
      !isReviewMode ||
      branchOriginIndex !== null ||
      drillStatus !== 'idle'
    ) {
      return undefined;
    }
    const nextItem = reviewReport?.items[currentIndex + 1] ??
      (currentIndex === reviewReport?.totalPlies ? reviewReport.finalSuggestion : undefined);
    if (nextItem) {
      return [{ ...nextItem.bestMove, kind: nextItem.onlyMove ? 'only-move' : 'engine-best' }];
    }
    const item = reviewReport?.items[currentIndex];
    if (
      !item ||
      (item.classification !== 'inaccuracy' &&
        item.classification !== 'mistake' &&
        item.classification !== 'blunder')
    ) {
      return undefined;
    }
    if (
      samePos(item.playedMove.from, item.bestMove.from) &&
      samePos(item.playedMove.to, item.bestMove.to)
    ) {
      return undefined;
    }
    return [
      { from: item.playedMove.from, to: item.playedMove.to, kind: 'played-mistake' },
      { from: item.bestMove.from, to: item.bestMove.to, kind: item.onlyMove ? 'only-move' : 'engine-best' },
    ];
  }, [isReviewMode, branchOriginIndex, drillStatus, currentIndex, reviewReport, branchSuggestion, branchOnlyMove]);

  const reviewHighlights = useMemo<Position[] | undefined>(() => {
    if (!isReviewMode || branchOriginIndex !== null || drillStatus !== 'idle') {
      return undefined;
    }
    if (currentIndex <= 0) return undefined;
    const positions = reviewReport?.items[currentIndex]?.diagnosis?.highlightedPositions;
    return positions && positions.length > 0 ? positions : undefined;
  }, [isReviewMode, branchOriginIndex, drillStatus, currentIndex, reviewReport]);

  const drillGuidedArrow = useMemo(() => {
    if (
      (drillStatus !== 'solving' && drillStatus !== 'wrong') ||
      !drillShowHint
    ) {
      return undefined;
    }
    const puzzle = drillQueue[drillIndex];
    return puzzle
      ? { from: puzzle.expectedFrom, to: puzzle.expectedTo }
      : undefined;
  }, [drillStatus, drillShowHint, drillQueue, drillIndex]);

  const practiceSkill = practiceTarget
    ? skills[practiceTarget.skillId] ?? null
    : null;

  const showGame = !atStart;
  const closeLibrary = () => {
    setImportOpen(false);
    setLibraryTab('browse');
    setLibraryOpen(false);
  };
  const backLayers: Array<() => void> = [];
  if (startStep !== 'menu') backLayers.push(() => setStartStep('menu'));
  if (startStep === 'ai-setup' || startStep === 'presets') {
    backLayers.push(() => setStartStep('mode'));
  }
  if (libraryOpen) {
    backLayers.push(closeLibrary);
    if (libraryTab === 'compare') backLayers.push(() => setLibraryTab('browse'));
  }
  if (importOpen) backLayers.push(() => setImportOpen(false));
  if (showGame) {
    backLayers.push(handleReturnToStart);
    if (activeView === 'skill-practice') backLayers.push(() => setActiveView('skill-tree'));
    if (isReviewMode && !libraryRecord) backLayers.push(handleExitReview);
    if (drillStatus !== 'idle') backLayers.push(handleExitDrill);
    else if (branchOriginIndex !== null) backLayers.push(handleExitBranch);
    if (gameOverModalOpen) backLayers.push(() => {
      setGameOverModalOpen(false);
      setGameOverDismissed(true);
    });
    if (celebration) backLayers.push(() => setCelebration(null));
  }
  if (settingsOpen) backLayers.push(() => setSettingsOpen(false));
  useBackNavigation(backLayers);
  const lockViewport =
    entering ||
    (showGame && activeView === 'board' && !isReviewMode && !libraryRecord) ||
    (showGame && activeView === 'skill-tree');
  const chromeClass = entering
    ? 'opacity-0 pointer-events-none'
    : 'opacity-100 transition-opacity duration-400';

  return (
    <div
      className={`text-stone-100 flex flex-col ${
        lockViewport ? 'h-dvh overflow-hidden' : 'min-h-dvh'
      }`}
      style={{ backgroundColor: activeTheme.palette.pageBg }}
    >
      {!showGame && !libraryOpen && !importOpen && (
        <StartScreen
          step={startStep}
          setStep={setStartStep}
          unlockedSkillCount={unlockedSkillCount}
          totalSkillCount={totalSkillCount}
          onStartLesson={handleStartLesson}
          onStartAISparring={handleStartAISparring}
          onOpenSkillTree={handleOpenSkillTree}
          onOpenLibrary={() => {
            setLibraryOpen(true);
            window.scrollTo(0, 0);
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}
      {importOpen && (
        <div hidden={showGame}>
          <RecordImport onBack={() => setImportOpen(false)} onOpen={(entries, { tags }, index) => {
            openRecordReview(entries, [
              tags.Format || entries.length > 1 ? `导入棋谱 ${index + 1}` : '导入局面',
              '', tags.Red ?? null, tags.Black ?? null, tags.Event ?? null,
              tags.Date ?? null, tags.Result ?? '*', entries.length - 1, tags.ECCO ?? null,
            ], false);
          }} />
        </div>
      )}

      {FEATURES.library && libraryOpen && (
        <GameLibrary
          hidden={showGame || importOpen}
          activeTab={libraryTab}
          setActiveTab={setLibraryTab}
          onBack={closeLibrary}
          onImportRecord={() => {
            setImportOpen(true);
            window.scrollTo(0, 0);
          }}
          onOpenGame={handleOpenLibraryGame}
        />
      )}

      {showGame && entering && (
        <button
          type="button"
          onClick={() => setEntrancePhase('done')}
          className="fixed right-4 top-4 z-50 rounded-full border border-emerald-200/25 bg-black/55 px-3 py-1.5 text-xs text-emerald-50/90 hover:text-white cursor-pointer"
        >
          跳过
        </button>
      )}

      {showGame && (
        <>
          {/* ================= 极简顶部导航栏 ================= */}
          <header
            className={`shrink-0 border-b border-stone-800/80 bg-stone-950/90 sticky top-0 pt-[env(safe-area-inset-top)] ${
              entering ? 'z-0' : 'z-30 backdrop-blur-md'
            } ${chromeClass}`}
          >
            <div className="max-w-[1260px] mx-auto px-3 sm:px-4 h-12 sm:h-14 flex items-center justify-between gap-2 sm:gap-3">
              <div className="flex items-center gap-3 shrink-0">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500/25 via-red-600/20 to-stone-900 border border-amber-500/35 flex items-center justify-center">
                    <Eye className="w-4 h-4 text-amber-400" />
                  </div>
                  <h1 className="text-base font-bold tracking-wide text-stone-100 hidden sm:block">
                    棋理透视
                  </h1>
                </div>

                {activeView !== 'board' && (
                  <div className="px-3 py-1 rounded-xl bg-stone-900/95 border border-stone-800 text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-emerald-400" />
                    <span>武学星盘</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-stone-800 text-amber-300/90">
                      {unlockedSkillCount}/{totalSkillCount}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeView === 'board' && isReviewMode && (
                  <span className="px-2.5 py-1 rounded-full border border-emerald-400/45 bg-emerald-500/15 text-[11px] font-semibold text-emerald-200 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" />
                    <span>
                      {drillStatus !== 'idle'
                        ? '错题重练'
                        : branchOriginIndex !== null
                          ? '变招试演'
                          : '复盘模式'}
                    </span>
                  </span>
                )}

                {activeView === 'board' && !isReviewMode && isGameOver && gameStatus.winner && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setGameOverDismissed(false);
                        setGameOverModalOpen(true);
                      }}
                      className="px-2.5 py-1 rounded-full border border-amber-400/50 bg-amber-500/20 text-[11px] font-bold text-amber-200 flex items-center gap-1.5 cursor-pointer hover:bg-amber-500/30 transition-colors"
                    >
                      <Crown className="w-3.5 h-3.5 text-amber-300" />
                      <span>
                        {gameStatus.status === 'checkmate' ? '绝杀' : '困毙'} ·{' '}
                        {gameStatus.winner === 'red' ? '红胜' : '黑胜'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetLesson}
                      className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-[11px] font-bold text-stone-950 flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>再来一局</span>
                    </button>
                  </>
                )}

                {activeView === 'board' && !isReviewMode && !isGameOver && gameStatus.status === 'check' && (
                  <span className="px-2.5 py-1 rounded-full border border-rose-500/45 bg-rose-500/15 text-[11px] font-bold text-rose-200 animate-pulse">
                    将军
                  </span>
                )}

                {FEATURES.ai && activeView === 'board' && !isReviewMode && !isGameOver && aiSparring.enabled && (
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className={`px-2.5 py-1 rounded-full border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${aiSparring.errorMessage
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                      : aiSparring.isThinking
                        ? 'bg-amber-500/15 border-amber-400/45 text-amber-200 animate-pulse'
                        : 'bg-stone-900/90 border-stone-800 text-emerald-200/90 hover:border-stone-700'
                      }`}
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>
                      {aiSparring.errorMessage
                        ? 'AI 异常'
                        : aiSparring.isThinking
                          ? 'AI 思考中…'
                          : `AI · ${DIFFICULTY_PRESETS[aiSparring.difficulty].label}`}
                    </span>
                  </button>
                )}

                {activeView === 'board' && (
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="relative px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs font-medium text-stone-200 hover:text-amber-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Settings className="w-3.5 h-3.5 text-amber-400" />
                    <span>设置</span>
                    {(mistakeFeedback || activeBountySkill) && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${mistakeFeedback ? 'bg-rose-400 animate-pulse' : 'bg-amber-400'
                          }`}
                      />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleReturnToStart}
                  className="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs font-medium text-stone-200 hover:text-emerald-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{importOpen ? '返回导入' : libraryRecord ? '返回棋谱查询' : '返回'}</span>
                </button>
              </div>
            </div>
          </header>

          {/* ================= 视图分发：武学星盘 / 技能教学盲测 / 纯净对弈棋盘 ================= */}
          {activeView === 'skill-tree' ? (
            <SkillTreeView
              onStartTutorial={handleOpenTutorial}
              onStartQuiz={handleOpenQuiz}
              onGoToFreePlayWithBounty={handleGoToFreePlayWithBounty}
            />
          ) : activeView === 'skill-practice' && practiceTarget && practiceSkill ? (
            <SkillPracticeView
              skill={practiceSkill}
              mode={practiceTarget.mode}
              onExitToTree={() => setActiveView('skill-tree')}
              onSwitchToQuiz={() =>
                setPracticeTarget({ skillId: practiceSkill.id, mode: 'quiz' })
              }
              onMountBountyAndPlay={handleGoToFreePlayWithBounty}
            />
          ) : (
            <main className={libraryRecord
              ? 'flex-1 w-full max-w-[1080px] mx-auto px-3 sm:px-4 py-2 sm:py-3 flex flex-col items-center gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:items-start lg:content-start lg:gap-5'
              : 'min-h-0 flex-1 w-full mx-auto px-2.5 sm:px-4 py-2 sm:py-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex flex-col items-center justify-center gap-2 sm:gap-3'
            }>
              <div
                className={`w-full ${libraryRecord
                  ? 'max-w-[min(560px,calc((100dvh-92px)*0.9))] lg:justify-self-end'
                  : isReviewMode
                  ? 'max-w-[min(560px,calc((100dvh-248px)*0.9))]'
                  : 'max-w-[min(630px,calc((100dvh-76px)*0.9))] sm:max-w-[min(630px,calc((100dvh-92px)*0.9))]'
                  }`}
              >
                <Board
                  state={boardState}
                  analysis={analysis}
                  layers={layers}
                  selectedPos={selectedPos}
                  hoveredPos={hoveredPos}
                  lastMove={currentEntry.lastMove}
                  mistakeFeedback={mistakeFeedback}
                  guidedArrow={drillGuidedArrow}
                  reviewArrows={reviewArrows}
                  reviewHighlights={reviewHighlights}
                  isAutoPlaying={
                    isAutoPlaying ||
                    aiSparring.isThinking ||
                    (isGameOver && !isReviewMode) ||
                    drillStatus === 'solved' ||
                    drillStatus === 'all-done'
                  }
                  onSelectPos={setSelectedPos}
                  onHoverPos={setHoveredPos}
                  onAttemptMove={handleBoardAttemptMove}
                  entrancePhase={entrancePhase}
                />
              </div>

              {isReviewMode && !entering && (
                <aside className="w-full min-w-0 max-w-[630px] space-y-3">
                  {libraryRecord && (() => {
                    const outcome = getOutcomeMeta(libraryRecord.summary[6]);
                    const openingRates = libraryRecord.opening
                      ? getOpeningRates(libraryRecord.opening)
                      : null;
                    return (
                      <div className="space-y-2 rounded-xl border border-emerald-500/25 bg-stone-950/85 px-4 py-3 text-sm text-stone-200">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-mono text-emerald-300">{libraryRecord.summary[0]}</span>
                            <span className="ml-2.5 font-medium text-stone-100">
                              {libraryRecord.summary[2] || '红方'} 对 {libraryRecord.summary[3] || '黑方'}
                            </span>
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${outcome.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${outcome.dotClass}`} />
                            {outcome.label} {outcome.shortScore}
                          </span>
                        </div>
                        {(libraryRecord.openingPath || libraryRecord.summary[8]) && (
                          <div className="text-xs text-stone-300">
                            {[libraryRecord.openingPath, libraryRecord.summary[8]].filter(Boolean).join(' · ')}
                          </div>
                        )}
                        {openingRates && openingRates.known > 0 && (
                          <OpeningRateBar rates={openingRates} variant="compact" />
                        )}
                        {libraryRecord.playablePlies < libraryRecord.summary[7] && (
                          <p className="text-xs text-amber-300">
                            第 {libraryRecord.playablePlies + 1} 着无法回放，当前可分析前 {libraryRecord.playablePlies} 着。
                          </p>
                        )}
                      </div>
                    );
                  })()}
                  <ReviewBar
                    controlGrid={analysis.controlGrid}
                    sidebar={libraryRecord !== null}
                    history={history}
                    currentIndex={currentIndex}
                    isAutoPlaying={isAutoPlayingReview}
                    branchOriginIndex={branchOriginIndex}
                    branchLabel={branchLabel}
                    branchAI={branchAI}
                    branchError={branchAnalysis.error}
                    branchScores={branchAI ? history.map(entry => branchAnalysis.results.get(entry)?.redCp) : undefined}
                    report={reviewReport}
                    puzzles={reviewPuzzles}
                    drillQueue={drillQueue}
                    drillIndex={drillIndex}
                    drillStatus={drillStatus}
                    drillFeedback={drillFeedback}
                    drillShowHint={drillShowHint}
                    drillSolvedCount={drillSolvedCount}
                    onJumpTo={(idx) => {
                      useReviewStore.getState().setAutoPlayingReview(false);
                      jumpToHistory(idx);
                    }}
                    onStepBack={() => {
                      useReviewStore.getState().setAutoPlayingReview(false);
                      jumpToHistory(Math.max(0, currentIndex - 1));
                    }}
                    onStepForward={() => {
                      useReviewStore.getState().setAutoPlayingReview(false);
                      jumpToHistory(Math.min(history.length - 1, currentIndex + 1));
                    }}
                    onToggleAutoPlay={() => {
                      const next = !useReviewStore.getState().isAutoPlayingReview;
                      if (next && currentIndex >= history.length - 1) {
                        jumpToHistory(0);
                      }
                      useReviewStore.getState().setAutoPlayingReview(next);
                    }}
                    onStartAIReview={() => handleStartAIReview(Boolean(libraryRecord))}
                    onStopAIReview={stopReviewAnalysis}
                    onExitBranch={handleExitBranch}
                    onPlayRecommendedPv={handlePlayRecommendedPv}
                    onStartDrill={handleStartDrill}
                    onRevealDrillHint={() => useReviewStore.getState().revealDrillHint()}
                    onNextDrill={handleNextDrill}
                    onExitDrill={handleExitDrill}
                    onExitReview={libraryRecord ? handleReturnToStart : handleExitReview}
                  />
                </aside>
              )}
            </main>
          )}
        </>
      )}

      {/* ================= 统一侧滑设置与对局控制台 ================= */}
      <SettingsDrawer
        open={settingsOpen}
        inGame={showGame && activeView === 'board' && !libraryRecord}
        onClose={() => setSettingsOpen(false)}
        lesson={lesson}
        isGuidedMode={isGuidedMode}
        layers={layers}
        soundEnabled={soundEnabled}
        showAdvancedStats={showAdvancedStats}
        onToggleLayer={toggleLayer}
        onSetAllLayers={setAllLayers}
        onToggleSound={toggleSound}
        onSetGuidedMode={handleSetGuidedModeFromDrawer}
        onToggleAdvancedStats={() => setShowAdvancedStats((v) => !v)}
        onSelectLesson={(id) => {
          stopReviewAnalysis();
          useReviewStore.getState().resetReviewState();
          lastSavedMatchKeyRef.current = null;
          aiSparring.cancelSearch();
          selectLesson(id);
          if (useGameStore.getState().isGuidedMode) {
            useAIStore.getState().setEnabled(false);
          }
          if (!atStart) setActiveView('board');
        }}
        boardTurn={boardState.turn}
        gameStatus={gameStatus}
        isAutoPlaying={isAutoPlaying}
        history={history}
        currentIndex={currentIndex}
        lessonStepIndex={lessonStepIndex}
        lessonCompleted={lessonCompleted}
        mistakeFeedback={mistakeFeedback}
        analysis={analysis}
        activeBountySkill={activeBountySkill}
        activeBountyDisplayName={
          activeBountySkill ? getSkillDisplayName(activeBountySkill) : ''
        }
        onStepBack={handleStepBack}
        onStepForward={handleStepForward}
        onResetLesson={handleResetLesson}
        onPlayNextDemoStep={playNextDemoStep}
        onJumpToHistory={handleJumpToHistory}
        onClearMistakeFeedback={clearMistakeFeedback}
        onCancelBounty={() => setActiveBounty(null)}
        onRetryAI={aiSparring.triggerRetry}
        onCancelAI={aiSparring.cancelSearch}
        isReviewMode={isReviewMode}
        savedMatches={savedMatches}
        onEnterReview={handleEnterReview}
        onExitReview={handleExitReview}
        onOpenSavedMatch={handleOpenSavedMatch}
        onDeleteSavedMatch={handleDeleteSavedMatch}
      />

      {/* ================= 实战悟道金色水墨庆祝弹窗 ================= */}
      {showGame && (
        <BountyCelebrationModal
          skill={celebration?.skill ?? null}
          triggerReason={celebration?.reason ?? ''}
          onConfirmName={(skillId, customName) =>
            setCustomSkillName(skillId, customName)
          }
          onClose={() => setCelebration(null)}
        />
      )}

      {/* ================= 对局结束结算弹窗 ================= */}
      {showGame && activeView === 'board' && !isReviewMode && isGameOver && gameStatus.winner && (
        <GameOverModal
          open={gameOverModalOpen}
          status={gameStatus.status as 'checkmate' | 'stalemate'}
          winner={gameStatus.winner}
          aiEnabled={aiSparring.enabled}
          aiSide={aiSparring.aiSide}
          aiDifficultyLabel={DIFFICULTY_PRESETS[aiSparring.difficulty].label}
          lessonTitle={lesson.title}
          moveCount={currentIndex}
          winningNotation={currentEntry.notation}
          onPlayAgain={handleResetLesson}
          onReviewBoard={handleEnterReview}
          onReturnHome={() => {
            setStartStep('menu');
            handleReturnToStart();
          }}
        />
      )}
    </div>
  );
}
