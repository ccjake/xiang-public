/**
 * 《棋理透视》Phase 5 — 武学参悟教学 & 变式残局盲测视图
 *
 * - 教学模式 (tutorial)：强制开启战术目镜，每步箭头高亮引导 + 棋理气泡讲解攻防重数/热力图变化 -> 升 1 阶铜色
 * - 盲测模式 (quiz)：连续挑战全部变式题（含左右镜像），严格关闭“落点安全提示” -> 全部通关升 2 阶银色
 */

import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  EyeOff,
  HelpCircle,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Swords,
  Target,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { analyzeBoard } from '../engine/analyzer';
import {
  BoardState,
  Move,
  Position,
  applyMove,
  getGameStatus,
  parseFen,
  samePos,
} from '../engine/xiangqi';
import { getSkillDisplayName, useSkillStore } from '../store/useSkillStore';
import { TacticalLayers } from '../store/gameStore';
import { SkillMoveStep, SkillNode } from '../types/skill';
import { soundFX } from '../utils/sound';
import { Board } from './Board';

export type SkillPracticeMode = 'tutorial' | 'quiz';

interface SkillPracticeViewProps {
  skill: SkillNode;
  mode: SkillPracticeMode;
  onExitToTree: () => void;
  onSwitchToQuiz: () => void;
  onMountBountyAndPlay: () => void;
}

export const SkillPracticeView: React.FC<SkillPracticeViewProps> = ({
  skill,
  mode,
  onExitToTree,
  onSwitchToQuiz,
  onMountBountyAndPlay,
}) => {
  const { completeTutorial, completeQuiz, setActiveBounty } = useSkillStore();

  const [variantIndex, setVariantIndex] = useState(0);
  const currentVariant =
    mode === 'quiz' ? skill.quizVariants[variantIndex] : null;

  const activeFen =
    mode === 'tutorial'
      ? skill.tutorialData.initialFen
      : currentVariant?.initialFen ?? skill.tutorialData.initialFen;
  const activeSteps: SkillMoveStep[] =
    mode === 'tutorial'
      ? skill.tutorialData.steps
      : currentVariant?.steps ?? [];
  const playerSide =
    mode === 'tutorial'
      ? skill.tutorialData.playerSide
      : currentVariant?.playerSide ?? 'red';

  const [boardState, setBoardState] = useState<BoardState>(() =>
    parseFen(activeFen)
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [lastMove, setLastMove] = useState<Move | null>(null);
  const [selectedPos, setSelectedPos] = useState<Position | null>(null);
  const [hoveredPos, setHoveredPos] = useState<Position | null>(null);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [bubbleText, setBubbleText] = useState<string>(
    mode === 'tutorial'
      ? skill.tutorialData.objective
      : currentVariant?.description ?? ''
  );
  const [bubbleFocus, setBubbleFocus] = useState<string | undefined>(undefined);
  const [wrongNotice, setWrongNotice] = useState<string | null>(null);
  const [showQuizHint, setShowQuizHint] = useState(false);
  const [completedAll, setCompletedAll] = useState(false);
  const [variantCleared, setVariantCleared] = useState(false);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  // 当切换技能、模式或变式索引时重置棋盘
  useEffect(() => {
    clearTimer();
    setBoardState(parseFen(activeFen));
    setStepIndex(0);
    setLastMove(null);
    setSelectedPos(null);
    setHoveredPos(null);
    setIsAutoPlaying(false);
    setWrongNotice(null);
    setShowQuizHint(false);
    setVariantCleared(false);
    setBubbleText(
      mode === 'tutorial'
        ? skill.tutorialData.objective
        : currentVariant?.description ?? ''
    );
    setBubbleFocus(undefined);
    return clearTimer;
  }, [skill.id, mode, variantIndex, activeFen]);

  // 切换模式时重置总通关态与变式下标
  useEffect(() => {
    setVariantIndex(0);
    setCompletedAll(false);
  }, [skill.id, mode]);

  // 战术目镜配置：教学模式强制开启推荐图层；盲测模式严格关闭“落点安全提示”
  const layers: TacticalLayers = useMemo(() => {
    if (mode === 'tutorial') {
      return { ...skill.tutorialData.forcedLayers };
    }
    return {
      safetyHalo: true,
      moveQuality: false, // 盲测模式强制关闭落点安全提示！
      tacticalLines: false,
      controlHeatmap: false,
    };
  }, [mode, skill.tutorialData.forcedLayers]);

  const analysis = useMemo(
    () => analyzeBoard(boardState, selectedPos),
    [boardState, selectedPos]
  );

  // 当前待走的引导箭头：仅在教学模式（或盲测主动点提示时）显示
  const expectedStep =
    !completedAll && !variantCleared && stepIndex < activeSteps.length
      ? activeSteps[stepIndex]
      : null;

  const guidedArrow =
    expectedStep &&
    expectedStep.side === playerSide &&
    (mode === 'tutorial' || showQuizHint)
      ? { from: expectedStep.from, to: expectedStep.to }
      : null;

  const handleCompleteCurrentStage = () => {
    if (mode === 'tutorial') {
      completeTutorial(skill.id);
      setCompletedAll(true);
      soundFX.playVictory();
    } else {
      // 盲测模式：若还有下一道变式题，提示切入下一题；全部通关则升 2 阶银色
      if (variantIndex + 1 < skill.quizVariants.length) {
        setVariantCleared(true);
        soundFX.playVictory();
      } else {
        completeQuiz(skill.id);
        setCompletedAll(true);
        soundFX.playVictory();
      }
    }
  };

  const handleAttemptMove = (from: Position, to: Position) => {
    if (isAutoPlaying || completedAll || variantCleared || !expectedStep) return;

    // 校验合法性
    let res: { nextState: BoardState; move: Move };
    try {
      res = applyMove(boardState, from, to);
    } catch {
      return;
    }

    const matches =
      samePos(from, expectedStep.from) && samePos(to, expectedStep.to);

    if (!matches) {
      soundFX.playMistake();
      setSelectedPos(null);
      setWrongNotice(
        mode === 'tutorial'
          ? `这步未按引导正着落子，请跟随棋盘上的翠绿箭头走【${expectedStep.notation}】，仔细体会攻防变化！`
          : '这步并非本题最优招法，请再仔细审视局势（盲测模式已隐藏落点提示）。'
      );
      return;
    }

    // 走对了！
    setWrongNotice(null);
    setShowQuizHint(false);
    setBoardState(res.nextState);
    setLastMove(res.move);
    setSelectedPos(null);
    setBubbleText(expectedStep.explanation);
    setBubbleFocus(expectedStep.gogglesFocus);

    const nextIdx = stepIndex + 1;
    setStepIndex(nextIdx);

    const status = getGameStatus(res.nextState);
    if (nextIdx >= activeSteps.length) {
      handleCompleteCurrentStage();
      return;
    }

    if (status.inCheck) soundFX.playCheck();
    else if (res.move.captured) soundFX.playCapture();
    else soundFX.playMove();

    // 若下一步为对手应招，延迟 520ms 自动落子
    const replyStep = activeSteps[nextIdx];
    if (replyStep && replyStep.side !== playerSide) {
      setIsAutoPlaying(true);
      clearTimer();
      timerRef.current = setTimeout(() => {
        try {
          const replyRes = applyMove(res.nextState, replyStep.from, replyStep.to);
          setBoardState(replyRes.nextState);
          setLastMove(replyRes.move);
          setBubbleText(replyStep.explanation);
          setBubbleFocus(replyStep.gogglesFocus);
          const afterReplyIdx = nextIdx + 1;
          setStepIndex(afterReplyIdx);
          setIsAutoPlaying(false);

          if (replyRes.move.captured) soundFX.playCapture();
          else soundFX.playMove();

          if (afterReplyIdx >= activeSteps.length) {
            handleCompleteCurrentStage();
          }
        } catch {
          setIsAutoPlaying(false);
        }
      }, 520);
    }
  };

  const handleRestartStage = () => {
    clearTimer();
    setBoardState(parseFen(activeFen));
    setStepIndex(0);
    setLastMove(null);
    setSelectedPos(null);
    setIsAutoPlaying(false);
    setWrongNotice(null);
    setShowQuizHint(false);
    setVariantCleared(false);
    setCompletedAll(false);
    setBubbleText(
      mode === 'tutorial'
        ? skill.tutorialData.objective
        : currentVariant?.description ?? ''
    );
    setBubbleFocus(undefined);
  };

  return (
    <div className="flex-1 max-w-[1160px] w-full mx-auto px-4 py-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* 左侧棋盘演练区 */}
      <section className="lg:col-span-7 flex flex-col gap-3">
        {/* 顶部面包屑与模式标签 */}
        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={onExitToTree}
            className="text-xs text-stone-400 hover:text-amber-300 flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>返回武学星盘</span>
          </button>

          <div className="flex items-center gap-2">
            {mode === 'quiz' && (
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/35 flex items-center gap-1">
                <EyeOff className="w-3 h-3" />
                盲测：落点安全提示已关闭
              </span>
            )}
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                mode === 'tutorial'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                  : 'bg-slate-400/15 text-slate-200 border-slate-300/40'
              }`}
            >
              {mode === 'tutorial'
                ? '参悟教学模式'
                : `变式盲测 ${variantIndex + 1} / ${skill.quizVariants.length}`}
            </span>
          </div>
        </div>

        {/* 核心 SVG 棋盘 */}
        <Board
          state={boardState}
          analysis={analysis}
          layers={layers}
          selectedPos={selectedPos}
          hoveredPos={hoveredPos}
          lastMove={lastMove}
          mistakeFeedback={null}
          guidedArrow={guidedArrow}
          isAutoPlaying={isAutoPlaying}
          onSelectPos={setSelectedPos}
          onHoverPos={setHoveredPos}
          onAttemptMove={handleAttemptMove}
        />

        {/* 底部操作栏 */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleRestartStage}
            className="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-300 hover:text-stone-100 hover:bg-stone-800 flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            重置本题
          </button>

          {mode === 'quiz' && !completedAll && !variantCleared && (
            <button
              type="button"
              onClick={() => setShowQuizHint(true)}
              className="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-amber-300 hover:bg-stone-800 flex items-center gap-1.5 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              显示一步线索
            </button>
          )}
        </div>
      </section>

      {/* 右侧：教学气泡讲解 / 盲测进度与通关升阶卡 */}
      <aside className="lg:col-span-5 flex flex-col gap-4">
        <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-3.5 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                {mode === 'tutorial' ? (
                  <BookOpen className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Swords className="w-4 h-4 text-slate-300" />
                )}
                <h2 className="text-base font-bold text-stone-100">
                  {getSkillDisplayName(skill)}
                </h2>
              </div>
              <p className="text-xs text-amber-300/90 mt-1">
                「{skill.tagline}」
              </p>
            </div>
          </div>

          {currentVariant && (
            <div className="flex items-center justify-between text-xs bg-stone-950/75 border border-stone-800 rounded-xl px-3 py-2">
              <span className="font-semibold text-stone-200">
                {currentVariant.title}
              </span>
              {currentVariant.isMirrored && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/35">
                  左右镜像变式
                </span>
              )}
            </div>
          )}

          {/* 棋理气泡弹窗卡片 */}
          <div className="rounded-xl bg-gradient-to-br from-stone-950 via-stone-950 to-amber-950/20 border border-amber-500/25 p-4 space-y-2.5">
            <div className="text-[11px] font-semibold text-emerald-400 tracking-wide">
              {mode === 'tutorial' ? '战术目镜气泡讲解' : '试炼局势说明'}
            </div>
            <p className="text-xs text-stone-100 leading-relaxed">{bubbleText}</p>
            {bubbleFocus && (
              <div className="pt-2 border-t border-stone-800 flex items-start gap-2 text-[11px] text-amber-200/90">
                <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>{bubbleFocus}</span>
              </div>
            )}
          </div>

          {/* 走错提示 */}
          {wrongNotice && (
            <div className="rounded-xl bg-rose-500/12 border border-rose-500/40 p-3 text-xs text-rose-200 leading-relaxed">
              {wrongNotice}
            </div>
          )}

          {/* 单道变式题通关，进入下一题 */}
          {variantCleared && !completedAll && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>本道变式盲测通关！</span>
              </div>
              <button
                type="button"
                onClick={() => setVariantIndex((i) => i + 1)}
                className="w-full py-2.5 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/50 text-emerald-100 text-xs font-semibold cursor-pointer transition-colors"
              >
                挑战下一道变式题（{variantIndex + 2} / {skill.quizVariants.length}）→
              </button>
            </div>
          )}

          {/* 教学升 1 阶铜 / 盲测升 2 阶银 晋升祝贺卡 */}
          {completedAll && (
            <div className="rounded-xl bg-gradient-to-br from-amber-500/20 via-stone-900 to-emerald-950/30 border border-amber-400/50 p-4 space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-amber-400/20 border border-amber-400/40">
                  <Award className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <div className="text-sm font-bold text-amber-100">
                    {mode === 'tutorial'
                      ? '参悟成功！晋升【1阶 · 铜色初窥门径】'
                      : '盲测全通！晋升【2阶 · 银色登堂入室】'}
                  </div>
                  <div className="text-[11px] text-stone-300 mt-0.5">
                    {mode === 'tutorial'
                      ? '后续关联武学节点已在星盘中解锁！'
                      : '现在可将此招设为实战悬赏，在自由对弈中亲手打出晋升 3 阶金色！'}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                {mode === 'tutorial' ? (
                  <button
                    type="button"
                    onClick={onSwitchToQuiz}
                    className="w-full py-2.5 rounded-xl bg-slate-400/20 hover:bg-slate-400/30 border border-slate-300/50 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-slate-200" />
                    <span>继续变式盲测（冲刺 2 阶银色）</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBounty(skill.id);
                      onMountBountyAndPlay();
                    }}
                    className="w-full py-2.5 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/60 text-amber-100 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Target className="w-3.5 h-3.5 text-amber-300" />
                    <span>设为实战悬赏并前往自由对弈</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onExitToTree}
                  className="w-full py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
                >
                  返回武学星盘
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
