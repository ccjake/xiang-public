/**
 * 《棋理透视》高颜值木纹/战术 UI 分层 SVG 棋盘组件 (Phase 3)
 *
 * 严格六层渲染架构：
 * 1. 底层棋盘（胡桃木边框、网格、楚河汉界、九宫斜线、兵炮位星标、上步着法框）
 * 2. 控制力场热力图图层（红控/蓝控/红蓝交织咽喉要道）
 * 3. 战术连线与射线图层（保护网绿虚线、攻击红虚线、贯穿炮架的橙红瞄准射线）
 * 4. 棋子与安全状态光环图层（绿呼吸/黄警告/红闪烁 + 平滑 60fps 移动动画）
 * 5. 棋子边缘攻防重数微标图层（遵循 0 值智能隐藏原则）
 * 6. 落点质量透视图层（安全绿点 / 绝杀金星 / 送子危险红叉）
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useEntranceBoardBitmap } from './useEntranceBoardBitmap';
import {
  BoardAnalysis,
  MoveQualityInfo,
  PieceSafetyChange,
  SafetyLevel,
  TacticalLine,
  analyzeMoveSafetyPreview,
  evaluateMoveQuality,
} from '../engine/analyzer';
import {
  BOARD_COLS,
  BOARD_ROWS,
  BoardState,
  Move,
  Piece,
  Position,
  getPieceLabel,
  posKey,
  samePos,
} from '../engine/xiangqi';
import { MistakeFeedback, TacticalLayers } from '../store/gameStore';
import { soundFX } from '../utils/sound';
import {
  activeTheme,
  type EntrancePhase,
  type SurfaceSpawnSync,
  type ThemeSurfaceHandle,
} from '../themes';
import {
  SPRITE_HALF_SVG,
  getCachedStoneSprites,
  isMobileSurfaceMode,
} from '../themes/bamboo-water/spriteCache';

const theme = activeTheme;
const ThemeSurface = theme.Surface;
const {
  pullMs: ENTRANCE_PULL_MS,
  getSpawnSchedule,
  classes: motion,
  camera,
  spawnFx,
  entranceShake: shakeOnSpawn,
  spawnImpactSound,
} = theme.entrance;

const NO_LAYERS: TacticalLayers = {
  safetyHalo: false,
  moveQuality: false,
  tacticalLines: false,
  controlHeatmap: false,
};

const INK = theme.palette.ink;
const INK_SOFT = theme.palette.inkSoft;
const HEATMAP = theme.palette.heatmap;
const SURFACE_RIPPLE = theme.interactions.surfaceRipple;

const CELL = 64;
const PAD_X = 56;
const PAD_Y = 58;
const VIEW_W = PAD_X * 2 + (BOARD_COLS - 1) * CELL; // 624
const VIEW_H = PAD_Y * 2 + (BOARD_ROWS - 1) * CELL; // 692
const PIECE_R = 25;

function PieceDisc({ isRed }: { isRed: boolean }) {
  const faceY = -1.0;
  const faceR = PIECE_R - 0.3;
  return (
    <>
      {/* 1. 棋子实体侧壁/底座厚度裙边（俯斜视角的真实木/玉厚度感） */}
      <circle
        cy={2.7}
        r={PIECE_R - 0.1}
        fill={isRed ? 'url(#redSkirtGrad)' : 'url(#blackSkirtGrad)'}
        stroke={isRed ? '#4a1b14' : '#181614'}
        strokeWidth="0.9"
      />
      {/* 2. 棋子顶面微凸圆盘 */}
      <circle
        cy={faceY}
        r={faceR}
        fill={isRed ? 'url(#redPieceGrad)' : 'url(#blackPieceGrad)'}
        stroke={isRed ? '#8f1919' : '#262320'}
        strokeWidth="1.9"
      />
      {/* 3. 外倒角斜坡光影环（左上受光高光 → 右下背光微暗） */}
      <circle
        cy={faceY}
        r={faceR - 1.1}
        fill="none"
        stroke="url(#pieceBevelRim)"
        strokeWidth="1.6"
      />
      {/* 4. 微凹内盘面（上左内暗、下右受光，塑造车旋内凹触感） */}
      <circle
        cy={faceY}
        r={PIECE_R - 4.3}
        fill="url(#pieceInnerDish)"
      />
      {/* 5. 阴刻双圈凹槽：暗影偏左上 + 亮边偏右下 + 漆色主线 */}
      <circle
        cx={-0.5}
        cy={faceY - 0.5}
        r={PIECE_R - 4.8}
        fill="none"
        stroke="#000000"
        strokeWidth="1.1"
        opacity="0.18"
      />
      <circle
        cx={0.65}
        cy={faceY + 0.65}
        r={PIECE_R - 4.8}
        fill="none"
        stroke="#ffffff"
        strokeWidth="1.1"
        opacity="0.62"
      />
      <circle
        cy={faceY}
        r={PIECE_R - 4.8}
        fill="none"
        stroke={isRed ? '#b41b1b' : '#3a3531'}
        strokeWidth="1.25"
        opacity="0.86"
      />
      {/* 6. 左上肩部细腻月牙釉光 */}
      <path
        d={`M ${-faceR * 0.68} ${faceY - faceR * 0.22} A ${faceR * 0.72} ${faceR * 0.72} 0 0 1 ${faceR * 0.28} ${faceY - faceR * 0.68}`}
        fill="none"
        stroke="#ffffff"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.48"
      />
    </>
  );
}

const PIECE_LABEL_FONT = '"KaiTi", "STKaiti", "FangSong", "Songti SC", serif';

/** 阴刻字迹与高光微凹多层字体，供实体棋子与半透明落点预演棋子复用 */
function PieceLabel({
  labelChar,
  isRed,
  className,
  style,
}: {
  labelChar: string;
  isRed: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <g className={className} style={style}>
      <text
        x="0.6"
        y="1.2"
        textAnchor="middle"
        dominantBaseline="central"
        fill="#fffdf5"
        opacity="0.62"
        fontSize="24"
        fontWeight="700"
        style={{ fontFamily: PIECE_LABEL_FONT }}
      >
        {labelChar}
      </text>
      <text
        x="-0.25"
        y="-0.3"
        textAnchor="middle"
        dominantBaseline="central"
        fill={isRed ? '#450a0a' : '#000000'}
        opacity="0.28"
        fontSize="24"
        fontWeight="700"
        style={{ fontFamily: PIECE_LABEL_FONT }}
      >
        {labelChar}
      </text>
      <text
        y="0.2"
        textAnchor="middle"
        dominantBaseline="central"
        fill={isRed ? '#a81616' : '#181614'}
        fontSize="24"
        fontWeight="700"
        style={{ fontFamily: PIECE_LABEL_FONT }}
      >
        {labelChar}
      </text>
    </g>
  );
}

const SAFETY_DOT_COLOR: Record<SafetyLevel, string> = {
  safe: '#10b981',
  warning: '#f59e0b',
  danger: '#ef4444',
  neutral: '#94a3b8',
};

/** 棋子安全光环；落点预演中发生等级变化的棋子外侧附加变化虚线标记环 */
function PieceSafetyHalo({
  level,
  previewChange,
}: {
  level: SafetyLevel;
  previewChange?: PieceSafetyChange;
}) {
  return (
    <>
      {level === 'safe' && (
        <circle
          r={PIECE_R + 5.5}
          fill="none"
          stroke="#10b981"
          strokeWidth="3.2"
          className="animate-halo-breathe"
        />
      )}

      {level === 'warning' && (
        <>
          <circle
            r={PIECE_R + 5.5}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="3.4"
            strokeDasharray="7 3"
          />
          <circle r={PIECE_R + 2.5} fill="#f59e0b" fillOpacity="0.14" />
        </>
      )}

      {level === 'danger' && (
        <>
          <circle
            r={PIECE_R + 7}
            fill="#ef4444"
            fillOpacity="0.22"
            stroke="#ef4444"
            strokeWidth="3.5"
            className="animate-halo-danger"
          />
          <circle
            r={PIECE_R + 3}
            fill="none"
            stroke="#fca5a5"
            strokeWidth="1.5"
          />
        </>
      )}

      {previewChange?.levelChanged && (
        <circle
          r={PIECE_R + 9.5}
          fill="none"
          stroke={SAFETY_DOT_COLOR[level]}
          strokeWidth="2.2"
          strokeDasharray="5 3"
          opacity="0.92"
        />
      )}
    </>
  );
}

/** 攻防重数微标（右上保护绿胶囊 / 右下威胁红胶囊；预演变化时描边高亮） */
function PieceSafetyBadges({
  protectorsCount,
  attackersCount,
  protectorsChanged = false,
  attackersChanged = false,
}: {
  protectorsCount: number;
  attackersCount: number;
  protectorsChanged?: boolean;
  attackersChanged?: boolean;
}) {
  return (
    <>
      {protectorsCount > 0 && (
        <g transform={`translate(${PIECE_R - 3}, ${-(PIECE_R - 3)})`} pointerEvents="none">
          <rect
            x="-12"
            y="-9"
            width="24"
            height="17"
            rx="8.5"
            fill="#059669"
            stroke={protectorsChanged ? '#fde047' : '#ecfdf5'}
            strokeWidth={protectorsChanged ? 1.9 : 1.4}
          />
          <text
            x="0"
            y="0.5"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#ffffff"
            fontSize="10.5"
            fontWeight="700"
          >
            🛡{protectorsCount}
          </text>
        </g>
      )}

      {attackersCount > 0 && (
        <g transform={`translate(${PIECE_R - 3}, ${PIECE_R - 3})`} pointerEvents="none">
          <rect
            x="-12"
            y="-9"
            width="24"
            height="17"
            rx="8.5"
            fill="#dc2626"
            stroke={attackersChanged ? '#fde047' : '#fef2f2'}
            strokeWidth={attackersChanged ? 1.9 : 1.4}
          />
          <text
            x="0"
            y="0.5"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#ffffff"
            fontSize="10.5"
            fontWeight="700"
          >
            ⚔{attackersCount}
          </text>
        </g>
      )}
    </>
  );
}

function renderStatusDot(level: SafetyLevel, cx: number) {
  if (level === 'neutral') {
    return (
      <circle
        cx={cx}
        cy={0}
        r={2.7}
        fill="none"
        stroke={SAFETY_DOT_COLOR.neutral}
        strokeWidth="1.3"
      />
    );
  }
  return <circle cx={cx} cy={0} r={3.1} fill={SAFETY_DOT_COLOR[level]} />;
}

/** 落点预演安全等级变化角标：直观展示 旧光环色 → 新光环色 */
function SafetyLevelDiffPill({
  before,
  after,
}: {
  before: SafetyLevel;
  after: SafetyLevel;
}) {
  return (
    <g transform={`translate(${-(PIECE_R - 4)}, ${-(PIECE_R - 4)})`} pointerEvents="none">
      <rect
        x="-15"
        y="-7.5"
        width="30"
        height="15"
        rx="7.5"
        fill="#0f172a"
        fillOpacity="0.9"
        stroke={SAFETY_DOT_COLOR[after]}
        strokeWidth="1.2"
      />
      {renderStatusDot(before, -7.5)}
      <path
        d="M -2.2 0 H 2.2 M 0.4 -2.2 L 2.5 0 L 0.4 2.2"
        fill="none"
        stroke="#e2e8f0"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {renderStatusDot(after, 7.5)}
    </g>
  );
}

/** 盘面（3D 水面所在区域）：SVG 中 x/y 16 起、圆角 10 */
const SURFACE_INSET = 16;
const SURFACE_RADIUS = 10;

function roundedRectPath(x: number, y: number, w: number, h: number, r: number) {
  return `M ${x + r} ${y} H ${x + w - r} A ${r} ${r} 0 0 1 ${x + w} ${y + r} V ${y + h - r} A ${r} ${r} 0 0 1 ${x + w - r} ${y + h} H ${x + r} A ${r} ${r} 0 0 1 ${x} ${y + h - r} V ${y + r} A ${r} ${r} 0 0 1 ${x + r} ${y} Z`;
}

const RIM_PATH = `${roundedRectPath(0, 0, VIEW_W, VIEW_H, 18)} ${roundedRectPath(
  SURFACE_INSET,
  SURFACE_INSET,
  VIEW_W - SURFACE_INSET * 2,
  VIEW_H - SURFACE_INSET * 2,
  SURFACE_RADIUS
)}`;

const SURFACE_BOX_STYLE: React.CSSProperties = {
  left: `${(SURFACE_INSET / VIEW_W) * 100}%`,
  top: `${(SURFACE_INSET / VIEW_H) * 100}%`,
  width: `${((VIEW_W - SURFACE_INSET * 2) / VIEW_W) * 100}%`,
  height: `${((VIEW_H - SURFACE_INSET * 2) / VIEW_H) * 100}%`,
  borderRadius: `${(SURFACE_RADIUS / (VIEW_W - SURFACE_INSET * 2)) * 100}% / ${
    (SURFACE_RADIUS / (VIEW_H - SURFACE_INSET * 2)) * 100
  }%`,
};

const toX = (col: number) => PAD_X + col * CELL;
const toY = (row: number) => PAD_Y + row * CELL;

const RED_FILES = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
const BLACK_FILES = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** 兵/卒位及炮位标准星标坐标 */
const STAR_POSITIONS: ReadonlyArray<readonly [number, number]> = [
  [2, 1],
  [2, 7],
  [7, 1],
  [7, 7],
  [3, 0],
  [3, 2],
  [3, 4],
  [3, 6],
  [3, 8],
  [6, 0],
  [6, 2],
  [6, 4],
  [6, 6],
  [6, 8],
];

export interface ReviewArrow {
  from: Position;
  to: Position;
  kind: 'played-mistake' | 'engine-best' | 'only-move';
}

interface BoardProps {
  state: BoardState;
  analysis: BoardAnalysis;
  layers: TacticalLayers;
  selectedPos: Position | null;
  hoveredPos: Position | null;
  lastMove: Move | null;
  mistakeFeedback: MistakeFeedback | null;
  /** 可选：教学模式引导箭头（直接高亮推荐走法） */
  guidedArrow?: { from: Position; to: Position } | null;
  /** 可选：复盘对比箭头（实战失误红箭头 + 引擎推荐正着绿箭头） */
  reviewArrows?: ReviewArrow[];
  /** 可选：L3 棋理诊断标出的问题棋子高亮环 */
  reviewHighlights?: Position[];
  isAutoPlaying: boolean;
  onSelectPos: (pos: Position | null) => void;
  onHoverPos: (pos: Position | null) => void;
  onAttemptMove: (from: Position, to: Position) => void;
  onHoverMoveQuality?: (info: MoveQualityInfo | null) => void;
  /** 入场动画阶段：竹叶落水 → 拉远成盘 → 棋子出场 → 可对局 */
  entrancePhase?: EntrancePhase;
}

/** 绘制单个交叉点的传统 L 形星标 */
function renderStarMarker(row: number, col: number) {
  const cx = toX(col);
  const cy = toY(row);
  const gap = 5;
  const len = 9;
  const segments: string[] = [];

  if (col > 0) {
    // 左上、左下
    segments.push(`M ${cx - gap - len} ${cy - gap} H ${cx - gap} V ${cy - gap - len}`);
    segments.push(`M ${cx - gap - len} ${cy + gap} H ${cx - gap} V ${cy + gap + len}`);
  }
  if (col < BOARD_COLS - 1) {
    // 右上、右下
    segments.push(`M ${cx + gap + len} ${cy - gap} H ${cx + gap} V ${cy - gap - len}`);
    segments.push(`M ${cx + gap + len} ${cy + gap} H ${cx + gap} V ${cy + gap + len}`);
  }

  return (
    <path
      key={`star-${row}-${col}`}
      d={segments.join(' ')}
      fill="none"
      stroke={INK}
      strokeWidth={1.4}
      strokeLinecap="square"
      opacity={0.78}
    />
  );
}

/** 缩短线段两端使其优雅停在棋子圆周边缘，不遮挡汉字 */
function shortenSegment(from: Position, to: Position, startTrim: number, endTrim: number) {
  const x1 = toX(from.col);
  const y1 = toY(from.row);
  const x2 = toX(to.col);
  const y2 = toY(to.row);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < startTrim + endTrim + 2) {
    return { x1, y1, x2, y2 };
  }
  const ux = dx / dist;
  const uy = dy / dist;
  return {
    x1: x1 + ux * startTrim,
    y1: y1 + uy * startTrim,
    x2: x2 - ux * endTrim,
    y2: y2 - uy * endTrim,
  };
}

export const Board: React.FC<BoardProps> = ({
  state,
  analysis,
  layers: layersProp,
  selectedPos,
  hoveredPos,
  lastMove,
  mistakeFeedback,
  guidedArrow,
  reviewArrows,
  reviewHighlights,
  isAutoPlaying,
  onSelectPos,
  onHoverPos,
  onAttemptMove,
  onHoverMoveQuality,
  entrancePhase = 'done',
}) => {
  const intro = entrancePhase !== 'done';
  const layers = intro ? NO_LAYERS : layersProp;
  const surfaceSpawn = theme.entrance.spawnRenderer === 'surface';
  const isMobileSurface = useMemo(() => isMobileSurfaceMode(), []);

  const spawnSchedule = useMemo(() => getSpawnSchedule(state.grid), [state.grid]);
  const [water3d, setWater3d] = useState(true);
  const mobileFastPath = surfaceSpawn && water3d && isMobileSurface;
  const [svgHandoff, setSvgHandoff] = useState(false);
  const [bakedSprites, setBakedSprites] = useState<Record<string, string> | null>(() =>
    getCachedStoneSprites()
  );
  const surfaceApiRef = useRef<ThemeSurfaceHandle | null>(null);
  const gridMaskCirclesRef = useRef<Map<string, SVGCircleElement>>(new Map());
  const gridMaskRadiiRef = useRef<Map<string, number>>(new Map());

  const handleSpawnSync = useCallback((sync: SurfaceSpawnSync) => {
    const circles = gridMaskCirclesRef.current;
    if (circles.size === 0) return;
    const radii = gridMaskRadiiRef.current;
    const maxR = PIECE_R + 0.5;
    for (const [id, el] of circles.entries()) {
      const ratio = sync.perPieceRatio?.[id] ?? sync.emergeRatio;
      const nextR = maxR * Math.min(1, Math.max(0, ratio));
      const prevR = radii.get(id) ?? -1;
      if (Math.abs(nextR - prevR) < 0.4 && nextR !== 0 && nextR !== maxR) continue;
      radii.set(id, nextR);
      el.setAttribute('r', nextR.toFixed(1));
    }
  }, []);

  // 汇总当前棋盘所有存活棋子并按稳定 piece.id 排序，确保 React key 稳定从而支持 CSS 平滑移动动画
  const piecesOnBoard = useMemo(() => {
    const list: Array<{ piece: Piece; pos: Position }> = [];
    for (let row = 0; row < BOARD_ROWS; row++) {
      for (let col = 0; col < BOARD_COLS; col++) {
        const piece = state.grid[row][col];
        if (piece) {
          list.push({ piece, pos: { row, col } });
        }
      }
    }
    list.sort((a, b) => a.piece.id.localeCompare(b.piece.id));
    return list;
  }, [state.grid]);

  const surfacePieces = useMemo(() => {
    if (!surfaceSpawn) return undefined;
    return piecesOnBoard.map(({ piece, pos }) => ({
      id: piece.id,
      side: piece.side,
      label: getPieceLabel(piece),
      svgX: toX(pos.col),
      svgY: toY(pos.row),
      heavy: spawnSchedule.slots[piece.id]?.heavy ?? false,
    }));
  }, [surfaceSpawn, piecesOnBoard, spawnSchedule]);

  // surface 出场：桌面端待 3D 石子收干后淡入交接；移动端水位退至石顶时即柔滑浮现 2D 河石；WebGL 不可用则从 spawn 起直接淡入。
  useEffect(() => {
    if (entrancePhase !== 'spawn' || !surfaceSpawn || !water3d) {
      setSvgHandoff(entrancePhase === 'spawn' && surfaceSpawn && !water3d);
      return;
    }
    setSvgHandoff(false);
    const delayMs = mobileFastPath ? spawnSchedule.emergeAtMs : spawnSchedule.handoffAtMs;
    const timer = window.setTimeout(() => setSvgHandoff(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [entrancePhase, surfaceSpawn, water3d, mobileFastPath, spawnSchedule.emergeAtMs, spawnSchedule.handoffAtMs]);

  const piecesVisible =
    entrancePhase === 'done' ||
    (entrancePhase === 'spawn' && (!surfaceSpawn || !water3d || svgHandoff));
  const surfaceHandoff =
    entrancePhase === 'spawn' && surfaceSpawn && (!water3d || svgHandoff);

  // 桌面额外推近按常规宽屏构图计算。超宽屏只再放大到水面本身铺满视口。
  const wrapRef = useRef<HTMLDivElement>(null);
  const [zoomTransform, setZoomTransform] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (entrancePhase !== 'fall' || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const coverBoost = isMobileSurface ? 1.1 : camera.fallCoverBoost;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const framingWidth = isMobileSurface ? viewportWidth : Math.min(viewportWidth, viewportHeight * 16 / 9);
    const framedScale = Math.max(framingWidth / rect.width, viewportHeight / rect.height) * coverBoost;
    const surfaceWidth = rect.width * (VIEW_W - 2 * SURFACE_INSET) / VIEW_W;
    const scale = Math.max(framedScale, (viewportWidth + 2) / surfaceWidth);
    const dx = window.innerWidth / 2 - (rect.left + rect.width / 2);
    const dy = window.innerHeight / 2 - (rect.top + rect.height / 2);
    setZoomTransform(`translate3d(${dx}px, ${dy}px, 0) scale(${scale})`);
  }, [isMobileSurface, entrancePhase, camera.fallCoverBoost]);

  useEffect(() => {
    if (entrancePhase !== 'spawn') return;
    const timers: number[] = [];

    if (spawnImpactSound) {
      for (const { at, heavy } of spawnSchedule.impacts) {
        timers.push(window.setTimeout(() => soundFX.playSpawnImpact(heavy), at));
      }
    }

    // 非 surface 模式才在 SVG 登场时激起水波；surface 模式的退水微澜由 3D 水面内部自然驱动，避免满盘假波纹
    if (!surfaceSpawn) {
      for (const { piece, pos } of piecesOnBoard) {
        const slot = spawnSchedule.slots[piece.id];
        if (!slot) continue;
        const x = toX(pos.col);
        const y = toY(pos.row);
        const strength = slot.heavy ? 0.52 : 0.4;
        timers.push(
          window.setTimeout(() => {
            surfaceApiRef.current?.rippleAt(x, y, strength);
          }, slot.delay + slot.impact)
        );
      }
    }

    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [entrancePhase, spawnSchedule, piecesOnBoard, spawnImpactSound, surfaceSpawn]);

  // 对局落子：按主题 interactions.surfaceRipple 激起离位、滑行尾波与落定水波
  const lastMoveKey = lastMove
    ? `${lastMove.from.row},${lastMove.from.col}-${lastMove.to.row},${lastMove.to.col}`
    : null;
  useEffect(() => {
    if (entrancePhase !== 'done' || !lastMove || !SURFACE_RIPPLE.enabled) return;
    const fromX = toX(lastMove.from.col);
    const fromY = toY(lastMove.from.row);
    const toXPos = toX(lastMove.to.col);
    const toYPos = toY(lastMove.to.row);
    if (surfaceApiRef.current?.moveRipple) {
      surfaceApiRef.current.moveRipple(fromX, fromY, toXPos, toYPos, {
        captured: lastMove.captured !== null,
        config: SURFACE_RIPPLE,
      });
    } else {
      const boost = lastMove.captured ? SURFACE_RIPPLE.captureBoost : 1;
      surfaceApiRef.current?.rippleAt(
        toXPos,
        toYPos,
        SURFACE_RIPPLE.moveToStrength * boost
      );
      if (SURFACE_RIPPLE.moveFromStrength > 0) {
        surfaceApiRef.current?.rippleAt(
          fromX,
          fromY,
          SURFACE_RIPPLE.moveFromStrength
        );
      }
    }
  }, [entrancePhase, lastMove, lastMoveKey]);

  const handleBoardPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (intro || !SURFACE_RIPPLE.enabled || SURFACE_RIPPLE.clickStrength <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * VIEW_W;
    const svgY = ((e.clientY - rect.top) / rect.height) * VIEW_H;
    if (
      svgX >= SURFACE_INSET &&
      svgX <= VIEW_W - SURFACE_INSET &&
      svgY >= SURFACE_INSET &&
      svgY <= VIEW_H - SURFACE_INSET
    ) {
      const jitter = SURFACE_RIPPLE.clickSizeJitter ?? 0;
      const delta = jitter > 0 ? (Math.random() * 2 - 1) * jitter : 0;
      const strength = SURFACE_RIPPLE.clickStrength * (1 + delta * 0.75);
      const scale = 1 + delta;
      surfaceApiRef.current?.rippleAt(svgX, svgY, strength, scale);
    }
  };

  // 全程保持稳定 3D 合成层（translate3d + backfaceVisibility: hidden），绝不切回 transform: none 或中途增删 willChange
  const zoomSurface = surfaceSpawn && water3d;
  const boardBitmap = useEntranceBoardBitmap(
    zoomSurface && entrancePhase === 'fall', zoomSurface && entrancePhase === 'pull',
    VIEW_W, VIEW_H, ENTRANCE_PULL_MS
  );
  const bitmapPull = zoomSurface && entrancePhase === 'pull' && boardBitmap.ready;
  const wrapStyle: React.CSSProperties =
    entrancePhase === 'fall' && zoomTransform
      ? {
          transform: zoomTransform,
          transformOrigin: 'center',
          transition: 'none',
          backfaceVisibility: 'hidden',
          WebkitBackfaceVisibility: 'hidden',
        }
      : {
          transform: 'translate3d(0, 0, 0) scale(1)',
          transformOrigin: 'center',
          transition:
            entrancePhase === 'pull'
              ? `transform ${ENTRANCE_PULL_MS}ms ${camera.pullEasing}`
              : 'none',
          backfaceVisibility: 'hidden',
          WebkitBackfaceVisibility: 'hidden',
        };

  // 当前用于透视落点的焦点棋子：优先选中棋子，其次悬停棋子
  const activeFocusPos = selectedPos ?? hoveredPos;

  // 若有选中棋子，计算其严格合法落点（仅允许当前行棋方实际落子）；悬停时可预览双方任意棋子的落点质量
  const activeMoveQualities = useMemo<Record<string, MoveQualityInfo>>(() => {
    if (!activeFocusPos) return {};
    const piece = state.grid[activeFocusPos.row]?.[activeFocusPos.col];
    if (!piece) return {};
    const enforceTurn = selectedPos !== null;
    return evaluateMoveQuality(state, activeFocusPos, enforceTurn);
  }, [state, activeFocusPos, selectedPos]);

  // 选中棋子并悬停合法落点时，实时推演半透明预演棋子与受影响棋子的安全光环变化
  const [previewDestPos, setPreviewDestPos] = useState<Position | null>(null);

  useEffect(() => {
    setPreviewDestPos(null);
  }, [selectedPos, state]);

  const movePreview = useMemo(() => {
    if (intro || isAutoPlaying || !selectedPos || !previewDestPos) return null;
    if (!activeMoveQualities[posKey(previewDestPos)]) return null;
    return analyzeMoveSafetyPreview(state, analysis, selectedPos, previewDestPos);
  }, [intro, isAutoPlaying, selectedPos, previewDestPos, activeMoveQualities, state, analysis]);

  const handleCellMouseEnter = (row: number, col: number) => {
    if (!intro && !isAutoPlaying && selectedPos && activeMoveQualities[posKey({ row, col })]) {
      setPreviewDestPos({ row, col });
    } else {
      setPreviewDestPos(null);
    }
  };

  const handleCellMouseLeave = (row: number, col: number) => {
    setPreviewDestPos((prev) =>
      prev && prev.row === row && prev.col === col ? null : prev
    );
  };

  const handleIntersectionClick = (row: number, col: number) => {
    if (isAutoPlaying || intro) return;
    const clickedPos: Position = { row, col };
    const clickedPiece = state.grid[row][col];

    if (selectedPos) {
      // 点击同一颗棋子 -> 取消选中
      if (samePos(selectedPos, clickedPos)) {
        onSelectPos(null);
        return;
      }

      // 点击另一颗己方棋子 -> 切换选中
      if (clickedPiece && clickedPiece.side === state.turn) {
        onSelectPos(clickedPos);
        return;
      }

      // 尝试落子到目标位置
      if (activeMoveQualities[posKey(clickedPos)]) {
        setPreviewDestPos(null);
        onAttemptMove(selectedPos, clickedPos);
        return;
      }

      // 点击其他无效空白处 -> 取消选中
      onSelectPos(null);
      return;
    }

    // 未选中状态：点击当前行棋方棋子 -> 选中
    if (clickedPiece && clickedPiece.side === state.turn) {
      onSelectPos(clickedPos);
    }
  };

  // 辅助判断某条战术连线是否与当前焦点棋子相关
  const isLineHighlighted = (line: TacticalLine): boolean => {
    if (!activeFocusPos) return true;
    return (
      samePos(line.from, activeFocusPos) ||
      samePos(line.to, activeFocusPos) ||
      (line.mount !== undefined && samePos(line.mount, activeFocusPos))
    );
  };

  return (
    <div
      ref={wrapRef}
      className="relative z-10 w-full max-w-[630px] mx-auto select-none"
      style={zoomSurface ? undefined : wrapStyle}
    >
      <div
        className={`relative ${
          entrancePhase === 'spawn' && shakeOnSpawn ? motion.entranceShake : ''
        }`}
        style={
          entrancePhase === 'spawn' && shakeOnSpawn
            ? { animationDelay: `${spawnSchedule.kingImpact}ms` }
            : undefined
        }
      >
      {ThemeSurface && water3d && (
        <ThemeSurface
          phase={entrancePhase}
          pieces={surfacePieces}
          apiRef={surfaceApiRef}
          onSpawnSync={handleSpawnSync}
          onSpritesBaked={setBakedSprites}
          onUnavailable={() => setWater3d(false)}
          className={`absolute pointer-events-none ${
            surfaceSpawn && water3d ? '' : motion.fade
          }`}
          style={{
            ...SURFACE_BOX_STYLE,
            // 入场与落定均保持与主题一致的盘面亮度，不因透明度下沉而发暗跳变
            opacity:
              intro && surfaceSpawn && water3d
                ? 1
                : entrancePhase === 'fall'
                  ? 1
                  : theme.palette.settledSurfaceOpacity,
            transition:
              entrancePhase === 'done'
                ? 'opacity 0.4s ease'
                : surfaceSpawn && water3d
                  ? 'none'
                  : undefined,
            ...(zoomSurface ? wrapStyle : {}),
          }}
        />
      )}
      {zoomSurface && (entrancePhase === 'fall' || entrancePhase === 'pull') && (
        <canvas
          ref={boardBitmap.canvasRef}
          aria-hidden
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{
            ...wrapStyle,
            visibility: bitmapPull ? 'visible' : 'hidden',
          }}
        />
      )}
      <svg
        ref={boardBitmap.svgRef}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="relative block w-full h-auto touch-none sm:shadow-[0_22px_45px_rgba(0,0,0,0.55)] rounded-2xl"
        style={zoomSurface ? {
          ...wrapStyle,
          opacity: entrancePhase === 'fall' || bitmapPull ? 0 : 1,
        } : undefined}
        role="img"
        aria-label="中国象棋战术透视棋盘"
        onPointerDown={handleBoardPointerDown}
        onMouseLeave={() => setPreviewDestPos(null)}
      >
        <defs>
          {/* 主题边框 */}
          <linearGradient id="jadeRimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={theme.palette.rimStops[0]} stopOpacity="0.92" />
            <stop offset="50%" stopColor={theme.palette.rimStops[1]} stopOpacity="0.88" />
            <stop offset="100%" stopColor={theme.palette.rimStops[2]} stopOpacity="0.95" />
          </linearGradient>

          {/* 主题盘面兜底渐变 */}
          <linearGradient id="waterSurfaceGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={theme.palette.surfaceFallbackStops[0]} />
            <stop offset="45%" stopColor={theme.palette.surfaceFallbackStops[1]} />
            <stop offset="100%" stopColor={theme.palette.surfaceFallbackStops[2]} />
          </linearGradient>

          {/* 玻璃高光与斜向玉釉反光带 */}
          <linearGradient id="glassSheenGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.46" />
            <stop offset="28%" stopColor="#e8fff4" stopOpacity="0.16" />
            <stop offset="50%" stopColor="#ffffff" stopOpacity="0.02" />
            <stop offset="78%" stopColor="#ffffff" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#d4f7e6" stopOpacity="0.22" />
          </linearGradient>
          <linearGradient id="glassBandGrad" x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="30%" stopColor="#ffffff" stopOpacity="0.14" />
            <stop offset="44%" stopColor="#f0fff8" stopOpacity="0.05" />
            <stop offset="60%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          <clipPath id="boardSurfaceClip">
            <rect x="16" y="16" width={VIEW_W - 32} height={VIEW_H - 32} rx="10" />
          </clipPath>

          {/* 3D 石子破水阶段遮罩（仅桌面 3D 石子模式挂载；移动端无 3D 石子无需动态 SVG mask，消除闪屏与重绘） */}
          {entrancePhase === 'spawn' && surfaceSpawn && water3d && !mobileFastPath && (
            <mask id="boardGridStoneMask">
              <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="#ffffff" />
              {piecesOnBoard.map(({ piece, pos }) => (
                <circle
                  key={`mask-${piece.id}`}
                  ref={(el) => {
                    if (el) {
                      gridMaskCirclesRef.current.set(piece.id, el);
                    } else {
                      gridMaskCirclesRef.current.delete(piece.id);
                      gridMaskRadiiRef.current.delete(piece.id);
                    }
                  }}
                  cx={toX(pos.col)}
                  cy={toY(pos.row)}
                  r={0}
                  fill="#000000"
                />
              ))}
            </mask>
          )}

          {/* WebGL 不可用时的兜底：配色 a（红方暖米白河石、黑方冷灰白河石） */}
          <radialGradient id="redPieceGrad" cx="31%" cy="24%" r="76%">
            <stop offset="0%" stopColor="#f5efe2" />
            <stop offset="48%" stopColor="#ebe0cc" />
            <stop offset="82%" stopColor="#d4c3a4" />
            <stop offset="100%" stopColor="#b8a282" />
          </radialGradient>

          <radialGradient id="blackPieceGrad" cx="31%" cy="24%" r="76%">
            <stop offset="0%" stopColor="#eaeeea" />
            <stop offset="48%" stopColor="#d4d9d3" />
            <stop offset="82%" stopColor="#b8c0b8" />
            <stop offset="100%" stopColor="#949d96" />
          </radialGradient>

          {/* 棋子实体侧壁厚度渐变（左亮右暗 + 底部微弱环境反光） */}
          <linearGradient id="redSkirtGrad" x1="0%" y1="0%" x2="100%" y2="85%">
            <stop offset="0%" stopColor="#cbb898" />
            <stop offset="45%" stopColor="#9e8a6b" />
            <stop offset="82%" stopColor="#726149" />
            <stop offset="100%" stopColor="#8a775d" />
          </linearGradient>
          <linearGradient id="blackSkirtGrad" x1="0%" y1="0%" x2="100%" y2="85%">
            <stop offset="0%" stopColor="#b2bab3" />
            <stop offset="45%" stopColor="#7f8881" />
            <stop offset="82%" stopColor="#565e58" />
            <stop offset="100%" stopColor="#6c756e" />
          </linearGradient>

          {/* 顶面外缘倒角光影环 */}
          <linearGradient id="pieceBevelRim" x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.88" />
            <stop offset="45%" stopColor="#ffffff" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#4a2e14" stopOpacity="0.45" />
          </linearGradient>

          {/* 内凹盘面微光影 */}
          <linearGradient id="pieceInnerDish" x1="15%" y1="15%" x2="85%" y2="85%">
            <stop offset="0%" stopColor="#5a3b1a" stopOpacity="0.11" />
            <stop offset="48%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.22" />
          </linearGradient>

          {/* 热力图三色径向渐变（由当前主题 palette.heatmap 决定） */}
          {(
            [
              ['heatRed', HEATMAP.red],
              ['heatBlue', HEATMAP.black],
              ['heatContested', HEATMAP.contested],
            ] as const
          ).map(([gradId, spec]) => (
            <radialGradient key={gradId} id={gradId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={spec.colors[0]} stopOpacity={spec.opacities[0]} />
              <stop offset="58%" stopColor={spec.colors[1]} stopOpacity={spec.opacities[1]} />
              <stop offset="100%" stopColor={spec.colors[2]} stopOpacity={0} />
            </radialGradient>
          ))}

          {/* 棋子多层立体落影（主方向投影 + 紧贴底座的接触环境光遮蔽） */}
          <filter id="pieceShadow" x="-35%" y="-30%" width="175%" height="175%">
            <feDropShadow dx="1.6" dy="4.2" stdDeviation="2.8" floodColor="#0d1b14" floodOpacity="0.52" />
            <feDropShadow dx="0.4" dy="1.3" stdDeviation="0.85" floodColor="#1c0f06" floodOpacity="0.4" />
          </filter>

          {/* 箭头标记：绿（保护）、红（攻击）、橙（炮架射线）、翠绿（正着引导） */}
          <marker id="arrowProtect" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#10b981" />
          </marker>
          <marker id="arrowAttack" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
            <path d="M 0 1 L 9.5 5 L 0 9 z" fill="#ef4444" />
          </marker>
          <marker id="arrowCannon" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 9.5 5 L 0 9 z" fill="#f97316" />
          </marker>
          <marker id="arrowHint" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto-start-reverse">
            <path d="M 0 1 L 9.5 5 L 0 9 z" fill="#10b981" />
          </marker>
          <marker id="arrowReviewMistake" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
            <path d="M 0 1 L 9.5 5 L 0 9 z" fill="#f43f5e" />
          </marker>
          <marker id="arrowReviewBest" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 9.5 5 L 0 9 z" fill="#10b981" />
          </marker>
          <marker id="arrowReviewOnlyMove" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 9.5 5 L 0 9 z" fill="#fbbf24" />
          </marker>
        </defs>

        {/* ================= LAYER 1: 底层竹叶水面棋盘 ================= */}
        <g id="layer-board-base">
          {/* 竹青玉外框（镂空盘面，露出下方 3D 水面） */}
          <path
            d={RIM_PATH}
            fillRule="evenodd"
            fill="url(#jadeRimGrad)"
            className={motion.fade}
            style={{ opacity: entrancePhase === 'fall' ? 0 : 1 }}
          />

          <g clipPath="url(#boardSurfaceClip)">
            {/* WebGL 不可用时的静态水面 */}
            {!water3d && (
              <rect
                x="16"
                y="16"
                width={VIEW_W - 32}
                height={VIEW_H - 32}
                fill="url(#waterSurfaceGrad)"
                opacity={0.85}
              />
            )}

            <rect
              x="16"
              y="16"
              width={VIEW_W - 32}
              height={VIEW_H - 32}
              fill="url(#glassSheenGrad)"
              className={motion.fade}
              style={{ opacity: entrancePhase === 'fall' ? 0 : 1 }}
            />

            <rect
              x="16"
              y="16"
              width={VIEW_W - 32}
              height={VIEW_H - 32}
              fill="url(#glassBandGrad)"
              className={motion.fade}
              style={{ opacity: entrancePhase === 'fall' ? 0 : 1 }}
            />
          </g>

          <rect
            x="16.5"
            y="16.5"
            width={VIEW_W - 33}
            height={VIEW_H - 33}
            rx="10"
            fill="none"
            stroke="#e8fff2"
            strokeOpacity="0.76"
            strokeWidth="1.4"
            className={motion.fade}
            style={{ opacity: entrancePhase === 'fall' ? 0 : 1 }}
          />

          <g
            data-entrance-grid=""
            mask={
              entrancePhase === 'spawn' && surfaceSpawn && water3d && !mobileFastPath
                ? 'url(#boardGridStoneMask)'
                : undefined
            }
            className={
              bitmapPull
                ? undefined
                : entrancePhase === 'fall'
                  ? motion.gridHidden
                  : entrancePhase === 'pull'
                    ? motion.gridDraw
                    : undefined
            }
          >
          {/* 棋盘传统外双框 */}
          <rect
            x={toX(0) - 6}
            y={toY(0) - 6}
            width={(BOARD_COLS - 1) * CELL + 12}
            height={(BOARD_ROWS - 1) * CELL + 12}
            fill="none"
            stroke={INK}
            strokeWidth="2.4"
          />

          {/* 10 条横线 */}
          {Array.from({ length: BOARD_ROWS }, (_, row) => (
            <line
              key={`h-${row}`}
              x1={toX(0)}
              y1={toY(row)}
              x2={toX(BOARD_COLS - 1)}
              y2={toY(row)}
              stroke={INK}
              strokeWidth={row === 0 || row === BOARD_ROWS - 1 ? 1.8 : 1.25}
            />
          ))}

          {/* 9 条纵线（中 7 列在楚河汉界断开） */}
          {Array.from({ length: BOARD_COLS }, (_, col) => {
            const x = toX(col);
            if (col === 0 || col === BOARD_COLS - 1) {
              return (
                <line
                  key={`v-${col}`}
                  x1={x}
                  y1={toY(0)}
                  x2={x}
                  y2={toY(BOARD_ROWS - 1)}
                  stroke={INK}
                  strokeWidth={1.8}
                />
              );
            }
            return (
              <g key={`v-${col}`}>
                <line x1={x} y1={toY(0)} x2={x} y2={toY(4)} stroke={INK} strokeWidth={1.25} />
                <line x1={x} y1={toY(5)} x2={x} y2={toY(9)} stroke={INK} strokeWidth={1.25} />
              </g>
            );
          })}

          {/* 黑方九宫斜线 */}
          <line x1={toX(3)} y1={toY(0)} x2={toX(5)} y2={toY(2)} stroke={INK} strokeWidth={1.25} />
          <line x1={toX(5)} y1={toY(0)} x2={toX(3)} y2={toY(2)} stroke={INK} strokeWidth={1.25} />

          {/* 红方九宫斜线 */}
          <line x1={toX(3)} y1={toY(7)} x2={toX(5)} y2={toY(9)} stroke={INK} strokeWidth={1.25} />
          <line x1={toX(5)} y1={toY(7)} x2={toX(3)} y2={toY(9)} stroke={INK} strokeWidth={1.25} />

          {/* 楚河汉界 */}
          <text
            x={toX(2)}
            y={(toY(4) + toY(5)) / 2 + 9}
            textAnchor="middle"
            fill={INK}
            opacity="0.72"
            fontSize="26"
            fontWeight="600"
            letterSpacing="10"
            style={{ fontFamily: '"KaiTi", "STKaiti", "Songti SC", serif' }}
          >
            楚河
          </text>
          <text
            x={toX(6)}
            y={(toY(4) + toY(5)) / 2 + 9}
            textAnchor="middle"
            fill={INK}
            opacity="0.72"
            fontSize="26"
            fontWeight="600"
            letterSpacing="10"
            style={{ fontFamily: '"KaiTi", "STKaiti", "Songti SC", serif' }}
          >
            汉界
          </text>

          {/* 兵/炮位星标 */}
          {STAR_POSITIONS.map(([r, c]) => renderStarMarker(r, c))}

          {/* 上下路数坐标刻字 */}
          {BLACK_FILES.map((label, col) => (
            <text
              key={`bf-${col}`}
              x={toX(col)}
              y={36}
              textAnchor="middle"
              fill={INK_SOFT}
              fontSize="12"
              fontWeight="600"
              opacity="0.82"
            >
              {label}
            </text>
          ))}
          {RED_FILES.map((label, col) => (
            <text
              key={`rf-${col}`}
              x={toX(col)}
              y={VIEW_H - 25}
              textAnchor="middle"
              fill={INK_SOFT}
              fontSize="12"
              fontWeight="600"
              opacity="0.82"
            >
              {label}
            </text>
          ))}
          </g>

          {/* 上一步着法起止标记 */}
          {lastMove && (
            <g opacity="0.85">
              <rect
                x={toX(lastMove.from.col) - 24}
                y={toY(lastMove.from.row) - 24}
                width={48}
                height={48}
                rx="8"
                fill="none"
                stroke="#d97706"
                strokeWidth="2"
                strokeDasharray="6 4"
              />
              <rect
                x={toX(lastMove.to.col) - 27}
                y={toY(lastMove.to.row) - 27}
                width={54}
                height={54}
                rx="10"
                fill="none"
                stroke="#f59e0b"
                strokeWidth="2.4"
              />
            </g>
          )}
        </g>

        {/* ================= LAYER 2: 控制力场热力图图层 ================= */}
        {layers.controlHeatmap && (
          <g id="layer-control-heatmap" pointerEvents="none">
            {analysis.controlGrid.map((rowCells) =>
              rowCells.map((cell) => {
                const total = cell.redControl + cell.blackControl;
                if (total < 0.35) return null;

                const cx = toX(cell.col);
                const cy = toY(cell.row);

                // 红蓝双方火力均 >= 0.9 且势均力敌 -> 咽喉要道（红蓝交织紫晶脉冲）
                const isContested =
                  cell.contestIntensity >= 0.85 &&
                  Math.abs(cell.netControl) <= cell.contestIntensity * 0.85;

                if (isContested) {
                  const r = Math.min(25, 15 + cell.contestIntensity * 4);
                  const [cBase, cStep, cMax] = HEATMAP.contestedOpacity;
                  const opacity = Math.min(cMax, cBase + cell.contestIntensity * cStep);
                  return (
                    <g key={`heat-${cell.row}-${cell.col}`}>
                      <circle
                        cx={cx}
                        cy={cy}
                        r={r}
                        fill="url(#heatContested)"
                        opacity={opacity}
                        className="animate-throat-pulse"
                      />
                      <rect
                        x={cx - 3.7}
                        y={cy - 3.7}
                        width={7.4}
                        height={7.4}
                        transform={`rotate(45 ${cx} ${cy})`}
                        fill={HEATMAP.contestedMarkerFill}
                        stroke={HEATMAP.contestedMarkerStroke}
                        strokeWidth="1.1"
                        opacity="0.82"
                      />
                    </g>
                  );
                }

                const dominant = Math.abs(cell.netControl);
                if (dominant < 0.28) return null;
                const isRed = cell.netControl > 0;
                const r = Math.min(24, 13 + dominant * 3.5);
                const [sBase, sStep, sMax] = HEATMAP.singleOpacity;
                const opacity = Math.min(sMax, sBase + dominant * sStep);

                return (
                  <circle
                    key={`heat-${cell.row}-${cell.col}`}
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill={isRed ? 'url(#heatRed)' : 'url(#heatBlue)'}
                    opacity={opacity}
                  />
                );
              })
            )}
          </g>
        )}

        {/* ================= LAYER 3: 战术连线与炮架射线图层 ================= */}
        {layers.tacticalLines && (
          <g id="layer-tactical-lines" pointerEvents="none">
            {analysis.tacticalLines.map((line) => {
              const highlighted = isLineHighlighted(line);
              const isCannon =
                line.kind === 'cannon-attack' || line.kind === 'cannon-protect';
              const isAttack =
                line.kind === 'attack' || line.kind === 'cannon-attack';

              const { x1, y1, x2, y2 } = shortenSegment(
                line.from,
                line.to,
                PIECE_R + 2,
                PIECE_R + 6
              );

              const baseOpacity = activeFocusPos
                ? highlighted
                  ? 0.92
                  : 0.1
                : isAttack
                  ? 0.66
                  : 0.42;

              const strokeColor = isCannon
                ? isAttack
                  ? '#f97316'
                  : '#14b8a6'
                : isAttack
                  ? '#ef4444'
                  : '#10b981';

              const markerEnd = isCannon
                ? isAttack
                  ? 'url(#arrowCannon)'
                  : 'url(#arrowProtect)'
                : isAttack
                  ? 'url(#arrowAttack)'
                  : 'url(#arrowProtect)';

              return (
                <g key={line.id} opacity={baseOpacity}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={strokeColor}
                    strokeWidth={highlighted && activeFocusPos ? (isAttack ? 2.8 : 2.2) : isAttack ? 2.1 : 1.5}
                    strokeDasharray={isCannon ? '8 4' : isAttack ? '6 4' : '4 4'}
                    markerEnd={markerEnd}
                    className={isAttack && highlighted ? 'animate-ray-flow' : undefined}
                  />

                  {/* 炮架准星环：显性标注隔山打牛的支点 */}
                  {line.mount && (
                    <g
                      transform={`translate(${toX(line.mount.col)}, ${toY(line.mount.row)})`}
                    >
                      <circle
                        r={PIECE_R + 4.5}
                        fill="none"
                        stroke={isAttack ? '#fb923c' : '#2dd4bf'}
                        strokeWidth="2"
                        strokeDasharray="4 3"
                      />
                      <circle
                        r="3.2"
                        cy={-(PIECE_R + 4.5)}
                        fill={isAttack ? '#f97316' : '#14b8a6'}
                      />
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* 复盘阶段：实战失误（红虚线）、引擎推荐正着（绿实线）对比箭头及 L3 问题子高亮环 */}
        {!intro &&
          ((reviewArrows && reviewArrows.length > 0) ||
            (reviewHighlights && reviewHighlights.length > 0)) && (
          <g id="layer-review-arrows" pointerEvents="none">
            {reviewHighlights?.map((pos, idx) => (
              <circle
                key={`rev-hl-${pos.row}-${pos.col}-${idx}`}
                cx={toX(pos.col)}
                cy={toY(pos.row)}
                r={PIECE_R + 8}
                fill="none"
                stroke="#fb7185"
                strokeWidth="3"
                strokeDasharray="6 3"
                className="animate-halo-breathe"
              />
            ))}
            {reviewArrows?.map((arrow, idx) => {
              const isBest = arrow.kind !== 'played-mistake';
              const isOnlyMove = arrow.kind === 'only-move';
              const seg = shortenSegment(
                arrow.from,
                arrow.to,
                isBest ? 12 : PIECE_R + 2,
                10
              );
              const color = isOnlyMove ? '#fbbf24' : isBest ? '#10b981' : '#f43f5e';
              return (
                <g key={`rev-arrow-${arrow.kind}-${idx}`}>
                  <circle
                    cx={toX(arrow.from.col)}
                    cy={toY(arrow.from.row)}
                    r={isBest ? 11 : PIECE_R + 5}
                    fill={isBest ? color : 'none'}
                    fillOpacity={isBest ? 0.16 : 0}
                    stroke={color}
                    strokeWidth={isBest ? 2.2 : 2}
                    strokeDasharray={isBest ? undefined : '5 4'}
                    opacity={isBest ? 0.92 : 0.78}
                  />
                  <line
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    stroke={color}
                    strokeWidth={isBest ? 4.2 : 3.2}
                    strokeDasharray={isBest ? undefined : '7 5'}
                    strokeLinecap="round"
                    opacity={isBest ? 0.92 : 0.8}
                    markerEnd={
                      isOnlyMove ? 'url(#arrowReviewOnlyMove)'
                        : isBest ? 'url(#arrowReviewBest)' : 'url(#arrowReviewMistake)'
                    }
                  />
                </g>
              );
            })}
          </g>
        )}

        {/* 错着后或教学模式的正着引导箭头 */}
        {!intro && (mistakeFeedback || guidedArrow) && (
          <g id="layer-guided-hint" pointerEvents="none">
            {(() => {
              const fromPos = mistakeFeedback
                ? mistakeFeedback.expectedFrom
                : guidedArrow!.from;
              const toPos = mistakeFeedback
                ? mistakeFeedback.expectedTo
                : guidedArrow!.to;
              const seg = shortenSegment(fromPos, toPos, PIECE_R + 2, 10);
              return (
                <>
                  <circle
                    cx={toX(fromPos.col)}
                    cy={toY(fromPos.row)}
                    r={PIECE_R + 7}
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="2.6"
                    strokeDasharray="6 4"
                    className="animate-halo-breathe"
                  />
                  <line
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    stroke="#10b981"
                    strokeWidth="4.5"
                    strokeDasharray="8 5"
                    markerEnd="url(#arrowHint)"
                    className="animate-ray-flow"
                  />
                  <circle
                    cx={toX(toPos.col)}
                    cy={toY(toPos.row)}
                    r="14"
                    fill="#10b981"
                    fillOpacity="0.22"
                    stroke="#10b981"
                    strokeWidth="2.5"
                    className="animate-halo-breathe"
                  />
                </>
              );
            })()}
          </g>
        )}

        {/* 隐形交叉点点击热区（确保空位点击流畅精准） */}
        <g id="layer-click-targets" pointerEvents={intro ? 'none' : undefined}>
          {Array.from({ length: BOARD_ROWS }, (_, row) =>
            Array.from({ length: BOARD_COLS }, (_, col) => (
              <rect
                key={`hit-${row}-${col}`}
                x={toX(col) - CELL / 2}
                y={toY(row) - CELL / 2}
                width={CELL}
                height={CELL}
                fill="transparent"
                className="cursor-pointer"
                onClick={() => handleIntersectionClick(row, col)}
                onMouseEnter={() => {
                  const piece = state.grid[row][col];
                  if (piece) {
                    onHoverPos({ row, col });
                  }
                  const mq = activeMoveQualities[posKey({ row, col })] ?? null;
                  onHoverMoveQuality?.(mq);
                  handleCellMouseEnter(row, col);
                }}
                onMouseLeave={() => {
                  if (hoveredPos && hoveredPos.row === row && hoveredPos.col === col) {
                    onHoverPos(null);
                  }
                  onHoverMoveQuality?.(null);
                  handleCellMouseLeave(row, col);
                }}
              />
            ))
          )}
        </g>

        {/* ================= 入场生长冲击特效（主题开启 spawnFx 时） ================= */}
        {spawnFx && entrancePhase === 'spawn' && (
          <g id="layer-spawn-fx" pointerEvents="none">
            {piecesOnBoard.map(({ piece, pos }) => {
              const slot = spawnSchedule.slots[piece.id];
              if (!slot) return null;
              const isRed = piece.side === 'red';
              const impactDelay = { animationDelay: `${slot.impact}ms` };
              const sparkCount = slot.heavy ? 12 : 8;
              return (
                <g key={`fx-${piece.id}`} transform={`translate(${toX(pos.col)}, ${toY(pos.row)})`}>
                  <circle
                    r={PIECE_R}
                    fill={isRed ? '#fecdd3' : '#f5f5f4'}
                    className={motion.spawnBloom}
                    style={{ animationDelay: `${slot.delay}ms` }}
                  />
                  <circle
                    r={PIECE_R + 2}
                    fill="none"
                    stroke={isRed ? '#fb7185' : '#f5f5f4'}
                    strokeWidth={slot.heavy ? 5 : 3.5}
                    className={
                      slot.heavy
                        ? `${motion.spawnShock} ${motion.spawnShockHeavy}`
                        : motion.spawnShock
                    }
                    style={impactDelay}
                  />
                  {slot.heavy && (
                    <circle
                      r={PIECE_R + 2}
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth="3"
                      className={`${motion.spawnShock} ${motion.spawnShockHeavy}`}
                      style={{ animationDelay: `${slot.impact + 110}ms` }}
                    />
                  )}
                  <circle
                    r={PIECE_R + 4}
                    fill="#fffbeb"
                    className={motion.spawnFlash}
                    style={impactDelay}
                  />
                  {Array.from({ length: sparkCount }, (_, i) => (
                    <g key={i} transform={`rotate(${(360 / sparkCount) * i + (pos.col * 13) % 30})`}>
                      <line
                        x1={PIECE_R + 3}
                        y1="0"
                        x2={PIECE_R + (slot.heavy ? 16 : 11)}
                        y2="0"
                        stroke={i % 2 === 0 ? '#fde68a' : isRed ? '#fda4af' : '#ffffff'}
                        strokeWidth={slot.heavy ? 3.2 : 2.4}
                        strokeLinecap="round"
                        className={
                          slot.heavy
                            ? `${motion.spawnSpark} ${motion.spawnSparkHeavy}`
                            : motion.spawnSpark
                        }
                        style={impactDelay}
                      />
                    </g>
                  ))}
                </g>
              );
            })}
          </g>
        )}

        {/* ================= LAYER 4 & 5: 棋子、安全光环与攻防重数角标 ================= */}
        <g
          id="layer-pieces-and-badges"
          className={mobileFastPath && surfaceHandoff ? motion.pieceHandoff : undefined}
          style={mobileFastPath && surfaceHandoff ? { animationDuration: '460ms' } : undefined}
        >
          {piecesVisible && piecesOnBoard.map(({ piece, pos }) => {
            const key = posKey(pos);
            const safety = analysis.pieceSafetyMap[key];
            const isSelected = selectedPos !== null && samePos(selectedPos, pos);
            const isMistakeTarget =
              mistakeFeedback?.highlightedPositions.some((p) => samePos(p, pos)) ??
              false;

            const isPreviewOrigin =
              movePreview !== null && piece.id === movePreview.movingPiece.id;
            const isPreviewCaptured =
              movePreview !== null && movePreview.capturedPiece?.id === piece.id;
            const previewChange =
              movePreview && !isPreviewOrigin && !isPreviewCaptured
                ? movePreview.affectedByPieceId[piece.id]
                : undefined;
            const displaySafety = movePreview
              ? isPreviewOrigin || isPreviewCaptured
                ? undefined
                : movePreview.nextAnalysis.pieceSafetyMap[key] ?? safety
              : safety;

            const isRed = piece.side === 'red';
            const tx = toX(pos.col);
            const ty = toY(pos.row);

            const protectorsCount = displaySafety?.protectorsCount ?? 0;
            const attackersCount = displaySafety?.attackersCount ?? 0;
            const protectorsChanged = Boolean(
              previewChange &&
                previewChange.before.protectorsCount !== previewChange.after.protectorsCount
            );
            const attackersChanged = Boolean(
              previewChange &&
                previewChange.before.attackersCount !== previewChange.after.attackersCount
            );
            const spawnSlot =
              entrancePhase === 'spawn' && !surfaceSpawn
                ? spawnSchedule.slots[piece.id]
                : undefined;
            const pieceSlot = spawnSchedule.slots[piece.id];
            const surfaceLabelReveal =
              surfaceHandoff && spawnSchedule.labelRevealAtMs !== undefined;
            const surfaceLabelDelayMs = surfaceLabelReveal
              ? (water3d
                  ? Math.max(0, spawnSchedule.labelRevealAtMs! - spawnSchedule.handoffAtMs)
                  : spawnSchedule.handoffMs) + (pieceSlot?.emergeOffsetMs ?? 0)
              : 0;

            const labelChar = getPieceLabel(piece);
            const bakedUrl = water3d ? bakedSprites?.[`${piece.side}:${labelChar}`] : undefined;
            const label = (
              <PieceLabel
                labelChar={labelChar}
                isRed={isRed}
                className={
                  spawnSlot || surfaceLabelReveal ? motion.pieceLabelSpawn : undefined
                }
                style={
                  surfaceLabelReveal
                    ? { animationDelay: `${surfaceLabelDelayMs}ms` }
                    : undefined
                }
              />
            );

            return (
              <g
                key={piece.id}
                className={`${intro ? '' : 'piece-transition '}cursor-pointer${
                  surfaceHandoff && !mobileFastPath ? ` ${motion.pieceHandoff}` : ''
                }`}
                style={{ transform: `translate(${tx}px, ${ty}px)` }}
                onClick={() => handleIntersectionClick(pos.row, pos.col)}
                onMouseEnter={() => {
                  if (intro) return;
                  onHoverPos(pos);
                  const mq = activeMoveQualities[key] ?? null;
                  onHoverMoveQuality?.(mq);
                  handleCellMouseEnter(pos.row, pos.col);
                }}
                onMouseLeave={() => {
                  if (intro) return;
                  onHoverPos(null);
                  onHoverMoveQuality?.(null);
                  handleCellMouseLeave(pos.row, pos.col);
                }}
              >
              <>
                {/* LAYER 4A: 安全状态光环（落点预演时实时切换为落子后最新光环与变化外环） */}
                {layers.safetyHalo && displaySafety && (
                  <PieceSafetyHalo
                    level={displaySafety.safetyLevel}
                    previewChange={previewChange}
                  />
                )}

                {/* 错着诊断脉冲圈 */}
                {isMistakeTarget && !movePreview && (
                  <circle
                    r={PIECE_R + 9}
                    fill="none"
                    stroke="#f43f5e"
                    strokeWidth="3"
                    strokeDasharray="5 3"
                    className="animate-halo-danger"
                  />
                )}

                {/* 选中金环（预演时改为起点虚线框提示棋子已预移至落点） */}
                {isSelected && (
                  <circle
                    r={isPreviewOrigin ? PIECE_R + 5 : PIECE_R + 6.5}
                    fill="none"
                    stroke="#fbbf24"
                    strokeOpacity={isPreviewOrigin ? 0.65 : 1}
                    strokeWidth={isPreviewOrigin ? 2.2 : 3.2}
                    strokeDasharray={isPreviewOrigin ? '5 3' : undefined}
                  />
                )}

                <g opacity={isPreviewOrigin ? 0.32 : isPreviewCaptured ? 0.25 : 1}>
                  {bakedUrl ? (
                    <image
                      href={bakedUrl}
                      x={-SPRITE_HALF_SVG}
                      y={-SPRITE_HALF_SVG}
                      width={SPRITE_HALF_SVG * 2}
                      height={SPRITE_HALF_SVG * 2}
                    />
                  ) : spawnSlot ? (
                    <g
                      className={
                        spawnSlot.heavy
                          ? `${motion.pieceSpawn} ${motion.pieceSpawnHeavy}`
                          : motion.pieceSpawn
                      }
                      style={{ animationDelay: `${spawnSlot.delay}ms` }}
                    >
                      <g filter="url(#pieceShadow)">
                        <PieceDisc isRed={isRed} />
                      </g>
                      {label}
                    </g>
                  ) : (
                    <>
                      <g filter="url(#pieceShadow)">
                        <PieceDisc isRed={isRed} />
                      </g>
                      {label}
                    </>
                  )}
                </g>

                {/* LAYER 5: 攻防重数微标（右上保护绿胶囊 / 右下威胁红胶囊，0 值严格隐藏） */}
                {layers.safetyHalo && !isPreviewOrigin && !isPreviewCaptured && (
                  <PieceSafetyBadges
                    protectorsCount={protectorsCount}
                    attackersCount={attackersCount}
                    protectorsChanged={protectorsChanged}
                    attackersChanged={attackersChanged}
                  />
                )}

                {layers.safetyHalo && previewChange?.levelChanged && (
                  <SafetyLevelDiffPill
                    before={previewChange.before.safetyLevel}
                    after={previewChange.after.safetyLevel}
                  />
                )}
              </>
              </g>
            );
          })}
        </g>

        {/* ================= 落点预演图层：半透明选择中棋子与自身安全光环 ================= */}
        {piecesVisible && movePreview && (
          <g id="layer-move-preview" pointerEvents="none">
            {(() => {
              const seg = shortenSegment(
                movePreview.from,
                movePreview.to,
                PIECE_R + 2,
                PIECE_R + 4
              );
              const px = toX(movePreview.to.col);
              const py = toY(movePreview.to.row);
              const ghostPiece = movePreview.movingPiece;
              const isGhostRed = ghostPiece.side === 'red';
              const ghostLabel = getPieceLabel(ghostPiece);
              const ghostBakedUrl = water3d
                ? bakedSprites?.[`${ghostPiece.side}:${ghostLabel}`]
                : undefined;
              const movedSafety = movePreview.movedPieceSafety;
              const movedChange = movePreview.affectedByPieceId[ghostPiece.id];

              return (
                <>
                  <line
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    stroke="#fbbf24"
                    strokeOpacity="0.6"
                    strokeWidth="2.4"
                    strokeDasharray="6 4"
                    strokeLinecap="round"
                  />
                  <g transform={`translate(${px}, ${py})`}>
                    {layers.safetyHalo && (
                      <PieceSafetyHalo
                        level={movedSafety.safetyLevel}
                        previewChange={movedChange}
                      />
                    )}
                    <circle
                      r={PIECE_R + 2.5}
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth="2"
                      strokeDasharray="5 3"
                      opacity="0.88"
                    />
                    <g opacity={0.56}>
                      {ghostBakedUrl ? (
                        <image
                          href={ghostBakedUrl}
                          x={-SPRITE_HALF_SVG}
                          y={-SPRITE_HALF_SVG}
                          width={SPRITE_HALF_SVG * 2}
                          height={SPRITE_HALF_SVG * 2}
                        />
                      ) : (
                        <>
                          <PieceDisc isRed={isGhostRed} />
                          <PieceLabel labelChar={ghostLabel} isRed={isGhostRed} />
                        </>
                      )}
                    </g>
                    {layers.safetyHalo && (
                      <PieceSafetyBadges
                        protectorsCount={movedSafety.protectorsCount}
                        attackersCount={movedSafety.attackersCount}
                        protectorsChanged={Boolean(
                          movedChange &&
                            movedChange.before.protectorsCount !==
                              movedChange.after.protectorsCount
                        )}
                        attackersChanged={Boolean(
                          movedChange &&
                            movedChange.before.attackersCount !==
                              movedChange.after.attackersCount
                        )}
                      />
                    )}
                    {layers.safetyHalo && movedChange?.levelChanged && (
                      <SafetyLevelDiffPill
                        before={movedChange.before.safetyLevel}
                        after={movedChange.after.safetyLevel}
                      />
                    )}
                  </g>
                </>
              );
            })()}
          </g>
        )}

        {/* ================= LAYER 6: 落点质量透视图层 ================= */}
        <g id="layer-move-quality" pointerEvents="none">
          {Object.values(activeMoveQualities).map((mq) => {
            const cx = toX(mq.move.to.col);
            const cy = toY(mq.move.to.row);
            const isCapture = mq.move.captured !== null;
            const isHoverOnly = selectedPos === null;
            const isPreviewDest =
              movePreview !== null && samePos(mq.move.to, movePreview.to);
            const groupOpacity = isHoverOnly ? 0.72 : 1;

            // 若关闭了“落点质量透视”，仅在点击选中时显示中性合法落点提示，保证正常走棋体验
            if (!layers.moveQuality) {
              if (isHoverOnly) return null;
              if (isPreviewDest && !isCapture) return null;
              return (
                <circle
                  key={`neutral-mv-${mq.toKey}`}
                  cx={cx}
                  cy={cy}
                  r={isCapture ? PIECE_R + 4 : 7}
                  fill={isCapture ? 'none' : '#fbbf24'}
                  fillOpacity={0.7}
                  stroke="#fbbf24"
                  strokeWidth={isCapture ? 3 : 1.5}
                />
              );
            }

            if (mq.quality === 'blunder') {
              // 红色叉号（若当前正悬停预演此落点，则退至左下角以免遮挡半透明棋子字面）
              if (isPreviewDest) {
                return (
                  <g key={`mv-${mq.toKey}`} transform={`translate(${cx}, ${cy})`}>
                    <g transform={`translate(${-(PIECE_R - 4)}, ${PIECE_R - 4})`}>
                      <circle r="9.5" fill="#dc2626" stroke="#fef2f2" strokeWidth="1.6" />
                      <path
                        d="M -3.5 -3.5 L 3.5 3.5 M 3.5 -3.5 L -3.5 3.5"
                        stroke="#ffffff"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                    </g>
                  </g>
                );
              }
              return (
                <g key={`mv-${mq.toKey}`} transform={`translate(${cx}, ${cy})`} opacity={groupOpacity}>
                  <circle
                    r={isCapture ? PIECE_R + 4.5 : 13}
                    fill="#ef4444"
                    fillOpacity={isCapture ? 0.16 : 0.25}
                    stroke="#ef4444"
                    strokeWidth="2.4"
                  />
                  <path
                    d="M -6.5 -6.5 L 6.5 6.5 M 6.5 -6.5 L -6.5 6.5"
                    stroke="#dc2626"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                </g>
              );
            }

            // 安全落点（绿色圆点；若直接将死对方则额外附带金色绝杀光环）
            if (mq.givesCheckmate) {
              if (isPreviewDest) {
                return (
                  <g key={`mv-${mq.toKey}`} transform={`translate(${cx}, ${cy})`}>
                    <circle
                      r={PIECE_R + 7}
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth="3"
                      className="animate-halo-breathe"
                    />
                    <g transform={`translate(${-(PIECE_R - 4)}, ${PIECE_R - 4})`}>
                      <circle r="10.5" fill="#10b981" stroke="#fef3c7" strokeWidth="2" />
                      <text
                        y="0.5"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#ffffff"
                        fontSize="11"
                        fontWeight="800"
                      >
                        杀
                      </text>
                    </g>
                  </g>
                );
              }
              return (
                <g key={`mv-${mq.toKey}`} transform={`translate(${cx}, ${cy})`} opacity={groupOpacity}>
                  <circle
                    r={isCapture ? PIECE_R + 6 : 16}
                    fill="#10b981"
                    fillOpacity="0.25"
                    stroke="#fbbf24"
                    strokeWidth="3"
                    className="animate-halo-breathe"
                  />
                  <circle r="10.5" fill="#10b981" stroke="#fef3c7" strokeWidth="2" />
                  <text
                    y="0.5"
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#ffffff"
                    fontSize="11"
                    fontWeight="800"
                  >
                    杀
                  </text>
                </g>
              );
            }

            if (isPreviewDest) {
              if (!isCapture) return null;
              return (
                <g key={`mv-${mq.toKey}`} transform={`translate(${cx}, ${cy})`}>
                  <circle
                    r={PIECE_R + 4.5}
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="3.2"
                  />
                  <circle cy={-(PIECE_R + 4.5)} r="4" fill="#34d399" />
                </g>
              );
            }

            return (
              <g key={`mv-${mq.toKey}`} transform={`translate(${cx}, ${cy})`} opacity={groupOpacity}>
                {isCapture ? (
                  <>
                    <circle
                      r={PIECE_R + 4.5}
                      fill="#10b981"
                      fillOpacity="0.16"
                      stroke="#10b981"
                      strokeWidth="3.2"
                    />
                    <circle cy={-(PIECE_R + 4.5)} r="4" fill="#34d399" />
                  </>
                ) : (
                  <>
                    <circle r="12" fill="#10b981" fillOpacity="0.24" />
                    <circle r="6.8" fill="#10b981" stroke="#ecfdf5" strokeWidth="2" />
                  </>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      </div>
    </div>
  );
};
