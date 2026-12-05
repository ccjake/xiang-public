import type { ComponentType, CSSProperties, MutableRefObject } from 'react';
import type { BoardGrid } from '../engine/xiangqi';

/** 入场阶段：落叶 → 拉远成盘 → 棋子生长 → 可对局 */
export type EntrancePhase = 'fall' | 'pull' | 'spawn' | 'done';

export interface SpawnSlot {
  delay: number;
  /** 出水/冲击瞬间（相对 delay），用于涟漪等 */
  impact: number;
  heavy: boolean;
  /** 可选：石子顶面破水时的细微自然错落（ms），供网格遮罩与字迹浮现同步 */
  emergeOffsetMs?: number;
}

export interface SpawnSchedule {
  slots: Record<string, SpawnSlot>;
  impacts: Array<{ at: number; heavy: boolean }>;
  kingImpact: number;
  totalMs: number;
  /**
   * surface 出场：SVG 棋子开始淡入的时刻（相对 spawn 起点）。
   * svg 出场不使用，填 0。
   */
  handoffAtMs: number;
  /** surface 出场：SVG 棋子淡入时长，须与 motion.css 中 pieceHandoff 一致 */
  handoffMs: number;
  /** 可选：surface 出场时石子破水开始时刻（用于隐藏被石子遮住的网格线） */
  emergeAtMs?: number;
  /** 可选：surface 出场时棋子文字开始浮现的时刻（晚于空白石子交接完成） */
  labelRevealAtMs?: number;
}

/** 交给 3D 衬底绘制的一枚棋子（仅 surface 出场使用） */
export interface SurfacePiece {
  id: string;
  side: 'red' | 'black';
  label: string;
  svgX: number;
  svgY: number;
  heavy: boolean;
}

/** 盘面涟漪交互配置（各主题按材质定制；无水主题设 enabled: false） */
export interface BoardThemeSurfaceRippleConfig {
  /** 是否启用盘面涟漪反馈 */
  enabled: boolean;
  /** 鼠标点击棋盘水面激起的涟漪强度（0 = 关闭点击涟漪） */
  clickStrength: number;
  /** 鼠标点击涟漪大小与强度的随机浮动幅度（如 0.24 表示 ±24% 自然浮动） */
  clickSizeJitter?: number;
  /** 棋子起手离位涟漪强度 */
  moveFromStrength: number;
  /** 棋子落定主波强度 */
  moveToStrength: number;
  /** 吃子落定时的额外波幅倍率 */
  captureBoost: number;
  /** 棋子滑行轨迹上的最大尾波分段数（0 = 不生成尾波） */
  moveTrailSteps: number;
  /** 滑行尾波强度 */
  moveTrailStrength: number;
  /** 棋子滑行耗时（ms），用于与棋子位移过渡同步安排尾波与落定主波 */
  moveDurationMs: number;
}

export interface BoardThemeInteractions {
  /** 盘面涟漪反馈（棋子移动、吃子、鼠标点击） */
  surfaceRipple: BoardThemeSurfaceRippleConfig;
}

/** 盘面衬底命令式 API（涟漪等）；无 3D 衬底的主题可不实现 */
export interface ThemeSurfaceHandle {
  /** 在 SVG 棋盘坐标处激起水面涟漪（scale 为波纹扩散尺度倍率） */
  rippleAt(svgX: number, svgY: number, strength?: number, scale?: number): void;
  /** 棋子从起点滑落至落点时激起离位、轨迹尾波与落定涟漪 */
  moveRipple?(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    options?: { captured?: boolean; config?: BoardThemeSurfaceRippleConfig }
  ): void;
  /** surface 出场时同步棋子；主题可不实现 */
  setPieces?(pieces: SurfacePiece[]): void;
}

/** 控制热力径向渐变色标（中心 → 中段 → 边缘透明） */
export interface HeatmapGradientSpec {
  /** 三段颜色 [center, mid, edge] */
  colors: [string, string, string];
  /** 中心与中段不透明度（边缘固定 0） */
  opacities: [number, number];
}

/** 控制力场热力图配色（各主题按盘面底色定制高对比度色板） */
export interface BoardThemeHeatmapPalette {
  /** 红方主导控制区渐变 */
  red: HeatmapGradientSpec;
  /** 黑方主导控制区渐变 */
  black: HeatmapGradientSpec;
  /** 红黑激烈争夺（咽喉要道）渐变 */
  contested: HeatmapGradientSpec;
  /** 咽喉要道中心菱形填充与描边 */
  contestedMarkerFill: string;
  contestedMarkerStroke: string;
  /** 单方控制热力圆点不透明度 [基础值, 单重增量, 上限] */
  singleOpacity: [number, number, number];
  /** 激烈争夺区热力圆点不透明度 [基础值, 强度增量, 上限] */
  contestedOpacity: [number, number, number];
}

export interface BoardThemePalette {
  /** 网格/楚河汉界等主墨色 */
  ink: string;
  inkSoft: string;
  /** 对局页背景（入场期间） */
  pageBg: string;
  /** 玉边框三色渐变 */
  rimStops: [string, string, string];
  /** WebGL 不可用时的静态盘面渐变 */
  surfaceFallbackStops: [string, string, string];
  /** 拉远后盘面（3D 水面）不透明度。surface 出场在交接完成前保持画布不透明 */
  settledSurfaceOpacity: number;
  /** 控制力场热力图高对比度配色 */
  heatmap: BoardThemeHeatmapPalette;
}

/**
 * 入场动画所需的全部 CSS class（由主题自己的 motion.css 定义）。
 * 新建主题时这些字段都必须提供，且对应样式必须存在。
 */
export interface BoardThemeMotionClasses {
  /** 边框/盘面透明度过渡 */
  fade: string;
  /** fall 阶段隐藏网格 */
  gridHidden: string;
  /** pull 阶段网格描线画出 */
  gridDraw: string;
  /**
   * svg 出场：棋子本体动画。
   * surface 出场不使用（WebGL 不可用时的淡入走 pieceHandoff）。
   */
  pieceSpawn: string;
  /** svg 出场：将/帅加重本体。surface 出场可不做实质动画 */
  pieceSpawnHeavy: string;
  /** svg 出场：棋子文字，通常晚于本体。surface 出场不使用 */
  pieceLabelSpawn: string;
  /**
   * surface 出场：交接时 SVG 棋子淡入（时长 = SpawnSchedule.handoffMs）。
   * 也用于 WebGL 不可用时的简单淡入。svg 出场可不做实质动画。
   */
  pieceHandoff: string;
  /** 生长光晕（不需要时提供空动画 class） */
  spawnBloom: string;
  /** 冲击波 */
  spawnShock: string;
  /** 加重冲击波 */
  spawnShockHeavy: string;
  /** 冲击闪光 */
  spawnFlash: string;
  /** 火花射线 */
  spawnSpark: string;
  /** 加重火花 */
  spawnSparkHeavy: string;
  /** 冲击震屏（不需要时提供空动画 class） */
  entranceShake: string;
}

/** 整盘 CSS 镜头：贴近 → 拉远回真实位置 */
export interface BoardThemeCamera {
  /** fall 时相对 cover 的额外放大倍率（如 1.3） */
  fallCoverBoost: number;
  /** pull 时 transform 的 CSS easing */
  pullEasing: string;
}

export interface BoardThemeEntrance {
  fallMs: number;
  pullMs: number;
  getSpawnSchedule: (grid: BoardGrid) => SpawnSchedule;
  /** 必填：入场动画 class 契约 */
  classes: BoardThemeMotionClasses;
  /** 必填：棋盘 wrapper 的 CSS 缩放镜头 */
  camera: BoardThemeCamera;
  /** 是否渲染光晕/冲击波/火花等战斗感特效层 */
  spawnFx: boolean;
  /** 是否在登场冲击时震屏 */
  entranceShake: boolean;
  /** 是否播放登场打击音效 */
  spawnImpactSound: boolean;
  /**
   * svg：棋子由 Board 的 CSS 出场。
   * surface：出场棋子画在 Surface 里（如 3D），Board 在 handoffAtMs 后淡入 SVG。
   */
  spawnRenderer: 'svg' | 'surface';
}

export interface SurfaceSpawnSync {
  /** 当前 3D 石子拱顶破水截面的半径比例（0 = 全在水下，1 = 完整石面露出） */
  emergeRatio: number;
  /** 每颗石子对应的破水半径比例（按 id 索引，用于带自然高低错落的精准遮罩） */
  perPieceRatio?: Record<string, number>;
}

export interface ThemeSurfaceProps {
  phase: EntrancePhase;
  className?: string;
  style?: CSSProperties;
  onUnavailable: () => void;
  /** 供棋盘在落子/登场时调用涟漪等 */
  apiRef?: MutableRefObject<ThemeSurfaceHandle | null>;
  /** surface 出场用的棋子；svg 出场可不传 */
  pieces?: SurfacePiece[];
  /** surface 出场时逐帧回传破水截面比例，供 SVG 墨线遮罩零延迟对齐 */
  onSpawnSync?: (sync: SurfaceSpawnSync) => void;
  /** 方案 A：3D 烘焙完 14 种棋子贴图后回传给 Board 复用 */
  onSpritesBaked?: (sprites: Record<string, string>) => void;
}

/**
 * 棋盘主体风格。每个主题一个子目录，在 registry 注册即可被选用。
 * 新建主题时必须定义：palette、entrance（含 classes/camera/时序）、interactions、以及配套 motion.css；
 * Surface / preload 可选。
 */
export interface BoardTheme {
  id: string;
  name: string;
  description: string;
  palette: BoardThemePalette;
  entrance: BoardThemeEntrance;
  /** 盘面交互效果配置（如走子与鼠标点击水波纹） */
  interactions: BoardThemeInteractions;
  /** 可选：盘面下方的 3D/Canvas 衬底（如竹叶水面） */
  Surface?: ComponentType<ThemeSurfaceProps>;
  /** 可选：预加载重资源（Three.js 等） */
  preload?: () => void;
}
