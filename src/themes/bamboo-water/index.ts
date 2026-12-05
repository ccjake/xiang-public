import type { BoardTheme } from '../types';
import {
  CAMERA,
  ENTRANCE_FALL_MS,
  ENTRANCE_PULL_MS,
  MOTION_CLASSES,
  getSpawnSchedule,
} from './entrance';
import { WaterSurface } from './WaterSurface';
import './motion.css';

/** 默认主体风格：竹叶落入清潭，镜头拉远成半透明棋盘 */
export const bambooWaterTheme: BoardTheme = {
  id: 'bamboo-water',
  name: '竹叶清潭',
  description: '竹叶落入水面，镜头拉远成半透明棋盘；水位下降露出石棋，水膜收干后交回平面棋子',
  palette: {
    ink: '#1d4a33',
    inkSoft: '#2c6246',
    pageBg: '#0d1611',
    rimStops: ['#5ba37d', '#3e7f5e', '#2a5a42'],
    surfaceFallbackStops: ['#edf7f0', '#cce8d6', '#a8d4bc'],
    settledSurfaceOpacity: 1,
    heatmap: {
      // 柔珊瑚红：温和清透、与青玉水盘自然融合
      red: {
        colors: ['#e07a7a', '#cc6268', '#b54d55'],
        opacities: [0.84, 0.44],
      },
      // 雾靛蓝：淡雅柔蓝、避免厚重高饱和感
      black: {
        colors: ['#6388b8', '#4e73a3', '#3d5d8a'],
        opacities: [0.86, 0.46],
      },
      // 柔紫藤：轻柔标注双方争夺点，不破坏盘面通透感
      contested: {
        colors: ['#9b72b5', '#7e589c', '#634180'],
        opacities: [0.86, 0.46],
      },
      contestedMarkerFill: '#d1a3e8',
      contestedMarkerStroke: '#f8fafc',
      singleOpacity: [0.3, 0.12, 0.64],
      contestedOpacity: [0.42, 0.12, 0.7],
    },
  },
  entrance: {
    fallMs: ENTRANCE_FALL_MS,
    pullMs: ENTRANCE_PULL_MS,
    getSpawnSchedule,
    classes: MOTION_CLASSES,
    camera: CAMERA,
    spawnFx: false,
    entranceShake: false,
    spawnImpactSound: false,
    spawnRenderer: 'surface',
  },
  interactions: {
    surfaceRipple: {
      enabled: true,
      clickStrength: 0.62,
      clickSizeJitter: 0.24,
      moveFromStrength: 0.38,
      moveToStrength: 0.96,
      captureBoost: 1.25,
      moveTrailSteps: 4,
      moveTrailStrength: 0.36,
      moveDurationMs: 240,
    },
  },
  Surface: WaterSurface,
  preload: () => {
    void import('./waterScene');
    const idle =
      typeof window !== 'undefined' && 'requestIdleCallback' in window
        ? (cb: () => void) =>
            (window as Window & { requestIdleCallback: (fn: () => void) => void }).requestIdleCallback(cb)
        : (cb: () => void) => setTimeout(cb, 250);
    idle(() => {
      void import('./stoneAssets').then(({ prewarmBaseStoneCpuCache }) => {
        const coarse = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches ?? false);
        const small = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) <= 520;
        const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency ?? 8) : 8;
        const isLowTier = coarse || small || cores <= 4;
        prewarmBaseStoneCpuCache(isLowTier ? 192 : 256);
      });
    });
  },
};

export {
  CAMERA,
  ENTRANCE_FALL_MS,
  ENTRANCE_PULL_MS,
  MOTION_CLASSES,
  SPAWN_BODY_MS,
  SPAWN_GROW_MS,
  SPAWN_IMPACT_MS,
  SPAWN_LABEL_DELAY_MS,
  WATER_LEAVES,
  getSpawnSchedule,
} from './entrance';
export type { WaterLeaf } from './entrance';
export { WaterSurface } from './WaterSurface';
export type { WaterSceneHandle } from './waterScene';
