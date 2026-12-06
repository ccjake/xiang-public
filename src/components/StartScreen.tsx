import { BookOpen, Bot, ChevronLeft, ChevronRight, Compass, Eye, Settings, Swords } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DIFFICULTY_PRESETS } from '../ai';
import { FEATURES } from '../config/features';
import { LESSONS } from '../data/lessons';
import type { Side } from '../engine/xiangqi';
import type { PresetDifficulty } from '../store/useAIStore';

const SHORT_TITLES: Record<string, string> = {
  'standard-opening': '标准开局',
  'zhongpao-pingfengma': '中炮对屏风马',
  'wocao-guajiao-endgame': '卧槽挂角残局',
};

const STANDARD_LESSON = LESSONS.find((l) => l.id === 'standard-opening') ?? LESSONS[0];
const PRESET_LESSONS = LESSONS.filter((l) => l.id !== 'standard-opening');
const AI_DIFFICULTY_KEYS: PresetDifficulty[] = ['beginner', 'casual', 'club', 'master'];

export type StartStep = 'menu' | 'mode' | 'ai-setup' | 'presets';

interface StartScreenProps {
  step: StartStep;
  setStep: React.Dispatch<React.SetStateAction<StartStep>>;
  unlockedSkillCount: number;
  totalSkillCount: number;
  onStartLesson: (lessonId: string) => void;
  onStartAISparring: (config: { aiSide: Side; difficulty: PresetDifficulty }) => void;
  onOpenSkillTree: () => void;
  onOpenLibrary: () => void;
  onOpenSettings: () => void;
}

export function StartScreen({
  step,
  setStep,
  unlockedSkillCount,
  totalSkillCount,
  onStartLesson,
  onStartAISparring,
  onOpenSkillTree,
  onOpenLibrary,
  onOpenSettings,
}: StartScreenProps) {
  const [playerSide, setPlayerSide] = useState<Side>('red');
  const [aiDifficulty, setAiDifficulty] = useState<PresetDifficulty>('casual');

  useEffect(() => {
    if (step === 'menu') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStep((prev) =>
          prev === 'presets' || prev === 'ai-setup' ? 'mode' : 'menu'
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step, setStep]);

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[#0c1410] text-stone-100">
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute left-1/2 top-[-10%] h-[55dvh] w-[80vw] -translate-x-1/2 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="absolute -left-8 top-16 text-emerald-700/25">
          <BambooDecoration className="h-72 w-16" />
        </div>
        <div className="absolute -right-6 bottom-10 rotate-12 text-emerald-800/30">
          <BambooDecoration className="h-80 w-16" />
        </div>
      </div>

      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-5 py-4 sm:gap-7 sm:py-6">
        <header className="space-y-3 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/30 bg-gradient-to-br from-emerald-500/20 via-amber-500/10 to-stone-950 shadow-[0_0_28px_rgba(16,185,129,0.12)]">
            <Eye className="h-7 w-7 text-amber-300" />
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-[0.22em] text-stone-50">棋理透视</h1>
            <p className="mt-2 text-sm text-emerald-100/70">看清每一着的根、力与杀机</p>
          </div>
        </header>

        {step === 'menu' && (
          <div className="flex flex-col gap-3" role="navigation" aria-label="主菜单">
            <button
              type="button"
              onClick={() => setStep('mode')}
              className="flex h-12 items-center justify-center gap-2.5 rounded-2xl bg-amber-400 text-sm font-bold tracking-wide text-stone-950 shadow-[0_10px_30px_rgba(251,191,36,0.18)] transition-colors hover:bg-amber-300 cursor-pointer"
            >
              <Swords className="h-4.5 w-4.5" />
              开始游戏
            </button>

            <button
              type="button"
              onClick={onOpenSkillTree}
              className="flex h-11 items-center justify-between rounded-2xl border border-emerald-500/35 bg-emerald-950/35 px-4 text-sm font-semibold text-emerald-100 transition-colors hover:border-emerald-400/60 hover:bg-emerald-900/40 cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Compass className="h-4 w-4 text-emerald-400" />
                武学星盘
              </span>
              <span className="rounded-full border border-emerald-500/30 bg-stone-950/75 px-2.5 py-0.5 font-mono text-[11px] text-amber-300">
                {unlockedSkillCount}/{totalSkillCount}
              </span>
            </button>

            {FEATURES.library && (
              <button
                type="button"
                onClick={onOpenLibrary}
                className="flex h-11 items-center gap-2.5 rounded-2xl border border-emerald-500/35 bg-emerald-950/35 px-4 text-sm font-semibold text-emerald-100 transition-colors hover:border-emerald-400/60 hover:bg-emerald-900/40 cursor-pointer"
              >
                <BookOpen className="h-4 w-4 text-emerald-400" />
                棋谱查询
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              className="flex h-11 items-center justify-center gap-2 rounded-2xl border border-stone-700 bg-stone-950/80 text-sm font-medium text-stone-200 transition-colors hover:border-stone-500 hover:text-amber-100 cursor-pointer"
            >
              <Settings className="h-4 w-4 text-amber-300" />
              设置
            </button>
          </div>
        )}

        {step === 'mode' && (
          <section className="space-y-3" aria-label="选择对局模式">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold tracking-[0.22em] text-emerald-200/75">
                选择对局模式
              </h2>
              <button
                type="button"
                onClick={() => setStep('menu')}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-stone-400 hover:bg-stone-900 hover:text-stone-100 cursor-pointer transition-colors"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                返回
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => onStartLesson(STANDARD_LESSON.id)}
                className="w-full rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-4 text-left transition-colors hover:border-emerald-400/70 hover:bg-emerald-500/16 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm font-bold text-stone-100">
                    <Swords className="h-4 w-4 text-amber-300" />
                    标准模式
                  </span>
                  <span className="rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[10px] font-medium text-emerald-100">
                    {STANDARD_LESSON.badge}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-stone-300/85">
                  标准完整象棋开局，自由推演双方走法，实时洞察保护网、控制热力与落点优劣。
                </p>
              </button>

              {FEATURES.ai && (
                <button
                  type="button"
                  onClick={() => setStep('ai-setup')}
                  className="w-full rounded-2xl border border-amber-400/35 bg-amber-500/8 p-4 text-left transition-colors hover:border-amber-400/70 hover:bg-amber-500/15 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-sm font-bold text-stone-100">
                      <Bot className="h-4 w-4 text-amber-300" />
                      人机陪练
                    </span>
                    <span className="flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[10px] font-medium text-amber-100">
                      AI 对弈
                      <ChevronRight className="h-3 w-3" />
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-stone-300/85">
                    接入开源 WASM 象棋引擎实时应招，可自选先后手与四档棋力陪练拆招。
                  </p>
                </button>
              )}

              <button
                type="button"
                onClick={() => setStep('presets')}
                className="w-full rounded-2xl border border-stone-700/90 bg-stone-950/75 p-4 text-left transition-colors hover:border-amber-400/50 hover:bg-stone-900/90 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm font-bold text-stone-100">
                    <BookOpen className="h-4 w-4 text-emerald-400" />
                    预设布局
                  </span>
                  <span className="flex items-center gap-1 rounded-full bg-stone-800 px-2.5 py-0.5 text-[10px] text-amber-200">
                    {PRESET_LESSONS.length} 个布局
                    <ChevronRight className="h-3 w-3" />
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-stone-400">
                  精选经典定式演练与杀法残局（含按谱引导、棋理点评与变招拆解）。
                </p>
              </button>
            </div>
          </section>
        )}

        {FEATURES.ai && step === 'ai-setup' && (
          <section className="space-y-4" aria-label="设置人机陪练">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold tracking-[0.22em] text-emerald-200/75">
                人机陪练设置
              </h2>
              <button
                type="button"
                onClick={() => setStep('mode')}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-stone-400 hover:bg-stone-900 hover:text-stone-100 cursor-pointer transition-colors"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                返回
              </button>
            </div>

            <div className="rounded-2xl border border-stone-800 bg-stone-950/80 p-4 space-y-4">
              <div className="space-y-2">
                <div className="text-[11px] font-medium text-stone-400">选择你的执方</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPlayerSide('red')}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      playerSide === 'red'
                        ? 'border-rose-400/60 bg-rose-500/15 text-rose-100'
                        : 'border-stone-800 bg-stone-900/70 text-stone-300 hover:border-stone-700'
                    }`}
                  >
                    执红先手
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayerSide('black')}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      playerSide === 'black'
                        ? 'border-sky-400/60 bg-sky-500/15 text-sky-100'
                        : 'border-stone-800 bg-stone-900/70 text-stone-300 hover:border-stone-700'
                    }`}
                  >
                    执黑后手（AI 先手）
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-medium text-stone-400">AI 棋力难度</div>
                <div className="grid grid-cols-2 gap-2">
                  {AI_DIFFICULTY_KEYS.map((key) => {
                    const preset = DIFFICULTY_PRESETS[key];
                    const active = aiDifficulty === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setAiDifficulty(key)}
                        className={`rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-amber-400/60 bg-amber-500/15 text-amber-100'
                            : 'border-stone-800 bg-stone-900/70 text-stone-300 hover:border-stone-700'
                        }`}
                      >
                        <div className="text-xs font-semibold">{preset.label}</div>
                        <div className="mt-0.5 text-[10px] leading-snug text-stone-400 line-clamp-2">
                          {preset.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  onStartAISparring({
                    aiSide: playerSide === 'red' ? 'black' : 'red',
                    difficulty: aiDifficulty,
                  })
                }
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-400 text-xs font-bold tracking-wide text-stone-950 shadow-[0_8px_24px_rgba(251,191,36,0.2)] transition-colors hover:bg-amber-300 cursor-pointer"
              >
                <Bot className="h-4 w-4" />
                开始人机对弈
              </button>
            </div>
          </section>
        )}

        {step === 'presets' && (
          <section className="space-y-3" aria-label="选择预设布局">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold tracking-[0.22em] text-emerald-200/75">
                选择预设布局
              </h2>
              <button
                type="button"
                onClick={() => setStep('mode')}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-stone-400 hover:bg-stone-900 hover:text-stone-100 cursor-pointer transition-colors"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                返回
              </button>
            </div>

            <div className="space-y-2.5">
              {PRESET_LESSONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onStartLesson(item.id)}
                  className="w-full rounded-2xl border border-stone-800 bg-stone-950/75 p-4 text-left transition-colors hover:border-amber-400/55 hover:bg-stone-900/90 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-stone-100">
                      {SHORT_TITLES[item.id] ?? item.title}
                    </span>
                    <span className="shrink-0 rounded-full bg-stone-800 px-2.5 py-0.5 text-[10px] text-amber-200">
                      {item.badge}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-stone-400">
                    {item.subtitle}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function BambooDecoration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 280" className={className} fill="currentColor">
      <rect x="26" y="8" width="12" height="264" rx="6" />
      <rect x="22" y="70" width="20" height="5" rx="2" opacity="0.7" />
      <rect x="22" y="150" width="20" height="5" rx="2" opacity="0.7" />
      <rect x="22" y="220" width="20" height="5" rx="2" opacity="0.7" />
      <path d="M38 78c28 8 36 28 24 48-18-16-28-22-24-48z" opacity="0.85" />
      <path d="M26 158c-30 10-34 32-18 50 16-18 24-26 18-50z" opacity="0.75" />
    </svg>
  );
}
