import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cpu,
  Crosshair,
  Eye,
  EyeOff,
  Flame,
  History,
  Lightbulb,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Square,
  Swords,
  Target,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  DIFFICULTY_PRESETS,
  listAIEngines,
  type EngineScore,
  type EngineStatus,
} from '../ai';
import { FEATURES } from '../config/features';
import { LESSONS, LessonScenario } from '../data/lessons';
import { BoardAnalysis } from '../engine/analyzer';
import { GameStatus, Side, getPieceLabel } from '../engine/xiangqi';
import type { SavedMatchRecord } from '../review';
import { PresetDifficulty, useAIStore } from '../store/useAIStore';
import {
  HistoryEntry,
  MistakeFeedback,
  TacticalLayers,
} from '../store/gameStore';
import { SkillNode } from '../types/skill';

export interface LayerConfig {
  key: keyof TacticalLayers;
  shortTitle: string;
  title: string;
  desc: string;
  legend: string;
  accentClass: string;
  dotColor: string;
  icon: typeof Shield;
}

export const LAYER_CONFIGS: LayerConfig[] = [
  {
    key: 'safetyHalo',
    shortTitle: '安全光环',
    title: '安全状态光环 & 攻防微标',
    desc: '绿呼吸=有根安全 · 黄框=兑子亏损 · 红闪烁=无根挂起',
    legend: '🛡保护 / ⚔威胁（0值自动隐藏）',
    accentClass: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
    dotColor: 'bg-emerald-400',
    icon: Shield,
  },
  {
    key: 'moveQuality',
    shortTitle: '落点透视',
    title: '落点质量透视',
    desc: '点击或悬停棋子时，即时标记所有合法落点优劣',
    legend: '绿点=安全 · 金「杀」=绝杀 · 红✕=送子预警',
    accentClass: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
    dotColor: 'bg-amber-400',
    icon: Crosshair,
  },
  {
    key: 'tacticalLines',
    shortTitle: '战术连线',
    title: '战术连线与炮架射线',
    desc: '显性化保护网、吃子威胁线与隔山打牛炮架暗线',
    legend: '绿虚线=保护 · 红虚线=攻击 · 橙准星=炮架',
    accentClass: 'text-orange-400 bg-orange-500/15 border-orange-500/30',
    dotColor: 'bg-orange-400',
    icon: Zap,
  },
  {
    key: 'controlHeatmap',
    shortTitle: '控制热力',
    title: '控制力场热力图',
    desc: '能吃到该点的每路子力计 1，可叠加，洞察咽喉要道',
    legend: '偏红=红控 · 偏蓝=黑控 · 紫晶◇=激烈争夺',
    accentClass: 'text-fuchsia-400 bg-fuchsia-500/15 border-fuchsia-500/30',
    dotColor: 'bg-fuchsia-400',
    icon: Flame,
  },
];

interface SettingsDrawerProps {
  open: boolean;
  inGame: boolean;
  onClose: () => void;
  lesson: LessonScenario;
  isGuidedMode: boolean;
  layers: TacticalLayers;
  soundEnabled: boolean;
  showAdvancedStats: boolean;
  onToggleLayer: (layer: keyof TacticalLayers) => void;
  onSetAllLayers: (enabled: boolean) => void;
  onToggleSound: () => void;
  onSetGuidedMode: (guided: boolean) => void;
  onToggleAdvancedStats: () => void;
  onSelectLesson: (lessonId: string) => void;
  // 对局中从主界面收拢进来的状态与操作
  boardTurn?: Side;
  gameStatus?: GameStatus;
  isAutoPlaying?: boolean;
  history?: HistoryEntry[];
  currentIndex?: number;
  lessonStepIndex?: number;
  lessonCompleted?: boolean;
  mistakeFeedback?: MistakeFeedback | null;
  analysis?: BoardAnalysis;
  activeBountySkill?: SkillNode | null;
  activeBountyDisplayName?: string;
  onStepBack?: () => void;
  onStepForward?: () => void;
  onResetLesson?: () => void;
  onPlayNextDemoStep?: () => void;
  onJumpToHistory?: (index: number) => void;
  onClearMistakeFeedback?: () => void;
  onCancelBounty?: () => void;
  onRetryAI?: () => void;
  onCancelAI?: () => void;
  isReviewMode?: boolean;
  savedMatches?: SavedMatchRecord[];
  onEnterReview?: () => void;
  onExitReview?: () => void;
  onOpenSavedMatch?: (record: SavedMatchRecord) => void;
  onDeleteSavedMatch?: (id: string) => void;
}

const AI_DIFFICULTY_OPTIONS: { id: PresetDifficulty; shortLabel: string }[] = [
  { id: 'beginner', shortLabel: '入门' },
  { id: 'casual', shortLabel: '进阶' },
  { id: 'club', shortLabel: '高手' },
  { id: 'master', shortLabel: '大师' },
];

function formatRedPerspectiveScore(
  score: EngineScore | null,
  scoreSide: Side | null
): string {
  if (!score || !scoreSide) return '--';
  const sign = scoreSide === 'red' ? 1 : -1;
  if (score.kind === 'mate') {
    const signedMate = score.plies * sign;
    return signedMate >= 0
      ? `红方 ${Math.abs(signedMate)} 步杀`
      : `黑方 ${Math.abs(signedMate)} 步杀`;
  }
  const pawns = (score.value * sign) / 100;
  if (Math.abs(pawns) < 0.25) return '均势 (0.0)';
  return pawns > 0
    ? `红优 +${pawns.toFixed(1)}`
    : `黑优 ${pawns.toFixed(1)}`;
}

function getAIStatusLabel(status: EngineStatus, isThinking: boolean): string {
  if (isThinking) return status === 'initializing' ? '正在加载引擎…' : 'AI 思考中…';
  if (status === 'ready') return '已就绪';
  if (status === 'initializing') return '加载中…';
  if (status === 'error') return '引擎异常';
  return '待唤醒';
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  open,
  inGame,
  onClose,
  lesson,
  isGuidedMode,
  layers,
  soundEnabled,
  showAdvancedStats,
  onToggleLayer,
  onSetAllLayers,
  onToggleSound,
  onSetGuidedMode,
  onToggleAdvancedStats,
  onSelectLesson,
  boardTurn = 'red',
  gameStatus,
  isAutoPlaying = false,
  history = [],
  currentIndex = 0,
  lessonStepIndex = 0,
  lessonCompleted = false,
  mistakeFeedback = null,
  analysis,
  activeBountySkill = null,
  activeBountyDisplayName = '',
  onStepBack,
  onStepForward,
  onResetLesson,
  onPlayNextDemoStep,
  onJumpToHistory,
  onClearMistakeFeedback,
  onCancelBounty,
  onRetryAI,
  onCancelAI,
  isReviewMode = false,
  savedMatches = [],
  onEnterReview,
  onExitReview,
  onOpenSavedMatch,
  onDeleteSavedMatch,
}) => {
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [archiveExpanded, setArchiveExpanded] = useState(false);
  const {
    enabled: aiEnabled,
    aiSide,
    difficulty: aiDifficulty,
    engineId,
    status: aiStatus,
    isThinking: aiThinking,
    lastScore: aiLastScore,
    lastScoreSide: aiLastScoreSide,
    lastDepth: aiLastDepth,
    errorMessage: aiErrorMessage,
    setEnabled: setAiEnabled,
    setAISide,
    setDifficulty: setAiDifficulty,
    setEngineId,
  } = useAIStore();
  const availableEngines = listAIEngines();
  const selectedEngineDesc =
    availableEngines.find((desc) => desc.id === engineId) ?? availableEngines[0];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const allLayersOn =
    layers.safetyHalo &&
    layers.moveQuality &&
    layers.tacticalLines &&
    layers.controlHeatmap;

  const currentEntry = history[currentIndex];
  const totalControl = analysis
    ? analysis.summary.redControlTotal + analysis.summary.blackControlTotal
    : 0;
  const redControlPct =
    analysis && totalControl > 0
      ? Math.round((analysis.summary.redControlTotal / totalControl) * 100)
      : 50;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="对局功能与设置"
    >
      {/* 遮罩背景 */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* 右侧抽屉面板 */}
      <div className="relative z-10 w-full max-w-[420px] h-full bg-stone-950 border-l border-stone-800 shadow-2xl flex flex-col overflow-hidden">
        {/* 抽屉顶部 */}
        <div className="px-5 py-4 border-b border-stone-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-stone-100">
              {inGame ? '对局控制台与设置' : '设置与战术图例'}
            </h2>
            <p className="text-xs text-stone-400 mt-0.5">
              {inGame
                ? '悔棋、演练讲解、着法记录、战术目镜与布局切换'
                : '自定义战术目镜图层与落子音效偏好'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="p-2 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800/80 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 抽屉内容区 */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {/* 1. 对局状态与操作（仅在棋盘对局中展示） */}
          {inGame && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-200">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      boardTurn === 'red'
                        ? 'bg-red-500 shadow-[0_0_8px_#ef4444]'
                        : 'bg-sky-400 shadow-[0_0_8px_#38bdf8]'
                    }`}
                  />
                  <span>
                    {aiThinking
                      ? `AI (${aiSide === 'red' ? '红方' : '黑方'}) 思考中…`
                      : isAutoPlaying
                        ? '系统应招中…'
                        : boardTurn === 'red'
                          ? '红方行棋'
                          : '黑方行棋'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {gameStatus?.status === 'check' && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                      将军
                    </span>
                  )}
                  {(gameStatus?.status === 'checkmate' ||
                    gameStatus?.status === 'stalemate') && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/50">
                      {gameStatus.status === 'checkmate' ? '绝杀 · ' : '困毙 · '}
                      {gameStatus.winner === 'red' ? '红胜' : '黑胜'}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={onStepBack}
                  disabled={currentIndex <= 0 || isAutoPlaying}
                  className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs font-medium text-stone-200 hover:bg-stone-800 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  悔棋
                </button>
                <button
                  type="button"
                  onClick={onStepForward}
                  disabled={currentIndex >= history.length - 1 || isAutoPlaying}
                  className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs font-medium text-stone-200 hover:bg-stone-800 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  前进
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onResetLesson}
                  className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs font-medium text-stone-300 hover:text-stone-100 hover:bg-stone-800 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  重开
                </button>
              </div>

              {history.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    if (isReviewMode) {
                      onExitReview?.();
                    } else {
                      onEnterReview?.();
                    }
                    onClose();
                  }}
                  className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    isReviewMode
                      ? 'bg-stone-900 border-stone-700 text-stone-200 hover:bg-stone-800'
                      : 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200 hover:bg-emerald-500/25'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  {isReviewMode ? '退出复盘模式' : '进入复盘模式（走势图 / 变招试演）'}
                </button>
              )}

              {lesson.steps.length > 0 && isGuidedMode && !lessonCompleted && (
                <button
                  type="button"
                  onClick={() => {
                    onPlayNextDemoStep?.();
                    onClose();
                  }}
                  disabled={isAutoPlaying}
                  className="w-full px-3 py-2 rounded-xl bg-amber-500/18 border border-amber-400/35 text-amber-200 hover:bg-amber-500/28 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40"
                >
                  <Play className="w-3.5 h-3.5" />
                  演练下一步
                </button>
              )}

              {activeBountySkill && (
                <div className="rounded-xl bg-gradient-to-br from-amber-500/15 via-stone-900 to-stone-950 border border-amber-400/50 p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Target className="w-4 h-4 text-amber-400 shrink-0" />
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-amber-400 font-bold">
                          实战悬赏目标 · 冲刺3阶金色
                        </div>
                        <div className="text-xs font-bold text-amber-100 mt-0.5">
                          {activeBountyDisplayName}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onCancelBounty}
                      title="取消悬赏"
                      className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-amber-100/80 leading-relaxed">
                    {activeBountySkill.triggerCondition.bountyDescription}
                  </p>
                  {isGuidedMode && (
                    <button
                      type="button"
                      onClick={() => onSetGuidedMode(false)}
                      className="text-[11px] text-amber-300 underline underline-offset-2 hover:text-amber-200 cursor-pointer"
                    >
                      当前为按谱演练模式，点击切换自由对弈以触发实战悬赏 →
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 2. AI 陪练引擎 */}
          {FEATURES.ai && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-400">
                <Bot className="w-3.5 h-3.5 text-amber-400" />
                <span>AI 陪练引擎</span>
              </div>
              {aiEnabled && (
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${
                    aiErrorMessage
                      ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                      : aiThinking
                        ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                        : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {aiErrorMessage ? '加载异常' : getAIStatusLabel(aiStatus, aiThinking)}
                </span>
              )}
            </div>

            <div className="rounded-xl bg-stone-900/80 border border-stone-800 p-3.5 space-y-3">
              {/* 总开关 */}
              <button
                type="button"
                onClick={() => {
                  const next = !aiEnabled;
                  if (next && inGame && isGuidedMode) {
                    onSetGuidedMode(false);
                  }
                  setAiEnabled(next);
                }}
                className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div>
                  <div className="text-xs font-semibold text-stone-100">
                    开启 AI 自动陪练
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">
                    {aiEnabled
                      ? `当前由引擎代执${aiSide === 'red' ? '红方' : '黑方'}，落子后自动计算应招`
                      : '开启后可与开源象棋引擎或自研引擎实时对弈拆招'}
                  </div>
                </div>
                <div
                  className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                    aiEnabled ? 'bg-amber-500' : 'bg-stone-700'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                      aiEnabled ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </div>
              </button>

              {availableEngines.some(engine => engine.id === 'fairy-stockfish-nnue') &&
                (engineId === 'fairy-stockfish-wasm' || engineId === 'fairy-stockfish-nnue') && (
                  <label className="flex items-center justify-between gap-3 text-xs text-stone-100">
                    <span>
                      神经网络评估（NNUE）
                      <span className="mt-1 block text-[11px] text-stone-400">
                        用于陪练和下次复盘分析，首次使用加载约 10.7 MiB 权重
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={engineId === 'fairy-stockfish-nnue'}
                      onChange={event => setEngineId(event.target.checked ? 'fairy-stockfish-nnue' : 'fairy-stockfish-wasm')}
                      className="h-4 w-4 shrink-0 accent-amber-500"
                    />
                  </label>
                )}

              {aiEnabled && (
                <div className="space-y-3 pt-2.5 border-t border-stone-800/80">
                  {/* 执方选择 */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-stone-400">执方分配</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAISide('black')}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                          aiSide === 'black'
                            ? 'bg-sky-500/15 border-sky-400/55 text-sky-200'
                            : 'bg-stone-950/60 border-stone-800 text-stone-300 hover:border-stone-700'
                        }`}
                      >
                        AI 执黑（你先手）
                      </button>
                      <button
                        type="button"
                        onClick={() => setAISide('red')}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                          aiSide === 'red'
                            ? 'bg-rose-500/15 border-rose-400/55 text-rose-200'
                            : 'bg-stone-950/60 border-stone-800 text-stone-300 hover:border-stone-700'
                        }`}
                      >
                        AI 执红（AI 先手）
                      </button>
                    </div>
                  </div>

                  {/* 棋力预设 */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-stone-400">棋力档位</span>
                      <span className="text-amber-300/90 font-medium">
                        {DIFFICULTY_PRESETS[aiDifficulty].label}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {AI_DIFFICULTY_OPTIONS.map((opt) => {
                        const active = aiDifficulty === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setAiDifficulty(opt.id)}
                            className={`py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                              active
                                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                                : 'bg-stone-950/60 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[10px] text-stone-500 leading-relaxed">
                      {DIFFICULTY_PRESETS[aiDifficulty].description}
                    </p>
                  </div>

                  {/* 引擎选择（保留多引擎与后续自研引擎扩展口） */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1 text-[11px] text-stone-400">
                      <Cpu className="w-3 h-3 text-emerald-400" />
                      <span>当前引擎</span>
                    </div>
                    <select
                      value={engineId}
                      onChange={(e) => setEngineId(e.target.value)}
                      className="w-full rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-200 focus:border-amber-400/50 focus:outline-none"
                    >
                      {availableEngines.map((desc) => (
                        <option key={desc.id} value={desc.id}>
                          {desc.name}
                        </option>
                      ))}
                    </select>
                    {selectedEngineDesc?.description && (
                      <div className="text-[10px] text-stone-500 leading-relaxed">
                        {selectedEngineDesc.description}
                      </div>
                    )}
                  </div>

                  {/* 引擎深度、局面评分与控制操作 */}
                  {inGame && (
                    <div className="rounded-lg bg-stone-950/75 border border-stone-800/80 p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-stone-400">
                          局势评估：{formatRedPerspectiveScore(aiLastScore, aiLastScoreSide)}
                        </span>
                        <span className="font-mono text-stone-400">
                          {aiLastDepth !== null ? `D${aiLastDepth}` : '--'}
                        </span>
                      </div>

                      {aiErrorMessage && (
                        <div className="text-[11px] text-rose-300 leading-relaxed">
                          {aiErrorMessage}
                        </div>
                      )}

                      {boardTurn === aiSide &&
                        (gameStatus?.status === 'playing' || gameStatus?.status === 'check') && (
                          <div className="flex items-center gap-2 pt-0.5">
                            {aiThinking ? (
                              <button
                                type="button"
                                onClick={onCancelAI}
                                className="flex-1 py-1.5 px-2.5 rounded-lg bg-stone-900 border border-stone-700 hover:border-stone-500 text-[11px] text-stone-200 flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Square className="w-3 h-3 text-rose-400" />
                                暂停思考
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={onRetryAI}
                                className="flex-1 py-1.5 px-2.5 rounded-lg bg-amber-500/15 border border-amber-400/45 hover:bg-amber-500/25 text-[11px] text-amber-200 flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" />
                                {aiErrorMessage ? '重试引擎' : '立即应招'}
                              </button>
                            )}
                          </div>
                        )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
          )}

          {/* 3. 战术目镜图层与详细图例 */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-400">
                <Eye className="w-3.5 h-3.5 text-amber-400" />
                <span>战术目镜图层</span>
              </div>
              <button
                type="button"
                onClick={() => onSetAllLayers(!allLayersOn)}
                className="text-xs px-2.5 py-1 rounded-md bg-stone-800 hover:bg-stone-700 text-stone-200 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {allLayersOn ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-stone-400" />
                    一键全关
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    一键全开
                  </>
                )}
              </button>
            </div>

            <div className="space-y-2">
              {LAYER_CONFIGS.map((cfg) => {
                const Icon = cfg.icon;
                const enabled = layers[cfg.key];
                return (
                  <button
                    key={cfg.key}
                    type="button"
                    onClick={() => onToggleLayer(cfg.key)}
                    className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                      enabled
                        ? 'bg-stone-900 border-stone-700'
                        : 'bg-stone-900/40 border-stone-800/70 opacity-65 hover:opacity-90'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`p-1.5 rounded-lg border shrink-0 mt-0.5 ${cfg.accentClass}`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-stone-100">
                          {cfg.title}
                        </div>
                        <div className="text-[11px] text-stone-400 leading-relaxed">
                          {cfg.desc}
                        </div>
                        <div className="text-[10px] text-stone-500 pt-0.5">
                          {cfg.legend}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 mt-1 ${
                        enabled ? 'bg-amber-500' : 'bg-stone-700'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                          enabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. 棋理讲解与错着诊断（仅对局中） */}
          {inGame && currentEntry && (
            <section className="rounded-xl bg-stone-900/75 border border-stone-800 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <BookOpen className="w-4 h-4 text-emerald-400 shrink-0" />
                  <h3 className="text-xs font-bold text-stone-100 truncate">
                    {lesson.title}
                  </h3>
                </div>
                {lesson.steps.length > 0 && (
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-stone-800 text-amber-300 shrink-0">
                    {Math.min(lessonStepIndex, lesson.steps.length)} /{' '}
                    {lesson.steps.length}
                  </span>
                )}
              </div>

              {lesson.steps.length > 0 && (
                <div className="w-full h-1 rounded-full bg-stone-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-all duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((lessonStepIndex / lesson.steps.length) * 100)
                      )}%`,
                    }}
                  />
                </div>
              )}

              {lessonCompleted && (
                <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/35 p-2.5 flex items-start gap-2 text-xs text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">
                      {lesson.mode === 'endgame-puzzle'
                        ? '绝杀完成！'
                        : '前 10 回合演练完成！'}
                    </span>
                    <span className="text-emerald-200/80 ml-1">
                      可在下方关闭引导模式自由拆解后续变化。
                    </span>
                  </div>
                </div>
              )}

              {mistakeFeedback && (
                <div className="rounded-lg bg-rose-500/12 border border-rose-500/40 p-2.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>偏离正着：【{mistakeFeedback.attemptedNotation}】</span>
                    </div>
                    <button
                      type="button"
                      onClick={onClearMistakeFeedback}
                      className="text-[11px] text-stone-400 hover:text-stone-200 cursor-pointer"
                    >
                      收起
                    </button>
                  </div>
                  <ul className="space-y-1 text-rose-100/90 list-disc pl-4 leading-relaxed">
                    {mistakeFeedback.diagnostics.map((d, idx) => (
                      <li key={idx}>{d}</li>
                    ))}
                  </ul>
                  <div className="pt-1 text-emerald-300 font-medium border-t border-rose-500/20">
                    已用绿箭头标出推荐正着：【{mistakeFeedback.expectedNotation}】
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                {currentEntry.notation && (
                  <div className="text-xs font-semibold text-amber-300">
                    第 {currentIndex} 步 · {currentEntry.notation}
                  </div>
                )}
                <p className="text-xs text-stone-200/95 leading-relaxed">
                  {currentEntry.commentary}
                </p>
                {currentEntry.gogglesTip && (
                  <div className="pt-2 border-t border-stone-800/80 flex items-start gap-2 text-[11px] text-amber-200/85 leading-relaxed">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{currentEntry.gogglesTip}</span>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 4. 全局局势仪表盘（对局中且开关开启时显示） */}
          {inGame && showAdvancedStats && analysis && (
            <section className="rounded-xl bg-stone-900/75 border border-stone-800 p-3.5 space-y-3">
              <div className="flex items-center gap-3">
                <span className="text-xs text-red-300 font-medium whitespace-nowrap">
                  红控 {analysis.summary.redControlTotal.toFixed(1)}
                </span>
                <div className="flex-1 h-1.5 rounded-full bg-sky-500/60 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-red-600 to-rose-400 transition-all duration-300"
                    style={{ width: `${redControlPct}%` }}
                  />
                </div>
                <span className="text-xs text-sky-300 font-medium whitespace-nowrap">
                  黑控 {analysis.summary.blackControlTotal.toFixed(1)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg bg-stone-950/60 border border-stone-800/70 p-2 space-y-1">
                  <div className="flex items-center justify-between text-stone-400">
                    <span className="flex items-center gap-1">
                      <Swords className="w-3 h-3 text-rose-400" />
                      红方
                    </span>
                    <span className="font-mono">{analysis.summary.redMaterial}</span>
                  </div>
                  {analysis.summary.redDangerPieces.length === 0 &&
                  analysis.summary.redWarningPieces.length === 0 ? (
                    <div className="text-emerald-400/85">阵型稳固</div>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {analysis.summary.redDangerPieces.map((p) => (
                        <span
                          key={p.piece.id}
                          className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300"
                        >
                          {getPieceLabel(p.piece)}挂起
                        </span>
                      ))}
                      {analysis.summary.redWarningPieces.map((p) => (
                        <span
                          key={p.piece.id}
                          className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300"
                        >
                          {getPieceLabel(p.piece)}预警
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-lg bg-stone-950/60 border border-stone-800/70 p-2 space-y-1">
                  <div className="flex items-center justify-between text-stone-400">
                    <span className="flex items-center gap-1">
                      <Swords className="w-3 h-3 text-sky-400" />
                      黑方
                    </span>
                    <span className="font-mono">{analysis.summary.blackMaterial}</span>
                  </div>
                  {analysis.summary.blackDangerPieces.length === 0 &&
                  analysis.summary.blackWarningPieces.length === 0 ? (
                    <div className="text-emerald-400/85">阵型稳固</div>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {analysis.summary.blackDangerPieces.map((p) => (
                        <span
                          key={p.piece.id}
                          className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300"
                        >
                          {getPieceLabel(p.piece)}挂起
                        </span>
                      ))}
                      {analysis.summary.blackWarningPieces.map((p) => (
                        <span
                          key={p.piece.id}
                          className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300"
                        >
                          {getPieceLabel(p.piece)}预警
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 5. 可折叠着法记录（仅对局中） */}
          {inGame && (
            <section className="rounded-xl bg-stone-900/75 border border-stone-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setHistoryExpanded((v) => !v)}
                className="w-full px-3.5 py-3 flex items-center justify-between text-xs font-medium text-stone-300 hover:bg-stone-800/40 cursor-pointer transition-colors"
              >
                <span>着法记录（{Math.max(0, history.length - 1)} 步）</span>
                {historyExpanded ? (
                  <ChevronUp className="w-4 h-4 text-stone-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-stone-400" />
                )}
              </button>

              {historyExpanded && (
                <div className="px-3.5 pb-3 pt-1 border-t border-stone-800/70">
                  {history.length <= 1 ? (
                    <div className="text-xs text-stone-500 py-2 text-center">尚未落子</div>
                  ) : (
                    <div className="max-h-[168px] overflow-y-auto pr-1 grid grid-cols-2 gap-1.5 text-xs pt-1.5">
                      {history.slice(1).map((entry, idx) => {
                        const historyIdx = idx + 1;
                        const active = historyIdx === currentIndex;
                        const isRedMove = entry.lastMove?.piece.side === 'red';
                        const roundNo = Math.floor(idx / 2) + 1;
                        return (
                          <button
                            key={historyIdx}
                            type="button"
                            onClick={() => onJumpToHistory?.(historyIdx)}
                            className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between transition-colors cursor-pointer border ${
                              active
                                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 font-semibold'
                                : 'bg-stone-950/60 border-stone-800/80 text-stone-300 hover:border-stone-700'
                            }`}
                          >
                            <span className="text-[10px] text-stone-500 font-mono">
                              {isRedMove ? `${roundNo}.红` : `${roundNo}.黑`}
                            </span>
                            <span>{entry.notation}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 6. 对局与界面偏好 */}
          <section className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-stone-400">
              对局与界面偏好
            </div>

            {/* 落子音效 */}
            <button
              type="button"
              onClick={onToggleSound}
              className="w-full p-3 rounded-xl bg-stone-900/80 border border-stone-800 hover:border-stone-700 flex items-center justify-between gap-3 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2.5 text-left">
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <VolumeX className="w-4 h-4 text-stone-500 shrink-0" />
                )}
                <div>
                  <div className="text-xs font-medium text-stone-100">
                    木质落子音效
                  </div>
                  <div className="text-[11px] text-stone-400">
                    Web Audio 合成落子、吃子、将军与提示音
                  </div>
                </div>
              </div>
              <div
                className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                  soundEnabled ? 'bg-amber-500' : 'bg-stone-700'
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                    soundEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </div>
            </button>

            {/* 演练模式切换（对局中且当前局面包含棋谱时显示） */}
            {inGame && lesson.steps.length > 0 && (
              <button
                type="button"
                onClick={() => onSetGuidedMode(!isGuidedMode)}
                className="w-full p-3 rounded-xl bg-stone-900/80 border border-stone-800 hover:border-stone-700 flex items-center justify-between gap-3 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2.5 text-left">
                  <BookOpen className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-xs font-medium text-stone-100">
                      按谱演练引导模式
                    </div>
                    <div className="text-[11px] text-stone-400">
                      {isGuidedMode
                        ? '已开启：系统自动应招并对错着给出棋理诊断'
                        : '已关闭：自由拆解任意红黑变着'}
                    </div>
                  </div>
                </div>
                <div
                  className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                    isGuidedMode ? 'bg-emerald-500' : 'bg-stone-700'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                      isGuidedMode ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </div>
              </button>
            )}

            {/* 局势详细仪表盘（对局中） */}
            {inGame && (
              <button
                type="button"
                onClick={onToggleAdvancedStats}
                className="w-full p-3 rounded-xl bg-stone-900/80 border border-stone-800 hover:border-stone-700 flex items-center justify-between gap-3 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2.5 text-left">
                  <BarChart3 className="w-4 h-4 text-sky-400 shrink-0" />
                  <div>
                    <div className="text-xs font-medium text-stone-100">
                      显示全局局势仪表盘
                    </div>
                    <div className="text-[11px] text-stone-400">
                      展示红黑控制力对比条、子力估值与挂起警报摘要
                    </div>
                  </div>
                </div>
                <div
                  className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                    showAdvancedStats ? 'bg-amber-500' : 'bg-stone-700'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                      showAdvancedStats ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </div>
              </button>
            )}
          </section>

          {/* 7. 切换标准模式 / 预设布局（仅对局中） */}
          {inGame && (
            <section className="space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                切换对局布局
              </div>
              <div className="space-y-2">
                {LESSONS.map((item) => {
                  const active = item.id === lesson.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectLesson(item.id);
                        onClose();
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                        active
                          ? 'bg-amber-500/15 border-amber-400/50'
                          : 'bg-stone-900/70 border-stone-800 hover:border-stone-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-stone-100">
                          {item.title}
                        </span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded ${
                            active
                              ? 'bg-amber-400/25 text-amber-200'
                              : 'bg-stone-800 text-stone-400'
                          }`}
                        >
                          {item.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-400 mt-1 leading-relaxed">
                        {item.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* 8. 历史对局存档（本地保存最近 15 盘完赛棋局，可随时调出复盘） */}
          <section className="rounded-xl bg-stone-900/75 border border-stone-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setArchiveExpanded((v) => !v)}
              className="w-full px-3.5 py-3 flex items-center justify-between text-xs font-medium text-stone-300 hover:bg-stone-800/40 cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-2">
                <History className="w-3.5 h-3.5 text-amber-400" />
                <span>历史对局存档（{savedMatches.length} 盘）</span>
              </span>
              {archiveExpanded ? (
                <ChevronUp className="w-4 h-4 text-stone-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-stone-400" />
              )}
            </button>

            {archiveExpanded && (
              <div className="px-3.5 pb-3 pt-1 border-t border-stone-800/70 space-y-2">
                {savedMatches.length === 0 ? (
                  <div className="text-xs text-stone-500 py-2 text-center">
                    暂无完赛存档，分出胜负后会自动保存在本地
                  </div>
                ) : (
                  <div className="max-h-[220px] overflow-y-auto space-y-2 pt-1.5 pr-0.5">
                    {savedMatches.map((rec) => {
                      const winnerText =
                        rec.winner === 'red'
                          ? '红胜'
                          : rec.winner === 'black'
                            ? '黑胜'
                            : '和棋';
                      const finishText =
                        rec.finishReason === 'stalemate' ? '困毙' : '绝杀';
                      const dateStr = new Date(rec.savedAt).toLocaleString(
                        'zh-CN',
                        {
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        }
                      );
                      return (
                        <div
                          key={rec.id}
                          className="rounded-xl border border-stone-800 bg-stone-950/75 p-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-stone-100 truncate">
                              {rec.title}
                            </div>
                            <div className="text-[10px] text-stone-400 mt-0.5">
                              {finishText} · {winnerText} · {rec.moves.length} 步 ·{' '}
                              {dateStr}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onOpenSavedMatch?.(rec);
                                onClose();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/40 hover:bg-emerald-500/25 text-[11px] font-medium text-emerald-200 cursor-pointer"
                            >
                              复盘
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSavedMatch?.(rec.id)}
                              title="删除存档"
                              className="p-1.5 rounded-lg text-stone-500 hover:text-rose-300 hover:bg-stone-800 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
