import { BOARD_COLS, BOARD_ROWS, BoardGrid } from '../../engine/xiangqi';
import type {
  BoardThemeCamera,
  BoardThemeMotionClasses,
  EntrancePhase,
  SpawnSchedule,
  SpawnSlot,
} from '../types';

export type { EntrancePhase, SpawnSchedule, SpawnSlot };

export const ENTRANCE_FALL_MS = 2300;
export const ENTRANCE_PULL_MS = 1350;

/** 3D 扁圆卵石拱顶最高点高度（世界坐标） */
export const PIECE_TOP_Y = 0.068;
/** 3D 扁圆卵石外缘圆肩高度（与 SVG 棋子外圈对齐） */
export const PIECE_SHOULDER_Y = 0.032;
/** 3D 卵石底部沉入静水面以下的深度 */
export const PIECE_BASE_Y = -0.048;
/** fall/pull 阶段及 spawn 起点的水面高度，高于最高石子拱顶并保留深水清潭感 */
export const WATER_HIGH_Y = 0.098;
/** 水位降落后的最终静水位（与 done 阶段一致） */
export const WATER_REST_Y = 0;

/** 第 1-2 拍：水面从高位平滑退落到静水位的时长 */
export const SPAWN_DROP_MS = 720;

function smoothDropEase(t: number) {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/** 下降段的水面高度。reveal 时刻由此曲线穿过 PIECE_TOP_Y 决定 */
export function spawnWaterY(elapsedMs: number): number {
  const k = smoothDropEase(elapsedMs / SPAWN_DROP_MS);
  return WATER_HIGH_Y + (WATER_REST_Y - WATER_HIGH_Y) * k;
}

function computeCrossMs(targetY: number) {
  let lo = 0;
  let hi = SPAWN_DROP_MS;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    if (spawnWaterY(mid) > targetY) lo = mid;
    else hi = mid;
  }
  return Math.round(hi);
}

/** 水面首次触及石子拱顶、棋子开始破水露出的时刻 */
export const SPAWN_REVEAL_MS = computeCrossMs(PIECE_TOP_Y);
/** 水面退过石子外肩、完整石面露出的时刻 */
export const SPAWN_SHOULDER_MS = computeCrossMs(PIECE_SHOULDER_Y);

/** 第 3 拍：湿 → 干（从拱顶中心向边缘带不规则噪声边界收干） */
export const SPAWN_DRY_START_MS = SPAWN_REVEAL_MS + 70;
export const SPAWN_DRY_MS = 520;

/** 第 4 拍：干后刻槽渗墨显字（朱砂红 / 墨黑从刻槽深处显现） */
export const SPAWN_INK_START_MS = SPAWN_DRY_START_MS + 300;
export const SPAWN_INK_MS = 400;

/** 方案 A 交接：3D 河石已干且显字完毕后，SVG 烘焙贴图柔和淡入交接 */
export const SPAWN_HANDOFF_AT_MS = SPAWN_INK_START_MS + SPAWN_INK_MS - 40;
export const SPAWN_HANDOFF_MS = 220;

/** 水位经过顶面的参考时刻 */
export const SPAWN_IMPACT_MS = SPAWN_REVEAL_MS;
/** @deprecated 兼容旧名；现为水面下降时长 */
export const SPAWN_BODY_MS = SPAWN_DROP_MS;
/** @deprecated 兼容旧名 */
export const SPAWN_LABEL_DELAY_MS = SPAWN_INK_START_MS;
/** 交接完成后留出短暂余韵再将水面透明度柔和落至 84% */
const SETTLE_TAIL_MS = 80;

/** @deprecated 兼容旧名；等同 SPAWN_BODY_MS */
export const SPAWN_GROW_MS = SPAWN_BODY_MS;

/** 须与 motion.css 中的 class 一一对应 */
export const MOTION_CLASSES: BoardThemeMotionClasses = {
  fade: 'bw-fade',
  gridHidden: 'bw-grid-hidden',
  gridDraw: 'bw-grid-draw',
  pieceSpawn: 'bw-piece-spawn',
  pieceSpawnHeavy: 'bw-piece-spawn-heavy',
  pieceLabelSpawn: 'bw-piece-label-spawn',
  pieceHandoff: 'bw-piece-handoff',
  spawnBloom: 'bw-spawn-bloom',
  spawnShock: 'bw-spawn-shock',
  spawnShockHeavy: 'bw-spawn-shock-heavy',
  spawnFlash: 'bw-spawn-flash',
  spawnSpark: 'bw-spawn-spark',
  spawnSparkHeavy: 'bw-spawn-spark-heavy',
  entranceShake: 'bw-entrance-shake',
};

export const CAMERA: BoardThemeCamera = {
  fallCoverBoost: 1.3,
  pullEasing: 'cubic-bezier(0.65, 0, 0.18, 1)',
};

/** 确定性轻微自然错落（模拟溪底石子高低微差，使破水涟漪自然错开） */
export function stoneOrganicOffset(row: number, col: number): number {
  const distFromCenter = Math.hypot((col - 4) / 4, (row - 4.5) / 4.5);
  const jitter = Math.abs(Math.sin(row * 19.37 + col * 37.91)) * 0.45;
  return Math.min(1, distFromCenter * 0.55 + jitter);
}

/** 全部棋子随水面下降如卵石般错落破水，收干显字后再交接给 2D 烘焙贴图 */
export function getSpawnSchedule(grid: BoardGrid): SpawnSchedule {
  const slots: Record<string, SpawnSlot> = {};

  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) {
      const piece = grid[row][col];
      if (!piece) continue;
      const organic = stoneOrganicOffset(row, col);
      const emergeOffsetMs = Math.round(organic * 100);
      slots[piece.id] = {
        delay: 0,
        impact: SPAWN_IMPACT_MS + emergeOffsetMs,
        heavy: piece.type === 'king',
        emergeOffsetMs,
      };
    }
  }

  return {
    slots,
    impacts: [],
    kingImpact: SPAWN_IMPACT_MS,
    handoffAtMs: SPAWN_HANDOFF_AT_MS,
    handoffMs: SPAWN_HANDOFF_MS,
    emergeAtMs: SPAWN_REVEAL_MS,
    totalMs: SPAWN_HANDOFF_AT_MS + SPAWN_HANDOFF_MS + SETTLE_TAIL_MS,
  };
}

export interface WaterLeaf {
  id: number;
  /** 最终落点（SVG 棋盘坐标） */
  x: number;
  y: number;
  /** 落定后在水中的朝向（度） */
  rotate: number;
  scale: number;
  /** 相对 fall 阶段开始的起落时间与飘落时长（毫秒） */
  delay: number;
  duration: number;
  /** 叶片色调（与真实竹叶贴图相乘） */
  tint: string;
}

/** 落入水面、最终封存在半透明棋盘水中的竹叶 */
export const WATER_LEAVES: WaterLeaf[] = [
  { id: 0, x: 300, y: 330, rotate: -28, scale: 1.25, delay: 0, duration: 1340, tint: '#ffffff' },
  { id: 1, x: 362, y: 386, rotate: 34, scale: 1.0, delay: 160, duration: 1240, tint: '#f2f7d8' },
  { id: 2, x: 246, y: 410, rotate: 62, scale: 0.95, delay: 270, duration: 1300, tint: '#e3f0d9' },
  { id: 3, x: 396, y: 286, rotate: -64, scale: 1.1, delay: 360, duration: 1200, tint: '#ffffff' },
  { id: 4, x: 230, y: 272, rotate: 12, scale: 0.85, delay: 450, duration: 1270, tint: '#fbf3c8' },
  { id: 5, x: 330, y: 456, rotate: -8, scale: 1.15, delay: 520, duration: 1240, tint: '#eef6e4' },
  { id: 6, x: 424, y: 432, rotate: 76, scale: 0.9, delay: 600, duration: 1170, tint: '#ffffff' },
  { id: 7, x: 120, y: 150, rotate: 40, scale: 1.05, delay: 640, duration: 1300, tint: '#f2f7d8' },
  { id: 8, x: 520, y: 120, rotate: -40, scale: 1.0, delay: 690, duration: 1240, tint: '#e3f0d9' },
  { id: 9, x: 96, y: 560, rotate: -70, scale: 1.15, delay: 730, duration: 1270, tint: '#ffffff' },
  { id: 10, x: 540, y: 600, rotate: 22, scale: 1.05, delay: 770, duration: 1200, tint: '#fbf3c8' },
  { id: 11, x: 470, y: 222, rotate: 8, scale: 0.8, delay: 800, duration: 1240, tint: '#eef6e4' },
  { id: 12, x: 160, y: 470, rotate: 18, scale: 0.9, delay: 830, duration: 1240, tint: '#ffffff' },
  { id: 13, x: 310, y: 170, rotate: 82, scale: 0.75, delay: 860, duration: 1150, tint: '#f2f7d8' },
  { id: 14, x: 300, y: 582, rotate: -52, scale: 0.85, delay: 890, duration: 1200, tint: '#e3f0d9' },
  { id: 15, x: 560, y: 380, rotate: -16, scale: 0.95, delay: 910, duration: 1240, tint: '#ffffff' },
];
