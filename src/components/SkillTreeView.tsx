/**
 * 《棋理透视》Phase 5 — 交互式武学星盘（技能树主界面）
 *
 * 特性：
 * - 深色新水墨战术网格背景 + 星盘罗盘刻度
 * - 支持鼠标拖拽平移与滚轮/按钮缩放 + 一键居中复位
 * - SVG 动态绘制前置依赖贝塞尔连线（未达成=暗灰虚线，达成=流光金线）
 * - 四阶视觉徽章（锁链 / 可修习 / 铜 / 银 / 金）+ 飞刀匕首 / 秘奥义专属角标
 * - 点击节点弹出右侧“武学卷轴详情抽屉”
 */

import {
  Award,
  BookOpen,
  Check,
  Compass,
  Crown,
  Flame,
  Lock,
  Pencil,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Target,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, { useMemo, useRef, useState } from 'react';
import { SKILL_TREE_DEFINITIONS } from '../data/skillTreeData';
import {
  getSkillDisplayName,
  getSkillUnlockStatus,
  isSkillUnlocked,
  useSkillStore,
} from '../store/useSkillStore';
import { SkillNode, SkillUnlockStatus } from '../types/skill';

interface SkillTreeViewProps {
  onStartTutorial: (skillId: string) => void;
  onStartQuiz: (skillId: string) => void;
  onGoToFreePlayWithBounty: () => void;
}

const CANVAS_W = 1040;
const CANVAS_H = 640;

const TIER_META: Record<
  SkillUnlockStatus,
  {
    label: string;
    ringStroke: string;
    bgFill: string;
    badgeBg: string;
    textClass: string;
    glowColor: string;
  }
> = {
  locked: {
    label: '未解锁',
    ringStroke: '#44403c',
    bgFill: '#1c1917',
    badgeBg: 'bg-stone-800 text-stone-500 border-stone-700',
    textClass: 'text-stone-500',
    glowColor: 'transparent',
  },
  available: {
    label: '可修习',
    ringStroke: '#10b981',
    bgFill: '#14261f',
    badgeBg: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    textClass: 'text-emerald-200',
    glowColor: 'rgba(16, 185, 129, 0.32)',
  },
  copper: {
    label: '一阶 · 铜',
    ringStroke: '#cd7f32',
    bgFill: '#291a10',
    badgeBg: 'bg-orange-500/15 text-orange-300 border-orange-500/45',
    textClass: 'text-orange-200',
    glowColor: 'rgba(205, 127, 50, 0.42)',
  },
  silver: {
    label: '二阶 · 银',
    ringStroke: '#cbd5e1',
    bgFill: '#1e2630',
    badgeBg: 'bg-slate-400/15 text-slate-200 border-slate-300/45',
    textClass: 'text-slate-100',
    glowColor: 'rgba(203, 213, 225, 0.45)',
  },
  gold: {
    label: '三阶 · 金',
    ringStroke: '#fbbf24',
    bgFill: '#2e220b',
    badgeBg: 'bg-amber-400/20 text-amber-200 border-amber-400/60',
    textClass: 'text-amber-100',
    glowColor: 'rgba(251, 191, 36, 0.6)',
  },
};

function buildBezierEdge(
  from: { x: number; y: number },
  to: { x: number; y: number }
): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const cx1 = from.x + dx * 0.45;
  const cy1 = from.y + dy * 0.1;
  const cx2 = from.x + dx * 0.55;
  const cy2 = to.y - dy * 0.1;
  return `M ${from.x} ${from.y} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${to.x} ${to.y}`;
}

export const SkillTreeView: React.FC<SkillTreeViewProps> = ({
  onStartTutorial,
  onStartQuiz,
  onGoToFreePlayWithBounty,
}) => {
  const {
    skills,
    activeBountySkillId,
    setActiveBounty,
    setCustomSkillName,
  } = useSkillStore();

  const [selectedId, setSelectedId] = useState<string | null>('core_root');
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftCustomName, setDraftCustomName] = useState('');

  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(
    null
  );

  const selectedSkill: SkillNode | null = selectedId ? skills[selectedId] ?? null : null;
  const selectedStatus: SkillUnlockStatus = selectedId
    ? getSkillUnlockStatus(skills, selectedId)
    : 'locked';

  // 统计各阶位达成进度
  const stats = useMemo(() => {
    const all = Object.values(skills);
    return {
      total: all.length,
      copperPlus: all.filter((s) => s.tier >= 1).length,
      silverPlus: all.filter((s) => s.tier >= 2).length,
      goldCount: all.filter((s) => s.tier >= 3).length,
    };
  }, [skills]);

  // 计算全部依赖连线
  const edges = useMemo(() => {
    const list: Array<{
      id: string;
      from: SkillNode;
      to: SkillNode;
      satisfied: boolean;
    }> = [];
    for (const def of SKILL_TREE_DEFINITIONS) {
      const toNode = skills[def.id];
      if (!toNode) continue;
      for (const preId of def.prerequisites) {
        const fromNode = skills[preId];
        if (!fromNode) continue;
        list.push({
          id: `${preId}->${def.id}`,
          from: fromNode,
          to: toNode,
          satisfied: fromNode.tier >= 1,
        });
      }
    }
    return list;
  }, [skills]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // 忽略点击节点本身时的拖拽起始，保证点击精准
    if ((e.target as HTMLElement).closest('[data-skill-node="true"]')) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.08 : 0.08;
    setZoom((z) => Math.max(0.65, Math.min(1.45, Number((z + delta).toFixed(2)))));
  };

  const resetViewport = () => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
  };

  const handleSelectNode = (id: string) => {
    setSelectedId(id);
    setEditingName(false);
    setDraftCustomName(skills[id]?.customName ?? '');
  };

  const handleSaveCustomName = () => {
    if (!selectedSkill) return;
    setCustomSkillName(selectedSkill.id, draftCustomName);
    setEditingName(false);
  };

  return (
    <div className="relative flex-1 min-h-0 h-[calc(100dvh-49px)] sm:h-[calc(100dvh-57px)] flex flex-col lg:flex-row overflow-hidden bg-[#0c0a09]">
      {/* ================= 左侧：可拖拽缩放的新水墨战术星盘画布 ================= */}
      <div
        className={`relative flex-1 overflow-hidden select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onWheel={handleWheel}
      >
        {/* 顶部星盘统计浮层 */}
        <div className="absolute top-4 left-4 z-10 flex flex-wrap items-center gap-2 pointer-events-none">
          <div className="px-3.5 py-2 rounded-xl bg-stone-950/85 border border-stone-800/90 backdrop-blur-md flex items-center gap-3 text-xs shadow-lg">
            <span className="font-bold text-amber-200 tracking-wide">武学星盘</span>
            <span className="text-stone-600">|</span>
            <span className="text-orange-300">铜 {stats.copperPlus}/{stats.total}</span>
            <span className="text-slate-300">银 {stats.silverPlus}/{stats.total}</span>
            <span className="text-amber-300">金 {stats.goldCount}/{stats.total}</span>
          </div>

          {activeBountySkillId && skills[activeBountySkillId] && (
            <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/45 backdrop-blur-md flex items-center gap-2 text-xs text-amber-200 shadow-lg">
              <Target className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
              <span>
                实战悬赏：{getSkillDisplayName(skills[activeBountySkillId])}
              </span>
            </div>
          )}
        </div>

        {/* 右下角画布缩放控制条 */}
        <div className="absolute bottom-4 left-4 z-10 flex items-center gap-1.5 bg-stone-950/85 border border-stone-800/90 backdrop-blur-md p-1.5 rounded-xl shadow-lg">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.12).toFixed(2))))}
            title="缩小画布"
            className="p-1.5 rounded-lg text-stone-300 hover:bg-stone-800 hover:text-amber-300 cursor-pointer transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-[11px] font-mono text-stone-400 w-11 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.12).toFixed(2))))}
            title="放大画布"
            className="p-1.5 rounded-lg text-stone-300 hover:bg-stone-800 hover:text-amber-300 cursor-pointer transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <div className="w-px h-4 bg-stone-800 mx-0.5" />
          <button
            type="button"
            onClick={resetViewport}
            title="居中复位"
            className="p-1.5 rounded-lg text-stone-300 hover:bg-stone-800 hover:text-amber-300 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 底部操作提示 */}
        <div className="absolute bottom-4 right-4 z-10 hidden md:flex items-center gap-2 text-[11px] text-stone-500 bg-stone-950/70 px-3 py-1.5 rounded-lg border border-stone-800/70 pointer-events-none">
          <Compass className="w-3.5 h-3.5 text-stone-400" />
          <span>拖拽平移星盘 · 滚轮缩放 · 点击节点打开武学卷轴</span>
        </div>

        {/* SVG 星盘画布 */}
        <div
          className="w-full h-full flex items-center justify-center min-h-0"
          style={{
            backgroundImage:
              'radial-gradient(circle at 46% 52%, rgba(245,158,11,0.08) 0%, rgba(16,185,129,0.04) 32%, rgba(12,10,9,1) 74%)',
          }}
        >
          <svg
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            className="w-full h-full max-h-[calc(100dvh-64px)] sm:max-h-[calc(100dvh-80px)] overflow-visible"
          >
            <defs>
              {/* 水墨战术网格 */}
              <pattern
                id="inkGrid"
                width="48"
                height="48"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 48 0 L 0 0 0 48"
                  fill="none"
                  stroke="#292524"
                  strokeWidth="0.8"
                  opacity="0.55"
                />
              </pattern>

              {/* 流光金线渐变 */}
              <linearGradient id="goldFlowGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#d97706" />
                <stop offset="50%" stopColor="#fde68a" />
                <stop offset="100%" stopColor="#f59e0b" />
              </linearGradient>

              {/* 节点微光滤镜 */}
              <filter id="nodeGlow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* 底层无限网格 */}
            <rect
              x="-600"
              y="-400"
              width={CANVAS_W + 1200}
              height={CANVAS_H + 800}
              fill="url(#inkGrid)"
            />

            {/* 可平移缩放的星盘图层组 */}
            <g
              transform={`translate(${pan.x}, ${pan.y}) translate(${CANVAS_W / 2}, ${
                CANVAS_H / 2
              }) scale(${zoom}) translate(${-CANVAS_W / 2}, ${-CANVAS_H / 2})`}
            >
              {/* 水墨星轨罗盘装饰环（以心眼原点为中心） */}
              <g opacity="0.24" pointerEvents="none">
                <circle
                  cx={480}
                  cy={330}
                  r={155}
                  fill="none"
                  stroke="#78716c"
                  strokeWidth="1"
                  strokeDasharray="4 6"
                />
                <circle
                  cx={480}
                  cy={330}
                  r={295}
                  fill="none"
                  stroke="#57534e"
                  strokeWidth="1"
                  strokeDasharray="8 8"
                />
                <circle
                  cx={480}
                  cy={330}
                  r={445}
                  fill="none"
                  stroke="#44403c"
                  strokeWidth="0.8"
                  strokeDasharray="3 9"
                />
              </g>

              {/* 星系区域水墨标题 */}
              <g pointerEvents="none" opacity="0.55">
                <text
                  x={190}
                  y={90}
                  textAnchor="middle"
                  fill="#fb923c"
                  fontSize="13"
                  fontWeight="600"
                  letterSpacing="4"
                >
                  左侧星系 · 阵法与开局飞刀
                </text>
                <text
                  x={480}
                  y={525}
                  textAnchor="middle"
                  fill="#34d399"
                  fontSize="13"
                  fontWeight="600"
                  letterSpacing="4"
                >
                  中心原点 · 心眼通识
                </text>
                <text
                  x={795}
                  y={90}
                  textAnchor="middle"
                  fill="#fbbf24"
                  fontSize="13"
                  fontWeight="600"
                  letterSpacing="4"
                >
                  右侧星系 · 杀法绝学
                </text>
              </g>

              {/* 动态依赖连线层 */}
              <g id="skill-edges">
                {edges.map((edge) => {
                  const d = buildBezierEdge(edge.from.position, edge.to.position);
                  return (
                    <g key={edge.id}>
                      {edge.satisfied ? (
                        <>
                          {/* 流光金线外辉 */}
                          <path
                            d={d}
                            fill="none"
                            stroke="#f59e0b"
                            strokeWidth="6"
                            opacity="0.16"
                            strokeLinecap="round"
                          />
                          {/* 主金线 */}
                          <path
                            d={d}
                            fill="none"
                            stroke="url(#goldFlowGrad)"
                            strokeWidth="2.6"
                            strokeLinecap="round"
                          />
                          {/* 流动星光虚线 */}
                          <path
                            d={d}
                            fill="none"
                            stroke="#fef3c7"
                            strokeWidth="1.6"
                            strokeDasharray="6 18"
                            className="animate-ray-flow"
                            opacity="0.88"
                          />
                        </>
                      ) : (
                        <path
                          d={d}
                          fill="none"
                          stroke="#44403c"
                          strokeWidth="2"
                          strokeDasharray="6 6"
                          opacity="0.7"
                        />
                      )}
                    </g>
                  );
                })}
              </g>

              {/* 6 大武学星盘节点 */}
              <g id="skill-nodes">
                {SKILL_TREE_DEFINITIONS.map((def) => {
                  const node = skills[def.id];
                  if (!node) return null;
                  const status = getSkillUnlockStatus(skills, def.id);
                  const meta = TIER_META[status];
                  const isSelected = selectedId === def.id;
                  const isBounty = activeBountySkillId === def.id;
                  const radius =
                    def.id === 'core_root' || def.badgeType === 'ultimate' ? 42 : 36;
                  const displayName = getSkillDisplayName(node);

                  return (
                    <g
                      key={def.id}
                      data-skill-node="true"
                      transform={`translate(${node.position.x}, ${node.position.y})`}
                      onClick={() => handleSelectNode(def.id)}
                      className="cursor-pointer group"
                    >
                      {/* 悬赏中脉冲外环 */}
                      {isBounty && (
                        <circle
                          r={radius + 14}
                          fill="none"
                          stroke="#fbbf24"
                          strokeWidth="2.2"
                          strokeDasharray="6 4"
                          className="animate-halo-breathe"
                        />
                      )}

                      {/* 选中光环 */}
                      {isSelected && (
                        <circle
                          r={radius + 8}
                          fill={meta.glowColor}
                          stroke="#fef3c7"
                          strokeWidth="2"
                          opacity="0.85"
                        />
                      )}

                      {/* 已修习/可修习柔和辉光 */}
                      {status !== 'locked' && (
                        <circle
                          r={radius + 4}
                          fill="none"
                          stroke={meta.ringStroke}
                          strokeWidth="2"
                          opacity="0.35"
                          filter="url(#nodeGlow)"
                        />
                      )}

                      {/* 节点主体圆盘 */}
                      <circle
                        r={radius}
                        fill={meta.bgFill}
                        stroke={meta.ringStroke}
                        strokeWidth={status === 'gold' ? 3.5 : 2.6}
                      />

                      {/* 内装饰细圈 */}
                      <circle
                        r={radius - 6}
                        fill="none"
                        stroke={meta.ringStroke}
                        strokeWidth="1"
                        opacity="0.45"
                        strokeDasharray={status === 'locked' ? '3 3' : undefined}
                      />

                      {/* 节点核心汉字印记 */}
                      <text
                        y={status === 'locked' ? 2 : -1}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={status === 'locked' ? '#78716c' : '#fafaf9'}
                        fontSize={radius > 38 ? '20' : '18'}
                        fontWeight="700"
                        style={{
                          fontFamily: '"KaiTi", "STKaiti", "Songti SC", serif',
                        }}
                      >
                        {status === 'locked'
                          ? '锁'
                          : def.id === 'core_root'
                            ? '心眼'
                            : def.id === 'op_central_cannon'
                              ? '中炮'
                              : def.id === 'trap_poison_pawn'
                                ? '毒卒'
                                : def.id === 'tac_slot_horse'
                                  ? '卧槽'
                                  : def.id === 'tac_double_cannon'
                                    ? '重炮'
                                    : '马后炮'}
                      </text>

                      {/* 特殊角标：飞刀（右上红匕首胶囊）或 秘奥义（顶部金色皇冠胶囊） */}
                      {def.badgeType === 'feidao' && (
                        <g transform={`translate(${radius - 4}, ${-radius + 4})`}>
                          <rect
                            x="-22"
                            y="-10"
                            width="44"
                            height="20"
                            rx="10"
                            fill="#991b1b"
                            stroke="#fca5a5"
                            strokeWidth="1.2"
                          />
                          <text
                            y="0.5"
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill="#fef2f2"
                            fontSize="10"
                            fontWeight="700"
                          >
                            🗡飞刀
                          </text>
                        </g>
                      )}

                      {def.badgeType === 'ultimate' && (
                        <g transform={`translate(0, ${-radius - 12})`}>
                          <rect
                            x="-28"
                            y="-10"
                            width="56"
                            height="20"
                            rx="10"
                            fill="#78350f"
                            stroke="#fbbf24"
                            strokeWidth="1.4"
                          />
                          <text
                            y="0.5"
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill="#fef3c7"
                            fontSize="10"
                            fontWeight="700"
                          >
                            ✦秘奥义
                          </text>
                        </g>
                      )}

                      {/* 悬赏角标 */}
                      {isBounty && (
                        <g transform={`translate(0, ${-radius - 12})`}>
                          <rect
                            x="-26"
                            y="-10"
                            width="52"
                            height="19"
                            rx="9.5"
                            fill="#b45309"
                            stroke="#fde68a"
                            strokeWidth="1.2"
                          />
                          <text
                            y="0.5"
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill="#fffbeb"
                            fontSize="9.5"
                            fontWeight="700"
                          >
                            悬赏中
                          </text>
                        </g>
                      )}

                      {/* 节点下方：武学全名 + 阶段徽章 */}
                      <g transform={`translate(0, ${radius + 20})`}>
                        <text
                          textAnchor="middle"
                          fill={status === 'locked' ? '#78716c' : '#f5f5f4'}
                          fontSize="13"
                          fontWeight="600"
                        >
                          {displayName}
                        </text>
                        <text
                          y="17"
                          textAnchor="middle"
                          fill={meta.ringStroke}
                          fontSize="10.5"
                          fontWeight="600"
                        >
                          {meta.label}
                        </text>
                      </g>
                    </g>
                  );
                })}
              </g>
            </g>
          </svg>
        </div>
      </div>

      {/* ================= 右侧：武学卷轴详情抽屉 ================= */}
      {selectedSkill && (
        <aside className="w-full lg:w-[370px] xl:w-[400px] border-t lg:border-t-0 lg:border-l border-stone-800/90 bg-stone-950/95 backdrop-blur-md flex flex-col shrink-0 shadow-2xl">
          {/* 卷轴顶部标题 */}
          <div className="px-5 py-4 border-b border-stone-800/80 flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                    TIER_META[selectedStatus].badgeBg
                  }`}
                >
                  {TIER_META[selectedStatus].label}
                </span>
                {selectedSkill.badgeType === 'feidao' && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/40 flex items-center gap-1">
                    <Flame className="w-3 h-3" />
                    飞刀绝招
                  </span>
                )}
                {selectedSkill.badgeType === 'ultimate' && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/50 flex items-center gap-1">
                    <Crown className="w-3 h-3" />
                    双前置融合技
                  </span>
                )}
              </div>

              {editingName ? (
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="text"
                    value={draftCustomName}
                    onChange={(e) => setDraftCustomName(e.target.value)}
                    maxLength={16}
                    placeholder="输入独门招式赐名"
                    className="flex-1 px-2.5 py-1 rounded-lg bg-stone-900 border border-amber-400/60 text-sm text-amber-100 focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleSaveCustomName}
                    className="p-1.5 rounded-lg bg-amber-500/25 text-amber-200 hover:bg-amber-500/35 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-stone-100 truncate">
                    {getSkillDisplayName(selectedSkill)}
                  </h2>
                  {selectedSkill.tier === 3 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftCustomName(selectedSkill.customName ?? '');
                        setEditingName(true);
                      }}
                      title="修改独门赐名"
                      className="p-1 rounded text-amber-400/80 hover:text-amber-300 hover:bg-stone-800 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {selectedSkill.customName && (
                <div className="text-[11px] text-stone-500">
                  原招正名：{selectedSkill.name}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSelectedId(null)}
              aria-label="关闭卷轴"
              className="p-1.5 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 卷轴正文 */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {/* 棋理心法口诀 */}
            <div className="rounded-xl bg-gradient-to-br from-amber-500/10 via-stone-900 to-stone-900 border border-amber-500/25 p-3.5">
              <div className="text-[11px] text-amber-400/90 font-semibold tracking-wider mb-1">
                心法口诀
              </div>
              <p
                className="text-sm text-amber-100 font-medium leading-relaxed"
                style={{ fontFamily: '"KaiTi", "STKaiti", "Songti SC", serif' }}
              >
                “{selectedSkill.tagline}”
              </p>
            </div>

            {/* 三阶修习路线图 */}
            <div className="rounded-xl bg-stone-900/75 border border-stone-800/80 p-3.5 space-y-2.5">
              <div className="text-xs font-semibold text-stone-300">武学晋升阶位</div>
              <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                <div
                  className={`p-2 rounded-lg border ${
                    selectedSkill.tier >= 1
                      ? 'bg-orange-500/15 border-orange-500/45 text-orange-200'
                      : 'bg-stone-950/60 border-stone-800 text-stone-500'
                  }`}
                >
                  <div className="font-bold">1阶 · 铜</div>
                  <div className="text-[10px] opacity-80 mt-0.5">参悟棋理</div>
                </div>
                <div
                  className={`p-2 rounded-lg border ${
                    selectedSkill.tier >= 2
                      ? 'bg-slate-400/15 border-slate-300/45 text-slate-100'
                      : 'bg-stone-950/60 border-stone-800 text-stone-500'
                  }`}
                >
                  <div className="font-bold">2阶 · 银</div>
                  <div className="text-[10px] opacity-80 mt-0.5">变式盲测</div>
                </div>
                <div
                  className={`p-2 rounded-lg border ${
                    selectedSkill.tier >= 3
                      ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                      : 'bg-stone-950/60 border-stone-800 text-stone-500'
                  }`}
                >
                  <div className="font-bold">3阶 · 金</div>
                  <div className="text-[10px] opacity-80 mt-0.5">实战悟道</div>
                </div>
              </div>
            </div>

            {/* 棋理解析 */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-stone-300">招式要义</div>
              <p className="text-xs text-stone-400 leading-relaxed">
                {selectedSkill.description}
              </p>
            </div>

            {/* 实战悬赏触发条件说明 */}
            <div className="rounded-xl bg-stone-900/70 border border-stone-800 p-3 space-y-1 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                <Award className="w-3.5 h-3.5" />
                <span>金色大成实战条件</span>
              </div>
              <p className="text-[11px] text-stone-400 leading-relaxed">
                {selectedSkill.triggerCondition.bountyDescription}
              </p>
            </div>

            {/* 未解锁前置提示 */}
            {!isSkillUnlocked(skills, selectedSkill.id) && (
              <div className="rounded-xl bg-stone-900 border border-stone-700/80 p-3.5 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 text-stone-300 font-semibold">
                  <Lock className="w-3.5 h-3.5 text-stone-400" />
                  <span>需先点亮以下前置武学（达到 1 阶铜色）：</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedSkill.prerequisites.map((preId) => {
                    const pre = skills[preId];
                    if (!pre) return null;
                    const done = pre.tier >= 1;
                    return (
                      <button
                        key={preId}
                        type="button"
                        onClick={() => handleSelectNode(preId)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                          done
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-stone-950 border-stone-700 text-stone-300 hover:border-amber-500/50'
                        }`}
                      >
                        {done ? '✓ ' : '🔒 '}
                        {pre.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 卷轴底部三大交互按钮 */}
          <div className="p-4 border-t border-stone-800/90 bg-stone-950 space-y-2">
            {/* 1. 参悟棋理（教学模式） */}
            <button
              type="button"
              disabled={!isSkillUnlocked(skills, selectedSkill.id)}
              onClick={() => onStartTutorial(selectedSkill.id)}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-500/50 text-emerald-100 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <BookOpen className="w-4 h-4 text-emerald-300" />
              <span>
                参悟棋理（进入教学模式{selectedSkill.tier >= 1 ? ' · 已达铜阶' : ' · 升1阶铜'}）
              </span>
            </button>

            {/* 2. 变式试炼（盲测模式） */}
            <button
              type="button"
              disabled={!isSkillUnlocked(skills, selectedSkill.id)}
              onClick={() => onStartQuiz(selectedSkill.id)}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-500/20 hover:bg-slate-500/30 border border-slate-400/45 text-slate-100 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <Swords className="w-4 h-4 text-slate-300" />
              <span>
                变式试炼（{selectedSkill.quizVariants.length} 道盲测
                {selectedSkill.tier >= 2 ? ' · 已达银阶' : ' · 升2阶银'}）
              </span>
            </button>

            {/* 3. 设为实战悬赏（tier >= 1 可用） */}
            {activeBountySkillId === selectedSkill.id ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onGoToFreePlayWithBounty}
                  className="py-2.5 px-3 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/60 text-amber-100 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>前往实战</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveBounty(null)}
                  className="py-2.5 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-xs font-medium cursor-pointer transition-all"
                >
                  取消悬赏
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={selectedSkill.tier < 1}
                onClick={() => {
                  if (setActiveBounty(selectedSkill.id)) {
                    onGoToFreePlayWithBounty();
                  }
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-35 disabled:cursor-not-allowed"
              >
                {selectedSkill.tier < 1 ? (
                  <>
                    <Shield className="w-4 h-4 text-stone-400" />
                    <span>需先通关教学（1阶）方可设为实战悬赏</span>
                  </>
                ) : (
                  <>
                    <Target className="w-4 h-4 text-amber-300" />
                    <span>
                      {selectedSkill.tier === 3
                        ? '已达金色大成 · 重新设为实战悬赏'
                        : '设为实战悬赏并前往对弈（冲刺3阶金）'}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
