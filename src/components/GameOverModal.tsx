import { Crown, Eye, Home, RotateCcw, ShieldAlert } from 'lucide-react';
import React, { useEffect } from 'react';
import type { Side } from '../engine/xiangqi';

interface GameOverModalProps {
  open: boolean;
  status: 'checkmate' | 'stalemate';
  winner: Side;
  aiEnabled: boolean;
  aiSide: Side;
  aiDifficultyLabel?: string;
  lessonTitle: string;
  moveCount: number;
  winningNotation: string | null;
  onPlayAgain: () => void;
  onReviewBoard: () => void;
  onReturnHome: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  open,
  status,
  winner,
  aiEnabled,
  aiSide,
  aiDifficultyLabel,
  lessonTitle,
  moveCount,
  winningNotation,
  onPlayAgain,
  onReviewBoard,
  onReturnHome,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onReviewBoard();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onReviewBoard]);

  if (!open) return null;

  const isStalemate = status === 'stalemate';
  const playerLostToAI = aiEnabled && winner === aiSide;
  const playerBeatAI = aiEnabled && winner !== aiSide;
  const winnerLabel = winner === 'red' ? '红方' : '黑方';
  const finishKindLabel = isStalemate ? '困毙' : '绝杀';
  const rounds = Math.max(1, Math.ceil(moveCount / 2));

  const titleText = playerBeatAI
    ? `${finishKindLabel}获胜！`
    : playerLostToAI
      ? `遗憾落败（${finishKindLabel}）`
      : `${finishKindLabel} · ${winnerLabel}胜`;

  const subtitleText = playerBeatAI
    ? `恭喜你攻破 AI 守势，击败了「${aiDifficultyLabel ?? 'AI 陪练'}」`
    : playerLostToAI
      ? `${winnerLabel}（${aiDifficultyLabel ?? 'AI 陪练'}）完成终结，可点击复盘回顾关键转折`
      : `${winnerLabel}完成${isStalemate ? '无子可动困毙' : '致命绝杀'}，本局对弈已结束`;

  const modeBadge = aiEnabled
    ? `人机陪练 · ${aiDifficultyLabel ?? 'AI'}`
    : lessonTitle;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="对局结束结算"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onReviewBoard}
      />

      <div
        className={`relative z-10 w-full max-w-[420px] rounded-3xl border p-6 text-center space-y-5 shadow-2xl ${
          playerLostToAI
            ? 'border-rose-400/40 bg-gradient-to-b from-[#1e1214] via-[#120e10] to-[#0b0d0c]'
            : 'border-amber-400/55 bg-gradient-to-b from-[#162019] via-[#101612] to-[#0b0f0d]'
        }`}
      >
        <div
          className={`mx-auto w-14 h-14 rounded-2xl border flex items-center justify-center ${
            playerLostToAI
              ? 'border-rose-400/45 bg-rose-500/15 text-rose-300 shadow-[0_0_24px_rgba(244,63,94,0.2)]'
              : 'border-amber-300/55 bg-amber-400/15 text-amber-300 shadow-[0_0_28px_rgba(251,191,36,0.24)]'
          }`}
        >
          {playerLostToAI ? (
            <ShieldAlert className="w-7 h-7" />
          ) : (
            <Crown className="w-7 h-7" />
          )}
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full border border-stone-700/80 bg-stone-900/80 text-[11px] font-medium text-stone-300">
            <span>{modeBadge}</span>
          </div>
          <h2 className="text-2xl font-bold tracking-wide text-stone-50">
            {titleText}
          </h2>
          <p className="text-xs text-stone-300/85 leading-relaxed">
            {subtitleText}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-stone-800/90 bg-stone-950/75 p-3 text-left">
          <div>
            <div className="text-[10px] text-stone-500">总步数</div>
            <div className="mt-0.5 text-xs font-semibold text-stone-100">
              {moveCount} 步（{rounds} 回合）
            </div>
          </div>
          <div>
            <div className="text-[10px] text-stone-500">终结一着</div>
            <div className="mt-0.5 text-xs font-semibold text-amber-300 truncate">
              {winningNotation ? `【${winningNotation}】` : `${winnerLabel}制胜`}
            </div>
          </div>
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-400 text-xs font-bold tracking-wide text-stone-950 shadow-[0_8px_24px_rgba(251,191,36,0.2)] transition-colors hover:bg-amber-300 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            再来一局
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onReviewBoard}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-stone-700 bg-stone-900/90 text-xs font-medium text-stone-200 transition-colors hover:border-stone-500 hover:text-stone-50 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-emerald-400" />
              复盘棋局
            </button>

            <button
              type="button"
              onClick={onReturnHome}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-stone-800 bg-stone-950/90 text-xs font-medium text-stone-300 transition-colors hover:border-stone-700 hover:text-stone-100 cursor-pointer"
            >
              <Home className="w-3.5 h-3.5 text-stone-400" />
              返回主菜单
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
