/**
 * 《棋理透视》Phase 5 — 实战悬赏触发全屏金色水墨庆祝弹窗
 * 「实战悟道！【技能名】晋升金色大成！」+ 自定义独门招式赐名
 */

import { Crown, Sparkles } from 'lucide-react';
import React, { useState } from 'react';
import { SkillNode } from '../types/skill';

interface BountyCelebrationModalProps {
  skill: SkillNode | null;
  triggerReason: string;
  onConfirmName: (skillId: string, customName: string) => void;
  onClose: () => void;
}

export const BountyCelebrationModal: React.FC<BountyCelebrationModalProps> = ({
  skill,
  triggerReason,
  onConfirmName,
  onClose,
}) => {
  const [customName, setCustomName] = useState(skill?.customName ?? '');

  if (!skill) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (customName.trim()) {
      onConfirmName(skill.id, customName.trim());
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="实战悟道晋升金色大成"
    >
      {/* 深邃金墨径向背景 */}
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-md"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 42%, rgba(245,158,11,0.28) 0%, rgba(120,53,15,0.18) 32%, rgba(9,7,5,0.92) 72%)',
        }}
        onClick={onClose}
      />

      {/* 金色水墨卷轴弹窗 */}
      <div className="relative z-10 w-full max-w-[460px] rounded-3xl bg-gradient-to-b from-[#23190a] via-[#15110d] to-[#0f0c09] border-2 border-amber-400/70 shadow-[0_0_80px_rgba(245,158,11,0.35)] p-7 text-center space-y-5 overflow-hidden">
        {/* 顶部星辉装饰 */}
        <div className="mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-300/30 to-amber-700/20 border border-amber-300/60 flex items-center justify-center shadow-[0_0_30px_rgba(251,191,36,0.4)]">
          <Crown className="w-8 h-8 text-amber-300" />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/45 text-[11px] font-semibold text-amber-200 tracking-widest">
            <Sparkles className="w-3.5 h-3.5" />
            <span>三阶 · 炉火纯青</span>
          </div>
          <h2
            className="text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-amber-100 via-amber-300 to-yellow-200"
            style={{ fontFamily: '"KaiTi", "STKaiti", "Songti SC", serif' }}
          >
            实战悟道！【{skill.name}】晋升金色大成！
          </h2>
          <p className="text-xs text-amber-100/85 leading-relaxed pt-1">
            {triggerReason}
          </p>
        </div>

        {/* 独门招式赐名表单 */}
        <form onSubmit={handleSubmit} className="space-y-3 pt-2 text-left">
          <label className="block text-xs font-medium text-amber-200/90">
            为此招赐予你的「独门招式名」（可选，将铭刻在武学星盘）：
          </label>
          <input
            type="text"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            maxLength={16}
            placeholder={`例如：绝命·${skill.name.split('・')[1] ?? skill.name}`}
            className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950/90 border border-amber-500/40 focus:border-amber-300 text-sm text-amber-100 placeholder:text-stone-600 focus:outline-none"
          />

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-300 cursor-pointer transition-colors"
            >
              保持原名
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-stone-950 text-xs font-bold shadow-lg cursor-pointer transition-all"
            >
              铭刻金阶大成
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
