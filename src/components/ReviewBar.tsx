import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Target,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo } from 'react';
import {
  scoreToWinRatePct,
  type MoveClassification,
  type MoveReviewItem,
  type ReviewPuzzleItem,
  type ReviewReport,
} from '../review';
import type { HistoryEntry } from '../store/gameStore';
import type { DrillStatus } from '../store/useReviewStore';
import type { BoardAnalysis } from '../engine/analyzer';
import { FEATURES } from '../config/features';

interface ReviewBarProps {
  branchAI?: boolean;
  branchError?: string;
  branchScores?: (number | undefined)[];
  controlGrid: BoardAnalysis['controlGrid'];
  sidebar?: boolean;
  history: HistoryEntry[];
  currentIndex: number;
  isAutoPlaying: boolean;
  branchOriginIndex: number | null;
  branchLabel: string | null;
  report: ReviewReport | null;
  puzzles: ReviewPuzzleItem[];
  drillQueue: ReviewPuzzleItem[];
  drillIndex: number;
  drillStatus: DrillStatus;
  drillFeedback: string | null;
  drillShowHint: boolean;
  drillSolvedCount: number;
  onJumpTo: (index: number) => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onToggleAutoPlay: () => void;
  onStartAIReview: () => void;
  onStopAIReview: () => void;
  onExitBranch: () => void;
  onPlayRecommendedPv: (ply: number) => void;
  onStartDrill: () => void;
  onRevealDrillHint: () => void;
  onNextDrill: () => void;
  onExitDrill: () => void;
  onExitReview: () => void;
}

function ControlCoverage({ grid }: { grid: BoardAnalysis['controlGrid'] }) {
  let red = 0;
  let black = 0;
  for (const row of grid) {
    for (const cell of row) {
      if (cell.redControl > 0) red++;
      if (cell.blackControl > 0) black++;
    }
  }
  const total = red + black;
  const redPct = total ? Math.round(1000 * red / total) / 10 : 0;
  const blackPct = total ? 100 - redPct : 0;
  return (
    <section aria-label="当前局面控制覆盖占比" className="space-y-1.5 rounded-xl border border-stone-800 bg-stone-900/70 px-3 py-2 text-xs">
      <h3 className="font-semibold text-stone-200">控制覆盖占比</h3>
      <div className="flex flex-wrap justify-between gap-x-2 gap-y-1 font-mono tabular-nums">
        <span className="text-rose-300">红 {redPct.toFixed(1)}% · {red} 格</span>
        <span className="text-sky-300">黑 {blackPct.toFixed(1)}% · {black} 格</span>
      </div>
      <div aria-hidden="true" className="flex h-1.5 overflow-hidden rounded-full bg-stone-700">
        <div className="bg-rose-400" style={{ width: redPct + '%' }} />
        <div className="bg-sky-400" style={{ width: blackPct + '%' }} />
      </div>
      <p className="text-[11px] text-stone-400">按双方覆盖格数之和计算，争夺格双方各计一格。</p>
    </section>
  );
}

const GRADE_META: Record<
  MoveClassification,
  { label: string; shortTag: string; badgeClass: string }
> = {
  best: {
    label: '最佳',
    shortTag: '★',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/45',
  },
  good: {
    label: '稳健',
    shortTag: '✓',
    badgeClass: 'bg-teal-500/15 text-teal-200 border-teal-400/35',
  },
  inaccuracy: {
    label: '缓手',
    shortTag: '?!',
    badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/45',
  },
  mistake: {
    label: '失误',
    shortTag: '?',
    badgeClass: 'bg-orange-500/25 text-orange-200 border-orange-400/50',
  },
  blunder: {
    label: '败着',
    shortTag: '??',
    badgeClass: 'bg-rose-500/25 text-rose-200 border-rose-400/55',
  },
};

function formatRedEvalBadge(redCp: number): string {
  if (Math.abs(redCp) >= 8500) {
    return redCp > 0 ? '红将杀' : '黑将杀';
  }
  if (redCp === 0) return '0.00';
  return `${redCp > 0 ? '+' : ''}${(redCp / 100).toFixed(2)}`;
}

export const ReviewBar: React.FC<ReviewBarProps> = ({
  branchAI,
  branchError,
  branchScores,
  sidebar = false,
  controlGrid,
  history,
  currentIndex,
  isAutoPlaying,
  branchOriginIndex,
  branchLabel,
  report,
  puzzles,
  drillQueue,
  drillIndex,
  drillStatus,
  drillFeedback,
  drillShowHint,
  drillSolvedCount,
  onJumpTo,
  onStepBack,
  onStepForward,
  onToggleAutoPlay,
  onStartAIReview,
  onStopAIReview,
  onExitBranch,
  onPlayRecommendedPv,
  onStartDrill,
  onRevealDrillHint,
  onNextDrill,
  onExitDrill,
  onExitReview,
}) => {
  const totalPlies = Math.max(0, history.length - 1);
  const inBranch = branchOriginIndex !== null;
  const inDrill = drillStatus !== 'idle';
  const currentEntry = history[currentIndex];
  const currentItem: MoveReviewItem | null =
    !inBranch && !inDrill && currentIndex > 0
      ? report?.items[currentIndex] ?? null
      : null;
  const isAnalyzing = report?.status === 'running';
  const currentRedCp = branchScores?.[currentIndex] ?? currentItem?.scoreAfterRedCp ??
    (currentIndex === 0 && !inBranch && !inDrill && report &&
      (report.completedPlies > 0 || (report.status === 'completed' && report.totalPlies > 0))
      ? report.initialEvalRedCp : undefined);
  const onlyMoves = sidebar && report?.status === 'completed' && !inBranch && !inDrill
    ? Object.values(report.items).filter(item => item.onlyMove).sort((a, b) => a.ply - b.ply)
    : null;

  // 键盘快捷键：←/→ 切步，Home/End 首末步，空格 播放/暂停（错题重练期间禁用）
  useEffect(() => {
    if (inDrill) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onStepBack();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onStepForward();
      } else if (e.key === 'Home') {
        e.preventDefault();
        onJumpTo(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        onJumpTo(totalPlies);
      } else if (e.key === ' ') {
        e.preventDefault();
        onToggleAutoPlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inDrill, onStepBack, onStepForward, onJumpTo, onToggleAutoPlay, totalPlies]);

  const evalPoints = useMemo(() => {
    if (!report || report.totalPlies <= 0 || inBranch || inDrill) return [];
    const pts: Array<{
      ply: number;
      redCp: number;
      pct: number;
      classification?: MoveClassification;
    }> = [
      {
        ply: 0,
        redCp: report.initialEvalRedCp,
        pct: scoreToWinRatePct(report.initialEvalRedCp),
      },
    ];
    for (let ply = 1; ply <= report.totalPlies; ply++) {
      const item = report.items[ply];
      if (!item) break;
      pts.push({
        ply,
        redCp: item.scoreAfterRedCp,
        pct: scoreToWinRatePct(item.scoreAfterRedCp),
        classification: item.classification,
      });
    }
    return pts;
  }, [report, inBranch, inDrill]);

  const issueCounts = useMemo(() => {
    if (!report) return { mistake: 0, blunder: 0 };
    let mistake = 0;
    let blunder = 0;
    for (const item of Object.values(report.items)) {
      if (item.classification === 'mistake') mistake += 1;
      if (item.classification === 'blunder') blunder += 1;
    }
    return { mistake, blunder };
  }, [report]);

  if (inDrill) {
    const activePuzzle = drillQueue[drillIndex];
    const sideLabel = activePuzzle?.side === 'red' ? '红方' : '黑方';
    const isLast = drillIndex + 1 >= drillQueue.length;

    return (
      <section
        aria-label="本局错题重练控制台"
        className="w-full rounded-2xl border border-amber-400/40 bg-stone-950/92 px-3.5 py-3 shadow-xl backdrop-blur-md space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Target className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-xs font-bold text-amber-200 truncate">
              本局错题重练 · 第 {Math.min(drillIndex + 1, drillQueue.length)} /{' '}
              {drillQueue.length} 题
            </span>
            {activePuzzle && drillStatus !== 'all-done' && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-stone-900 border border-stone-700 text-stone-300 shrink-0">
                原局第 {activePuzzle.ply} 步误走【{activePuzzle.playedNotation}】
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onExitDrill}
            className="px-2.5 py-1 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-600 text-[11px] font-medium text-stone-300 hover:text-stone-100 flex items-center gap-1 cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            返回复盘
          </button>
        </div>

        {drillStatus === 'all-done' ? (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/12 p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-emerald-100">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                已完成全部 {drillQueue.length} 道错题重练（亲手解出 {drillSolvedCount} 题）！
              </span>
            </div>
            <button
              type="button"
              onClick={onExitDrill}
              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-bold cursor-pointer shrink-0"
            >
              返回复盘主线
            </button>
          </div>
        ) : (
          activePuzzle && (
            <>
              <div className="rounded-xl border border-stone-800/85 bg-stone-900/75 px-3 py-2 space-y-1 text-xs">
                <div className="font-semibold text-stone-100">
                  请直接在棋盘上为{sideLabel}走出更佳正着：
                </div>
                <div className="text-[11px] text-amber-200/85 leading-relaxed">
                  提示：{activePuzzle.diagnosis.summary}
                </div>
              </div>

              {drillFeedback && (
                <div
                  className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                    drillStatus === 'solved'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-100'
                      : 'border-rose-500/40 bg-rose-500/12 text-rose-200'
                  }`}
                >
                  {drillFeedback}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                {drillStatus === 'solved' ? (
                  <button
                    type="button"
                    onClick={onNextDrill}
                    className="px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-bold cursor-pointer transition-colors"
                  >
                    {isLast ? '完成重练 · 返回复盘' : '下一题'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={onRevealDrillHint}
                      disabled={drillShowHint}
                      className="px-3 py-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-45 text-emerald-200 text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      {drillShowHint ? '已标出正着箭头' : '提示正着'}
                    </button>
                    <button
                      type="button"
                      onClick={onNextDrill}
                      className="px-3 py-1.5 rounded-xl border border-stone-700 bg-stone-900 hover:border-stone-500 text-stone-300 text-xs font-medium cursor-pointer transition-colors"
                    >
                      {isLast ? '结束重练' : '跳过此题'}
                    </button>
                  </>
                )}
              </div>
            </>
          )
        )}
      </section>
    );
  }

  const gradeInfo = currentItem ? GRADE_META[currentItem.classification] : null;
  const showRecommendation =
    currentItem !== null &&
    (currentItem.classification === 'inaccuracy' ||
      currentItem.classification === 'mistake' ||
      currentItem.classification === 'blunder');

  const graphW = 360;
  const graphH = 44;

  const playbackControls = (
    <div className={`flex shrink-0 items-center justify-between gap-2 ${sidebar ? 'fixed inset-x-3 bottom-3 z-20 rounded-xl border border-stone-800 bg-stone-950 p-2 shadow-xl lg:static lg:border-0 lg:p-0 lg:shadow-none' : 'pt-0.5'}`}>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onJumpTo(0)}
          disabled={currentIndex <= 0}
          title="回到开局 (Home)"
          className="p-1.5 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-stone-200 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
        >
          <SkipBack className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onStepBack}
          disabled={currentIndex <= 0}
          title="上一步 (←)"
          aria-label="上一步"
          className="px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs text-stone-200 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed flex items-center gap-1"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">上一步</span>
        </button>
        <button
          type="button"
          onClick={onToggleAutoPlay}
          disabled={totalPlies === 0}
          title="自动回放 / 暂停 (Space)"
          aria-label={isAutoPlaying ? '暂停' : '自动播放'}
          className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-center gap-1 ${sidebar ? 'sm:w-24' : ''} cursor-pointer transition-colors disabled:opacity-35 ${
            isAutoPlaying
              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
              : 'bg-stone-900 border-stone-800 hover:border-stone-700 text-stone-200'
          }`}
        >
          {isAutoPlaying ? (
            <>
              <Pause className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">暂停</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">自动播放</span>
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onStepForward}
          disabled={currentIndex >= totalPlies}
          title="下一步 (→)"
          aria-label="下一步"
          className="px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs text-stone-200 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed flex items-center gap-1"
        >
          <span className="hidden sm:inline">下一步</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onJumpTo(totalPlies)}
          disabled={currentIndex >= totalPlies}
          title="跳到末步 (End)"
          className="p-1.5 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-stone-200 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
        >
          <SkipForward className="w-3.5 h-3.5" />
        </button>
      </div>

      <button
        type="button"
        onClick={onExitReview}
        aria-label="退出复盘"
        title="退出复盘"
        className="px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-600 text-xs font-medium text-stone-300 hover:text-stone-100 flex items-center gap-1 cursor-pointer transition-colors"
      >
        <X className="w-3.5 h-3.5" />
        {!sidebar && '退出复盘'}
      </button>
    </div>
  );

  return (
    <section
      aria-label="对局复盘控制台"
      className={`w-full rounded-2xl border border-stone-800/90 bg-stone-950/90 px-3.5 py-2.5 shadow-xl space-y-2 ${sidebar ? 'pb-16 lg:flex lg:max-h-[calc(100dvh-11rem)] lg:flex-col lg:pb-2.5 lg:backdrop-blur-md' : 'backdrop-blur-md'}`}
    >
      {sidebar && playbackControls}
      <div className={sidebar ? 'min-h-0 min-w-0 space-y-2 lg:overflow-y-auto lg:pr-1' : 'space-y-2'}>
        <div className={FEATURES.ai ? 'grid grid-cols-2 gap-2' : undefined}>
          <ControlCoverage grid={controlGrid} />
          {FEATURES.ai && (
            <section aria-label="当前局面 AI 评分" className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-stone-800 bg-stone-900/70 px-3 py-2 text-xs">
              <h3 className="font-semibold text-stone-200">AI 评分</h3>
              <p className={`font-mono text-lg font-semibold tabular-nums ${
                currentRedCp === undefined || currentRedCp === 0 ? 'text-stone-300'
                  : currentRedCp > 0 ? 'text-rose-300' : 'text-sky-300'
              }`}>
                {currentRedCp === undefined ? '—' : formatRedEvalBadge(currentRedCp)}
              </p>
              <p className="text-[11px] text-stone-400">
                {currentRedCp === undefined
                  ? branchError ?? (branchAI ? '正在分析变招' : inBranch || inDrill ? '当前局面未分析' : isAnalyzing ? '等待分析当前局面' : '分析后显示')
                  : '红方视角 · 正分偏红，负分偏黑'}
              </p>
            </section>
          )}
        </div>
        {branchAI && branchOriginIndex !== null && (
          <section aria-label="变招逐手评分" className="space-y-1.5 rounded-xl border border-stone-800 p-2.5">
            <h3 className="text-xs font-semibold text-stone-200">AI 建议 · 变招逐手评分</h3>
            <div className="max-h-32 space-y-1 overflow-y-auto">
              {history.slice(branchOriginIndex + 1).map((entry, offset) => {
                const index = branchOriginIndex + 1 + offset;
                const score = branchScores?.[index];
                return (
                  <button key={index} type="button" onClick={() => onJumpTo(index)}
                    aria-current={currentIndex === index ? 'step' : undefined}
                    className="flex w-full justify-between gap-2 rounded-md bg-stone-900 px-2 py-1 text-left text-xs text-stone-200 aria-[current=step]:text-amber-300">
                    <span>第 {index} 手 · {entry.notation}</span>
                    <span className="font-mono">{score === undefined ? '—' : formatRedEvalBadge(score)}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
        {FEATURES.ai && onlyMoves && (
          <section aria-label="唯一着局面" className="space-y-1.5 rounded-xl border border-stone-800 p-2.5">
            <h3 className="text-xs font-semibold text-stone-200">唯一着局面（{onlyMoves.length}）</h3>
            <p className="text-[11px] text-stone-400">含唯一合法着，以及当前搜索深度下显著领先的着法。</p>
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {onlyMoves.map(item => (
                <button
                  key={item.ply}
                  type="button"
                  aria-current={currentIndex === item.ply - 1 ? 'step' : undefined}
                  onClick={() => onJumpTo(item.ply - 1)}
                  className="flex w-full items-center justify-between gap-2 rounded-md bg-stone-900 px-2 py-1.5 text-left text-xs text-stone-200 hover:bg-stone-800 aria-[current=step]:text-amber-300"
                >
                  <span>第 {item.ply} 手 · {item.side === 'red' ? '红方' : '黑方'} · {item.bestMoveNotation}</span>
                  <span className="text-[11px] text-stone-400">
                    {item.onlyMove?.reason === 'forced' ? '唯一合法着'
                      : item.onlyMove?.reason === 'mate' ? '决定杀局'
                      : `领先 ${item.onlyMove?.gapCp} cp`}
                  </span>
                </button>
              ))}
            </div>
            {onlyMoves.length === 0 && <p className="text-xs text-stone-400">本次分析未发现符合条件的局面。</p>}
          </section>
        )}
        {/* 1. 局势曲线 & AI 逐手扫描 / 错题重练入口 */}
        <div className="flex items-center gap-2">
          {FEATURES.ai && !inBranch && report && evalPoints.length >= 2 ? (
            <div className="relative flex-1 h-11 rounded-xl border border-stone-800/80 bg-stone-900/75 overflow-hidden px-1">
              <svg
                viewBox={`0 0 ${graphW} ${graphH}`}
                preserveAspectRatio="none"
                className="w-full h-full overflow-visible"
              >
                <line
                  x1={0}
                  y1={graphH / 2}
                  x2={graphW}
                  y2={graphH / 2}
                  stroke="#44403c"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />

                {(() => {
                  const denom = Math.max(1, report.totalPlies);
                  const coords = evalPoints.map((pt) => {
                    const x = (pt.ply / denom) * graphW;
                    const y = ((100 - pt.pct) / 100) * (graphH - 8) + 4;
                    return { ...pt, x, y };
                  });
                  const linePath = coords
                    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
                    .join(' ');
                  const last = coords[coords.length - 1];
                  const areaPath = `${linePath} L ${last.x.toFixed(1)} ${(graphH / 2).toFixed(1)} L 0 ${(graphH / 2).toFixed(1)} Z`;

                  const activeX = (Math.min(currentIndex, report.totalPlies) / denom) * graphW;

                  return (
                    <>
                      <path d={areaPath} fill="#ef4444" fillOpacity="0.14" />
                      <path
                        d={linePath}
                        fill="none"
                        stroke="#fbbf24"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      <line
                        x1={activeX}
                        y1={2}
                        x2={activeX}
                        y2={graphH - 2}
                        stroke="#fde68a"
                        strokeWidth="1.2"
                        strokeOpacity="0.85"
                      />
                      {coords.map((c) => {
                        const isCurrent = c.ply === currentIndex;
                        const isIssue =
                          c.classification === 'mistake' ||
                          c.classification === 'blunder';
                        const dotColor =
                          c.classification === 'blunder'
                            ? '#f43f5e'
                            : c.classification === 'mistake'
                              ? '#fb923c'
                              : isCurrent
                                ? '#fde68a'
                                : '#fbbf24';
                        return (
                          <circle
                            key={c.ply}
                            cx={c.x}
                            cy={c.y}
                            r={isCurrent ? 4.2 : isIssue ? 3.2 : 2.1}
                            fill={dotColor}
                            stroke={isCurrent ? '#1c1917' : 'none'}
                            strokeWidth="1.2"
                            className="cursor-pointer"
                            onClick={() => onJumpTo(c.ply)}
                          />
                        );
                      })}
                    </>
                  );
                })()}
              </svg>
            </div>
          ) : (
            <div className="flex-1 flex items-center gap-2 text-[11px] text-stone-400">
              {inBranch ? (
                <span className="inline-flex items-center gap-1.5 text-amber-200 font-medium">
                  <GitBranch className="w-3.5 h-3.5 text-amber-400" />
                  {branchLabel ?? '变招试演'}（源自第 {branchOriginIndex} 步，原局主线已保留）
                </span>
              ) : !FEATURES.ai ? (
                <span>可自由点击棋盘试演变招，或使用步进控制回看本局</span>
              ) : report?.status === 'error' ? (
                <span className="text-rose-300 truncate">
                  {report.errorMessage ?? 'AI 复盘扫描失败'}
                </span>
              ) : isAnalyzing ? (
                <span className="text-amber-200">
                  AI 逐手复盘扫描中：{report?.completedPlies ?? 0} / {report?.totalPlies ?? totalPlies} 步…
                </span>
              ) : (
                <span>点击右侧「AI 逐手分析」，生成局势走势图与人话棋理诊断</span>
              )}
            </div>
          )}

          {inBranch ? (
            <button
              type="button"
              onClick={onExitBranch}
              className="shrink-0 px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              返回原局主线
            </button>
          ) : !FEATURES.ai ? null : isAnalyzing ? (
            <button
              type="button"
              onClick={onStopAIReview}
              className="shrink-0 px-2.5 py-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Square className="w-3 h-3" />
              停止 ({report?.completedPlies ?? 0}/{report?.totalPlies ?? totalPlies})
            </button>
          ) : (
            <div className="flex items-center gap-1.5 shrink-0">
              {report?.status === 'completed' && puzzles.length > 0 && (
                <button
                  type="button"
                  onClick={onStartDrill}
                  className="px-2.5 py-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Target className="w-3.5 h-3.5 text-amber-300" />
                  错题重练 ({puzzles.length} 题)
                </button>
              )}
              <button
                type="button"
                onClick={onStartAIReview}
                disabled={totalPlies === 0}
                className="px-2.5 py-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 text-emerald-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                {report?.status === 'completed' ? '重新分析' : 'AI 逐手分析'}
              </button>
            </div>
          )}
        </div>

        {/* 2. 当前手详情、分级、错着/正着对比与一键演练推荐 */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] border-t border-stone-800/75 pt-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-stone-400 shrink-0">
              第 {currentIndex} / {totalPlies} 步
            </span>
            {currentEntry?.notation && (
              <span className="font-semibold text-stone-100">
                【{currentEntry.notation}】
              </span>
            )}
            {gradeInfo && currentItem && (
              <span
                className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${gradeInfo.badgeClass}`}
              >
                {gradeInfo.label} {gradeInfo.shortTag}
                {currentItem.cpLoss > 0 ? ` (-${(currentItem.cpLoss / 100).toFixed(1)})` : ''}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {showRecommendation && currentItem && (
              <>
                <span className="text-[11px] text-emerald-300">
                  推荐：【{currentItem.bestMoveNotation}】
                </span>
                {currentItem.pv.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onPlayRecommendedPv(currentItem.ply)}
                    className="px-2 py-0.5 rounded-lg border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-[10px] font-semibold text-emerald-200 cursor-pointer transition-colors"
                  >
                    演练推荐变化
                  </button>
                )}
              </>
            )}
            {!showRecommendation &&
              !inBranch &&
              report?.status === 'completed' &&
              (issueCounts.mistake > 0 || issueCounts.blunder > 0) && (
                <span className="text-[10px] text-stone-400">
                  全盘失误 {issueCounts.mistake} · 败着 {issueCounts.blunder}
                </span>
              )}
            {!inBranch && (
              <span className="text-[10px] text-stone-500 hidden md:inline">
                可直接在棋盘走子试演变招
              </span>
            )}
          </div>
        </div>

        {/* 2.5 L3 人话棋理诊断卡片 */}
        {!inBranch && currentItem?.diagnosis && (
          <div className="rounded-xl border border-amber-500/25 bg-stone-900/70 px-2.5 py-1.5 flex items-start gap-2 text-[11px]">
            <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <div className="text-amber-100/95 font-medium leading-snug">
                {currentItem.diagnosis.summary}
              </div>
              {currentItem.diagnosis.reasons.slice(1, 2).map((extra, idx) => (
                <div key={idx} className="text-[10px] text-stone-400 leading-snug">
                  {extra}
                </div>
              ))}
            </div>
          </div>
        )}

      </div>
      {!sidebar && playbackControls}
    </section>
  );
};
