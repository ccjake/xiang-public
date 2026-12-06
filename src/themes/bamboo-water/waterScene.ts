/**
 * 《棋理透视》入场 3D 水面场景（Three.js）
 *
 * - 竹叶：带弯曲、叶脉贴图与 PBR 光照的三维叶片，按飘落物理翻飞落水并沉入清潭
 * - 水面：两遍渲染 + 真实 DepthTexture 深度缓冲水厚计算（Beer-Lambert 指数光学吸收），
 *        fall 与 pull 阶段石子不入水底通道，保证先纯净化画出空棋盘、水面无任何提前棋影；
 *        进入 spawn 后水位下降、石子拱顶物理刺破 Z-buffer 露面
 * - 河石棋子：扁圆卵石几何 + 程序化石纹 + 阴刻字槽法线；每颗棋子随退水错落破水，
 *        破水瞬间在自身位置激起轻柔小涟漪、水线处亮起细腻弯月面、由顶向边带噪声收干，
 *        最后从刻槽深处渗出朱砂红/墨黑字迹，并无缝交接给方案 A 烘焙的 2D 贴图
 * - 移动端与低性能设备优化：
 *   1. 自适应性能档位（动态调整离屏折射 RT 比例、卵石面数、活跃涟漪上限与水下采样数）
 *   2. 分帧渐进预热与贴图烘焙（每帧只做 1 项微任务，将原第 10 帧 0.8~2s 卡顿彻底打散至 fall/pull 3.65s 窗口）
 *   3. 最小着色器变体编译（仅编译 5 个唯一材质对象而非全盘 41 个对象）与零冗余 resize 重分配
 */

import * as THREE from 'three';
import type {
  BoardThemeSurfaceRippleConfig,
  EntrancePhase,
  SurfacePiece,
  SurfaceSpawnSync,
} from '../types';
import {
  ENTRANCE_PULL_MS,
  PIECE_SHOULDER_Y,
  PIECE_TOP_Y,
  SPAWN_DROP_MS,
  SPAWN_DRY_MS,
  SPAWN_DRY_START_MS,
  SPAWN_INK_MS,
  SPAWN_INK_START_MS,
  WATER_HIGH_Y,
  WATER_LEAVES,
  WATER_REST_Y,
  spawnWaterY,
  type WaterLeaf,
} from './entrance';
import {
  ALL_XIANGQI_FACES,
  STONE_LIGHT_CONFIG,
  STONE_SVG_RADIUS,
  bakeFast2DStoneSprites,
  createBaseStoneMaps,
  createCarvedFaceTextures,
  createIncrementalStoneBaker,
  createPebbleGeometry,
  createPondEnvMap,
  createRiverStoneMaterial,
  createStoneShadowTexture,
  getCachedStoneSprites,
  type BaseStoneMaps,
  type CarvedFaceTextures,
  type IncrementalStoneBaker,
  type PieceSide,
  type RiverStoneMaterial,
  type StoneShaderUniforms,
} from './stoneAssets';
import { isMobileSurfaceMode } from './spriteCache';

const SVG_CENTER_X = 312;
const SVG_CENTER_Y = 346;
const SVG_UNIT = 100;
/** 棋盘盘面（SVG 16..676）在世界坐标中的高度 */
const SURFACE_H = 6.6;

const FOV = 40;
const FINAL_HEIGHT = SURFACE_H / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));

const START_POS = new THREE.Vector3(0.2, 2.72, 3.25);
const START_TARGET = new THREE.Vector3(0, WATER_HIGH_Y * 0.5, 0.1);
const FINAL_POS = new THREE.Vector3(0, FINAL_HEIGHT, 0);
const FINAL_TARGET = new THREE.Vector3(0, 0, 0);
const UP_START = new THREE.Vector3(0, 1, 0);
const UP_FINAL = new THREE.Vector3(0, 0, -1);

const LAYER_ABOVE = 0;
const LAYER_UNDER = 1;
const MAX_RIPPLES = 32;

const LEAF_SINK_MS = 650;
/** 竹叶沉底停驻高度（低于最终静水位 WATER_REST_Y = 0，始终封存在清潭水下） */
const LEAF_REST_Y = -0.15;

/** 卵石微扰几何变体数量（兼顾自然差异与绘制批处理效率） */
const PEBBLE_VARIANTS = 6;
/** 前 3 帧优先保证首屏落叶顺滑渲染，之后开始分帧渐进预热 */
const PREP_START_FRAME = 3;

interface SurfacePerfProfile {
  isMobile: boolean;
  isLowTier: boolean;
  rtScale: number;
  antialias: boolean;
  stoneTexSize: number;
  spriteSize: number;
  pebbleSegments: number;
  pebbleDomeSteps: number;
  maxActiveRipples: number;
  underwaterBlur: number;
  settledFrameStride: number;
}

function detectPerfProfile(): SurfacePerfProfile {
  if (typeof window === 'undefined') {
    return {
      isMobile: false,
      isLowTier: false,
      rtScale: 0.78,
      antialias: true,
      stoneTexSize: 256,
      spriteSize: 192,
      pebbleSegments: 36,
      pebbleDomeSteps: 14,
      maxActiveRipples: 24,
      underwaterBlur: 1,
      settledFrameStride: 2,
    };
  }
  const isMobile = isMobileSurfaceMode();
  const cores = navigator.hardwareConcurrency ?? 8;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const isLowTier = isMobile || cores <= 4 || memory <= 4;

  if (isMobile) {
    return {
      isMobile: true,
      isLowTier: true,
      rtScale: 0.75,
      antialias: true,
      stoneTexSize: 192,
      spriteSize: 144,
      pebbleSegments: 24,
      pebbleDomeSteps: 10,
      maxActiveRipples: 10,
      underwaterBlur: 0,
      settledFrameStride: 3,
    };
  }

  if (isLowTier) {
    return {
      isMobile: false,
      isLowTier: true,
      rtScale: 0.62,
      antialias: true,
      stoneTexSize: 192,
      spriteSize: 160,
      pebbleSegments: 28,
      pebbleDomeSteps: 11,
      maxActiveRipples: 12,
      underwaterBlur: 0,
      settledFrameStride: 3,
    };
  }

  return {
    isMobile: false,
    isLowTier: false,
    rtScale: 0.78,
    antialias: true,
    stoneTexSize: 256,
    spriteSize: 192,
    pebbleSegments: 36,
    pebbleDomeSteps: 14,
    maxActiveRipples: 24,
    underwaterBlur: 1,
    settledFrameStride: 2,
  };
}

export interface WaterSceneHandle {
  setPhase(phase: EntrancePhase): void;
  setPieces(pieces: SurfacePiece[]): void;
  /** SVG 棋盘坐标 → 水面涟漪（scale 控制扩散范围倍率） */
  rippleAt(svgX: number, svgY: number, strength?: number, scale?: number): void;
  /** 棋子移动轨迹与落定水波（起点离位波 + 沿途尾波 + 落点主波） */
  moveRipple(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    options?: { captured?: boolean; config?: BoardThemeSurfaceRippleConfig }
  ): void;
  resize(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
}

function seeded(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function easeInOutCubic(t: number) {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function svgToWorld(x: number, y: number) {
  return new THREE.Vector3((x - SVG_CENTER_X) / SVG_UNIT, 0, (y - SVG_CENTER_Y) / SVG_UNIT);
}

let cachedLeafCanvas: HTMLCanvasElement | null = null;

/** 程序化绘制真实感竹叶贴图：披针形叶身、平行叶脉、中脉、斑点与枯黄叶尖（画布模块级缓存） */
function createLeafTexture(): THREE.CanvasTexture {
  if (!cachedLeafCanvas) {
    const w = 512;
    const h = 112;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d')!;
    const cy = h / 2;

    const outline = new Path2D();
    outline.moveTo(20, cy);
    outline.bezierCurveTo(110, cy - 50, 330, cy - 34, 506, cy - 1);
    outline.bezierCurveTo(330, cy + 30, 110, cy + 46, 20, cy);
    outline.closePath();

    g.strokeStyle = '#6b7f3a';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(3, cy + 3);
    g.quadraticCurveTo(12, cy + 1, 24, cy);
    g.stroke();

    g.save();
    g.clip(outline);

    const body = g.createLinearGradient(0, 0, w, 0);
    body.addColorStop(0, '#2c652c');
    body.addColorStop(0.35, '#3d873a');
    body.addColorStop(0.75, '#589944');
    body.addColorStop(1, '#a1a34e');
    g.fillStyle = body;
    g.fillRect(0, 0, w, h);

    const edges = g.createLinearGradient(0, 0, 0, h);
    edges.addColorStop(0, 'rgba(12,36,14,0.5)');
    edges.addColorStop(0.42, 'rgba(12,36,14,0)');
    edges.addColorStop(0.58, 'rgba(12,36,14,0)');
    edges.addColorStop(1, 'rgba(12,36,14,0.55)');
    g.fillStyle = edges;
    g.fillRect(0, 0, w, h);

    const sheen = g.createLinearGradient(0, cy - 40, 0, cy);
    sheen.addColorStop(0, 'rgba(220,255,200,0)');
    sheen.addColorStop(1, 'rgba(220,255,200,0.14)');
    g.fillStyle = sheen;
    g.fillRect(0, cy - 40, w, 40);

    for (let k = 1; k <= 7; k++) {
      for (const side of [-1, 1]) {
        g.beginPath();
        g.moveTo(22, cy);
        g.bezierCurveTo(120, cy + side * k * 5.6, 320, cy + side * k * 4.2, 504, cy);
        g.strokeStyle = `rgba(205,238,175,${0.17 - k * 0.014})`;
        g.lineWidth = 0.9;
        g.stroke();
      }
    }

    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 70; i++) {
      const x = 40 + rnd() * 440;
      g.beginPath();
      g.moveTo(x, cy - 30);
      g.lineTo(x + 2, cy + 30);
      g.strokeStyle = 'rgba(200,235,170,0.035)';
      g.lineWidth = 0.8;
      g.stroke();
    }
    for (let i = 0; i < 480; i++) {
      const x = 20 + rnd() * 480;
      const y = cy + (rnd() - 0.5) * 80;
      g.fillStyle =
        rnd() < 0.82
          ? `rgba(18,42,18,${0.05 + rnd() * 0.08})`
          : `rgba(172,160,72,${0.08 + rnd() * 0.12})`;
      g.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 1.5);
    }

    const tip = g.createRadialGradient(504, cy, 0, 504, cy, 80);
    tip.addColorStop(0, 'rgba(176,152,70,0.6)');
    tip.addColorStop(1, 'rgba(176,152,70,0)');
    g.fillStyle = tip;
    g.fillRect(410, 0, 102, h);

    g.beginPath();
    g.moveTo(20, cy);
    g.bezierCurveTo(150, cy - 1.5, 350, cy - 1, 506, cy);
    g.strokeStyle = 'rgba(226,246,190,0.78)';
    g.lineWidth = 2.6;
    g.stroke();
    g.beginPath();
    g.moveTo(24, cy + 2);
    g.bezierCurveTo(150, cy + 1.2, 350, cy + 0.8, 500, cy + 0.6);
    g.strokeStyle = 'rgba(36,66,28,0.35)';
    g.lineWidth = 1;
    g.stroke();

    g.restore();

    g.strokeStyle = 'rgba(190,226,150,0.5)';
    g.lineWidth = 1.2;
    g.stroke(outline);

    cachedLeafCanvas = canvas;
  }

  const texture = new THREE.CanvasTexture(cachedLeafCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** 叶片几何：沿长度方向下垂、沿宽度方向微微内卷并带轻微扭转 */
function createLeafGeometry(isLowTier: boolean): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 112 / 512, isLowTier ? 18 : 28, isLowTier ? 3 : 4);
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2;
    const v = pos.getY(i) / (56 / 512);
    const z = 0.055 * u * u + 0.022 * v * v + 0.018 * u * v;
    pos.setZ(i, z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const WORLD_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const BED_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uShallow;
uniform vec3 uDeep;
varying vec3 vWorld;

float caustic(vec2 p, float t) {
  vec2 q = p;
  float c = 0.0;
  for (int i = 0; i < 3; i++) {
    q += vec2(sin(q.y * 1.7 + t), cos(q.x * 1.9 - t * 1.1)) * 0.38;
    c += abs(sin(q.x * 3.0 + t) * sin(q.y * 3.2 - t * 0.8));
  }
  c /= 3.0;
  return pow(1.0 - c, 6.0);
}

void main() {
  vec2 p = vWorld.xz;
  float r = length(p / vec2(3.4, 3.8));
  vec3 col = mix(uShallow, uDeep, smoothstep(0.15, 1.35, r));
  float c = caustic(p * 1.15, uTime * 0.55) + caustic(p * 0.7 + 3.1, uTime * 0.4) * 0.6;
  col += vec3(0.85, 1.0, 0.88) * c * 0.24;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function buildWaterFrag(maxRipples: number): string {
  return /* glsl */ `
uniform float uTime;
uniform vec4 uRipples[${maxRipples}];
uniform float uRippleScales[${maxRipples}];
uniform int uRippleCount;
uniform sampler2D uScene;
uniform sampler2D uDepthTex;
uniform mat4 uInvViewProj;
uniform vec2 uResolution;
uniform vec3 uTint;
uniform vec3 uSkyLow;
uniform vec3 uSkyHigh;
uniform float uUnderwaterBlur;
varying vec3 vWorld;

vec2 heightGrad(vec2 p) {
  vec2 g = vec2(0.0);
  g.x += 2.4 * 0.008 * cos(p.x * 2.4 + uTime * 0.75);
  g += vec2(0.55, 3.1) * 0.0065 * cos(p.y * 3.1 - uTime * 0.6 + p.x * 0.55);
  g += vec2(1.2, -0.95) * 5.2 * 0.0022 * cos((p.x * 1.2 - p.y * 0.95) * 5.2 + uTime * 1.45);
  g += vec2(0.9, 0.38) * 9.5 * 0.0009 * cos((p.x * 0.9 + p.y * 0.38) * 9.5 - uTime * 2.0);
  for (int i = 0; i < ${maxRipples}; i++) {
    if (i >= uRippleCount) break;
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (age < 0.0 || age > 4.2) continue;
    float sc = max(uRippleScales[i], 0.4);
    float ringR = age * (0.56 * sc);
    float maxReach = ringR + 0.85 * sc;
    vec2 delta = p - r.xy;
    if (abs(delta.x) > maxReach || abs(delta.y) > maxReach) continue;
    float d = max(length(delta), 1e-4);
    float invSc = 1.0 / sc;
    float u = (d - ringR) * invSc;
    if (abs(u) > 0.85) continue;
    float decayD = 1.9 * invSc;
    float env = exp(-u * u * 10.0 - age * (1.05 * invSc)) / (1.0 + d * decayD);
    float phase = u * 24.0;
    float dEnv = -20.0 * u * invSc - decayD / (1.0 + d * decayD);
    float dh = r.w * 0.032 * env * (24.0 * invSc * cos(phase) + sin(phase) * dEnv);
    g += dh * delta / d;
  }
  return g;
}

vec3 worldFromDepth(vec2 uv, float depthVal) {
  vec4 ndc = vec4(uv * 2.0 - 1.0, depthVal * 2.0 - 1.0, 1.0);
  vec4 world = uInvViewProj * ndc;
  return world.xyz / max(world.w, 1e-5);
}

void main() {
  vec2 p = vWorld.xz;
  vec2 grad = heightGrad(p);
  vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));

  vec3 V = normalize(cameraPosition - vWorld);
  float fresnel = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 4.0);

  vec2 suv = gl_FragCoord.xy / uResolution;
  vec2 rawUv = clamp(suv + n.xz * 0.068, 0.001, 0.999);
  float dSample = texture2D(uDepthTex, rawUv).x;
  vec3 underWorld = worldFromDepth(rawUv, dSample);

  // 若折射采样落到了已破水石子干顶（高于水面），回退使用当前像素深度，防止破水石边产生折射渗晕
  vec2 finalUv = rawUv;
  if (underWorld.y > vWorld.y - 0.002) {
    finalUv = clamp(suv, 0.001, 0.999);
    dSample = texture2D(uDepthTex, finalUv).x;
    underWorld = worldFromDepth(finalUv, dSample);
  }

  // 真实水厚（米）：水下河石、沉叶与水底共享同一套物理光学吸收与散射
  float thick = max(0.0, vWorld.y - underWorld.y);
  vec3 refracted = texture2D(uScene, finalUv).rgb;
  if (uUnderwaterBlur > 0.5 && thick > 0.03) {
    float spread = clamp(thick * 0.0055, 0.0, 0.002);
    vec3 s1 = texture2D(uScene, clamp(finalUv + vec2(spread, spread * 0.5), 0.001, 0.999)).rgb;
    vec3 s2 = texture2D(uScene, clamp(finalUv - vec2(spread, spread * 0.5), 0.001, 0.999)).rgb;
    refracted = refracted * 0.5 + (s1 + s2) * 0.25;
  }

  // Beer-Lambert 指数光谱吸收：深水处沉入碧潭暗影，退水后澄澈清浅、水下沉叶与入场浅绿完全一致
  vec3 absorb = exp(-thick * vec3(4.2, 2.0, 2.5));
  vec3 scatter = vec3(0.42, 0.68, 0.57);
  vec3 underwater = mix(scatter, refracted * absorb * uTint, exp(-thick * 2.0));

  vec3 R = reflect(-V, n);
  vec3 sky = mix(uSkyLow, uSkyHigh, clamp(R.y, 0.0, 1.0));

  vec3 L = normalize(vec3(-0.35, 1.0, 0.45));
  float slopeLight = dot(n.xz, normalize(L.xz));
  float facing = max(dot(reflect(-L, n), V), 0.0);
  float spec = pow(facing, 120.0) * 1.15 + pow(facing, 20.0) * 0.16;

  vec3 col = mix(underwater, sky, 0.18 + fresnel * 0.62) + spec;
  col += vec3(0.90, 0.99, 0.95) * max(slopeLight, 0.0) * 0.28;
  col = mix(col, vec3(0.18, 0.42, 0.33), clamp(-slopeLight * 0.18, 0.0, 0.22));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
}

interface LeafRuntime {
  def: WaterLeaf;
  mesh: THREE.Mesh;
  land: THREE.Vector3;
  yaw: number;
  height: number;
  drift: THREE.Vector2;
  swayDir: THREE.Vector2;
  swayAmp: number;
  freq: number;
  phase: number;
  spin: number;
  landedAt: number | null;
}

interface StoneRuntime {
  id: string;
  group: THREE.Group;
  yTop: number;
  yShoulder: number;
  yOffset: number;
  worldX: number;
  worldZ: number;
  rippled: boolean;
}

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const Q_FLAT = new THREE.Quaternion().setFromAxisAngle(AXIS_X, -Math.PI / 2);

export function createWaterScene(
  canvas: HTMLCanvasElement,
  initialPhase: EntrancePhase,
  onSpawnSync?: (sync: SurfaceSpawnSync) => void,
  onSpritesBaked?: (sprites: Record<string, string>) => void,
  onFirstFrame?: () => void
): WaterSceneHandle {
  const perf = detectPerfProfile();

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: perf.antialias,
    alpha: false,
    powerPreference: perf.isMobile ? 'default' : 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  // 移动端不绘制 3D PBR 河石，跳过 PMREM 立方体卷积省下首帧初始化与显存开销
  const envMap = perf.isMobile ? null : createPondEnvMap(renderer);
  if (envMap) scene.environment = envMap.texture;
  const camera = new THREE.PerspectiveCamera(FOV, 592 / 660, 0.05, 100);

  // 与 stoneAssets.bakeStoneSprites 完全共用一套三点自然天光，确保 3D 与 2D 烘焙零色差
  const hemi = new THREE.HemisphereLight(
    STONE_LIGHT_CONFIG.hemiSky,
    STONE_LIGHT_CONFIG.hemiGround,
    STONE_LIGHT_CONFIG.hemiIntensity
  );
  const sun = new THREE.DirectionalLight(
    STONE_LIGHT_CONFIG.sunColor,
    STONE_LIGHT_CONFIG.sunIntensity
  );
  sun.position.copy(STONE_LIGHT_CONFIG.sunPos);
  const rim = new THREE.DirectionalLight(
    STONE_LIGHT_CONFIG.rimColor,
    STONE_LIGHT_CONFIG.rimIntensity
  );
  rim.position.copy(STONE_LIGHT_CONFIG.rimPos);
  for (const light of [hemi, sun, rim]) {
    light.layers.enableAll();
    scene.add(light);
  }

  const deep = new THREE.Color('#a6d5bc');
  const depthTexture = new THREE.DepthTexture(2, 2, THREE.UnsignedIntType);
  const renderTarget = new THREE.WebGLRenderTarget(2, 2, {
    type: perf.isLowTier ? THREE.UnsignedByteType : THREE.HalfFloatType,
    depthBuffer: true,
    depthTexture,
  });

  const bedMaterial = new THREE.ShaderMaterial({
    vertexShader: WORLD_VERT,
    fragmentShader: BED_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color('#e5f5ea') },
      uDeep: { value: deep.clone() },
    },
  });
  const bedGeometry = new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2);
  const bed = new THREE.Mesh(bedGeometry, bedMaterial);
  bed.position.y = -0.36;
  bed.layers.set(LAYER_UNDER);
  scene.add(bed);

  const ripples = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0));
  const liveRipples = Array.from({ length: perf.maxActiveRipples }, () => new THREE.Vector4(0, 0, -100, 0));
  const rippleScales = new Float32Array(MAX_RIPPLES).fill(1);
  const liveRippleScales = new Float32Array(perf.maxActiveRipples).fill(1);
  let rippleCursor = 0;
  const invViewProj = new THREE.Matrix4();
  const viewProj = new THREE.Matrix4();

  const waterMaterial = new THREE.ShaderMaterial({
    vertexShader: WORLD_VERT,
    fragmentShader: buildWaterFrag(perf.maxActiveRipples),
    uniforms: {
      uTime: { value: 0 },
      uRipples: { value: liveRipples },
      uRippleScales: { value: liveRippleScales },
      uRippleCount: { value: 0 },
      uScene: { value: renderTarget.texture },
      uDepthTex: { value: depthTexture },
      uInvViewProj: { value: invViewProj },
      uResolution: { value: new THREE.Vector2(2, 2) },
      uTint: { value: new THREE.Color('#effaf3') },
      uSkyLow: { value: new THREE.Color('#dff3e7') },
      uSkyHigh: { value: new THREE.Color('#ffffff') },
      uUnderwaterBlur: { value: perf.underwaterBlur },
    },
  });
  const waterGeometry = new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.layers.set(LAYER_ABOVE);
  scene.add(water);

  const leafTexture = createLeafTexture();
  const leafGeometry = createLeafGeometry(perf.isLowTier);
  const leafMaterials: THREE.Material[] = [];

  const leaves: LeafRuntime[] = WATER_LEAVES.map((def) => {
    const material = new THREE.MeshStandardMaterial({
      map: leafTexture,
      color: new THREE.Color(def.tint),
      roughness: 0.48,
      metalness: 0,
      side: THREE.DoubleSide,
      transparent: true,
      alphaTest: 0.04,
      depthWrite: true,
    });
    leafMaterials.push(material);
    const mesh = new THREE.Mesh(leafGeometry, material);
    const length = 0.78 * def.scale;
    mesh.scale.setScalar(length);
    scene.add(mesh);

    const r = (k: number) => seeded(def.id * 17 + k);
    const swayAngle = r(1) * Math.PI * 2;
    return {
      def,
      mesh,
      land: svgToWorld(def.x, def.y),
      yaw: THREE.MathUtils.degToRad(-def.rotate),
      height: 1.9 + r(2) * 1.1,
      drift: new THREE.Vector2((r(3) - 0.5) * 1.2, -0.4 - r(4) * 0.6),
      swayDir: new THREE.Vector2(Math.cos(swayAngle), Math.sin(swayAngle)),
      swayAmp: 0.28 + r(5) * 0.22,
      freq: 1.3 + r(6) * 0.8,
      phase: r(7) * Math.PI * 2,
      spin: (r(8) - 0.5) * 5,
      landedAt: null,
    };
  });

  // 按圆肩高度透视校正，确保 3D 卵石轮廓精准对准 SVG 格点（移动端走快速 2D 河石路径，跳过卵石网格构造）
  const pieceF = FINAL_HEIGHT / (FINAL_HEIGHT - PIECE_SHOULDER_Y);
  const pieceRadius = STONE_SVG_RADIUS / pieceF;
  const pebbleGeometries = perf.isMobile
    ? []
    : Array.from({ length: PEBBLE_VARIANTS }, (_, idx) =>
        createPebbleGeometry(pieceRadius, idx * 1.9, perf.pebbleSegments, perf.pebbleDomeSteps)
      );

  const shadowGeometry = new THREE.PlaneGeometry(pieceRadius * 2.48, pieceRadius * 2.48);
  shadowGeometry.rotateX(-Math.PI / 2);
  const shadowTexture = createStoneShadowTexture();
  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });

  // 延迟分帧生成红/黑基础石纹贴图，彻底消除首帧 300~600ms 主线程阻塞
  let redBaseMaps: BaseStoneMaps | null = null;
  let blackBaseMaps: BaseStoneMaps | null = null;

  const stoneUniforms: StoneShaderUniforms = {
    uWaterY: { value: WATER_HIGH_Y },
    uDryProgress: { value: 0 },
    uInkReveal: { value: 0 },
    uTime: { value: 0 },
  };

  const carvedCache = new Map<string, CarvedFaceTextures>();
  const stoneMaterials = new Map<string, RiverStoneMaterial>();
  const pendingUploads: THREE.Texture[] = [shadowTexture];

  const ensureRedBase = (): BaseStoneMaps => {
    if (!redBaseMaps) {
      redBaseMaps = createBaseStoneMaps('red', perf.stoneTexSize);
      pendingUploads.push(redBaseMaps.albedo, redBaseMaps.roughness);
    }
    return redBaseMaps;
  };

  const ensureBlackBase = (): BaseStoneMaps => {
    if (!blackBaseMaps) {
      blackBaseMaps = createBaseStoneMaps('black', perf.stoneTexSize);
      pendingUploads.push(blackBaseMaps.albedo, blackBaseMaps.roughness);
    }
    return blackBaseMaps;
  };

  const getCarvedFor = (side: PieceSide, label: string): CarvedFaceTextures => {
    const key = `${side}:${label}`;
    let c = carvedCache.get(key);
    if (!c) {
      const base = side === 'red' ? ensureRedBase() : ensureBlackBase();
      c = createCarvedFaceTextures(label, base, side);
      carvedCache.set(key, c);
      pendingUploads.push(c.normalMap, c.carveMap);
    }
    return c;
  };

  const getMaterialFor = (side: PieceSide, label: string): RiverStoneMaterial => {
    const key = `${side}:${label}`;
    let mat = stoneMaterials.get(key);
    if (!mat) {
      const base = side === 'red' ? ensureRedBase() : ensureBlackBase();
      const carved = getCarvedFor(side, label);
      mat = createRiverStoneMaterial(side, base, carved, stoneUniforms, perf.isLowTier);
      stoneMaterials.set(key, mat);
      warmupPending = true;
    }
    return mat;
  };

  const stones: StoneRuntime[] = [];
  let stoneKey = '';
  let latestPieces: SurfacePiece[] = [];
  let stonesDirty = false;
  let warmupPending = true;
  let facePrepCursor = 0;
  let incrementalBaker: IncrementalStoneBaker | null = null;
  let spritesBakedDispatched = false;

  // 若已存在缓存烘焙贴图，立即通知外层（跳过重复烘焙）
  const preCachedSprites = getCachedStoneSprites();
  if (preCachedSprites) {
    spritesBakedDispatched = true;
    onSpritesBaked?.(preCachedSprites);
  }

  const syncStones = (pieces: SurfacePiece[]) => {
    const key = pieces.map((p) => `${p.id}:${p.label}:${p.svgX}:${p.svgY}:${p.side}`).join('|');
    if (key === stoneKey) return;
    stoneKey = key;
    for (const s of stones) scene.remove(s.group);
    stones.length = 0;

    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];
      const world = svgToWorld(piece.svgX, piece.svgY);
      // 模拟溪底卵石自然高低微差（[0, 0.013]），使拱顶最高不越 WATER_HIGH_Y 且退水时错落破水激起小涟漪
      const distNorm = Math.min(1, Math.hypot(world.x / 2.6, world.z / 3.0));
      const organicJitter =
        seeded(i * 13.7 + piece.svgX * 0.1 + piece.svgY * 0.17) * 0.006;
      const yOffset = Math.max(0, (1 - distNorm) * 0.007 + organicJitter);

      const group = new THREE.Group();
      const wx = world.x / pieceF;
      const wz = world.z / pieceF;
      group.position.set(wx, yOffset, wz);

      const geo = pebbleGeometries[i % PEBBLE_VARIANTS];
      const mat = getMaterialFor(piece.side, piece.label);
      const stoneMesh = new THREE.Mesh(geo, mat);
      stoneMesh.layers.set(LAYER_ABOVE);
      stoneMesh.renderOrder = 2;

      const shadowMesh = new THREE.Mesh(shadowGeometry, shadowMaterial);
      shadowMesh.position.set(0.015 / pieceF, -yOffset + 0.0015, 0.036 / pieceF);
      shadowMesh.layers.set(LAYER_ABOVE);
      shadowMesh.renderOrder = 1;

      group.add(shadowMesh, stoneMesh);
      group.visible = false;
      scene.add(group);
      stones.push({
        id: piece.id,
        group,
        yTop: PIECE_TOP_Y + yOffset,
        yShoulder: PIECE_SHOULDER_Y + yOffset,
        yOffset,
        worldX: wx,
        worldZ: wz,
        rippled: false,
      });
    }
    warmupPending = true;
  };

  const compileFor = (target: THREE.WebGLRenderTarget | null, objects: THREE.Object3D[]) => {
    renderer.setRenderTarget(target);
    for (const obj of objects) renderer.compile(obj, camera, scene);
    renderer.setRenderTarget(null);
  };

  // 仅预编译唯一着色器变体（bed / 1枚落叶 / water / 1枚红石 / 1枚黑石），避免遍历全盘 41 个对象造成长卡顿
  const warmup = () => {
    warmupPending = false;
    const sampleLeaf = leaves[0]?.mesh;
    const underTargets: THREE.Object3D[] = sampleLeaf ? [bed, sampleLeaf] : [bed];
    compileFor(renderTarget, underTargets);

    const aboveTargets: THREE.Object3D[] = sampleLeaf ? [water, sampleLeaf] : [water];
    let hasRed = false;
    let hasBlack = false;
    for (let i = 0; i < latestPieces.length && (!hasRed || !hasBlack); i++) {
      const s = stones[i];
      if (!s) continue;
      if (latestPieces[i].side === 'red' && !hasRed) {
        hasRed = true;
        aboveTargets.push(s.group);
      } else if (latestPieces[i].side === 'black' && !hasBlack) {
        hasBlack = true;
        aboveTargets.push(s.group);
      }
    }
    compileFor(null, aboveTargets);
  };

  const flushUploads = (max: number) => {
    for (let i = 0; i < max && pendingUploads.length > 0; i++) {
      renderer.initTexture(pendingUploads.shift()!);
    }
  };

  const stepBakeSprites = (count: number) => {
    if (spritesBakedDispatched) return;
    const existing = getCachedStoneSprites();
    if (existing) {
      spritesBakedDispatched = true;
      onSpritesBaked?.(existing);
      return;
    }
    if (perf.isMobile || !envMap) {
      const baked = bakeFast2DStoneSprites(
        ensureRedBase(),
        ensureBlackBase(),
        perf.spriteSize
      );
      spritesBakedDispatched = true;
      onSpritesBaked?.(baked);
      return;
    }
    if (!incrementalBaker) {
      incrementalBaker = createIncrementalStoneBaker(
        renderer,
        envMap.texture,
        getMaterialFor,
        stoneUniforms,
        shadowTexture,
        perf.spriteSize
      );
    }
    const done = incrementalBaker.step(count);
    if (done) {
      incrementalBaker = null;
      spritesBakedDispatched = true;
      onSpritesBaked?.(done);
    }
  };

  /**
   * 分帧渐进预热状态机：
   * - 移动端：仅在 fall 阶段分 3 帧生成基础石纹 + 零 readPixels 2D 河石贴图，跳过 32 枚 3D PBR 石子构建；
   * - 桌面端：在 fall 阶段分帧完成 14 种法线 + 最小着色器编译 + 单遍 4x4 图集烘焙；
   *   pull 镜头拉远阶段严格暂停后台预热，确保缩放与绘线零卡顿零闪屏。
   */
  const runIncrementalPrep = (urgent: boolean) => {
    // 1. 红方基础石纹
    if (!redBaseMaps) {
      ensureRedBase();
      if (!urgent) return;
    }
    // 2. 黑方基础石纹
    if (!blackBaseMaps) {
      ensureBlackBase();
      if (!urgent) return;
    }

    // 移动端快速通道：仅生成 2D 河石贴图，完全不构建 3D 石子与法线贴图
    if (perf.isMobile) {
      if (!spritesBakedDispatched) {
        stepBakeSprites(ALL_XIANGQI_FACES.length);
      }
      return;
    }

    // 3. 逐帧生成 14 种棋面法线/刻槽贴图与材质（每帧 1 枚，urgent 时一次补齐）
    if (facePrepCursor < ALL_XIANGQI_FACES.length) {
      const limit = urgent ? ALL_XIANGQI_FACES.length : facePrepCursor + 1;
      for (; facePrepCursor < limit; facePrepCursor++) {
        const f = ALL_XIANGQI_FACES[facePrepCursor];
        getMaterialFor(f.side, f.label);
      }
      if (!urgent) return;
    }
    // 4. 组装 32 枚棋子网格并编译最小唯一着色器变体
    if (stonesDirty && phase !== 'done') {
      stonesDirty = false;
      syncStones(latestPieces);
      if (!urgent) return;
    }
    if (warmupPending && stones.length > 0) {
      warmup();
      if (!urgent) return;
    }
    // 5. 单遍 4x4 图集烘焙 + 分帧 PNG 切片（每帧 2 枚，仅 1 次 readPixels）
    if (!spritesBakedDispatched) {
      stepBakeSprites(urgent ? ALL_XIANGQI_FACES.length : 2);
      if (!urgent) return;
    }
    // 6. 平滑上传剩余贴图
    flushUploads(urgent ? Infinity : 1);
  };

  let waterLevel = initialPhase === 'done' ? WATER_REST_Y : WATER_HIGH_Y;

  const clockStart = performance.now();
  let phase = initialPhase;
  let fallStart = initialPhase === 'fall' ? clockStart : -Infinity;
  let pullStart = initialPhase === 'pull' ? clockStart : -Infinity;
  let spawnStart = initialPhase === 'spawn' ? clockStart : 0;
  let lastDisturbance = clockStart;
  if (initialPhase !== 'fall') {
    for (const leaf of leaves) leaf.landedAt = -Infinity;
  }

  const qYaw = new THREE.Quaternion();
  const qRoll = new THREE.Quaternion();
  const qPitch = new THREE.Quaternion();
  const camTarget = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const perPieceRatioBuf: Record<string, number> = {};
  const sizeScratch = new THREE.Vector2();

  const addRipple = (x: number, z: number, time: number, strength: number, scale = 1) => {
    ripples[rippleCursor].set(x, z, time, strength);
    rippleScales[rippleCursor] = Math.max(0.6, Math.min(1.45, scale));
    rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
    const nowMs = performance.now();
    const nowSec = (nowMs - clockStart) / 1000;
    const delayMs = Math.max(0, (time - nowSec) * 1000);
    lastDisturbance = Math.max(lastDisturbance, nowMs + delayMs);
  };

  // 按最新写入倒序收集活跃涟漪，受 perf.maxActiveRipples 上限保护，防止 32 圈叠加拖垮移动端片元着色器
  const packRipples = (time: number) => {
    let n = 0;
    const cap = perf.maxActiveRipples;
    for (let step = 1; step <= MAX_RIPPLES && n < cap; step++) {
      const idx = (rippleCursor - step + MAX_RIPPLES) % MAX_RIPPLES;
      const r = ripples[idx];
      if (r.w > 0 && time >= r.z && time - r.z <= 4.2) {
        liveRipples[n].copy(r);
        liveRippleScales[n] = rippleScales[idx];
        n++;
      }
    }
    waterMaterial.uniforms.uRippleCount.value = n;
  };

  const updateLeaves = (now: number, time: number) => {
    const fallElapsed = now - fallStart;
    const landSurfaceY = WATER_HIGH_Y + 0.022;
    for (const leaf of leaves) {
      const { mesh, land } = leaf;
      const t = (fallElapsed - leaf.def.delay) / leaf.def.duration;

      if (leaf.landedAt === null && t < 0) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;

      if (leaf.landedAt === null && t < 1) {
        const k = 1 - t;
        const wave = 2 * Math.PI * leaf.freq * t + leaf.phase;
        const swing = Math.sin(wave);
        const sway = leaf.swayAmp * Math.pow(k, 0.8) * swing;
        mesh.position.set(
          land.x + leaf.swayDir.x * sway + leaf.drift.x * k,
          landSurfaceY + leaf.height * Math.pow(k, 1.15),
          land.z + leaf.swayDir.y * sway + leaf.drift.y * k
        );
        qYaw.setFromAxisAngle(AXIS_Y, leaf.yaw + leaf.spin * k * k);
        qRoll.setFromAxisAngle(AXIS_X, 1.15 * swing * Math.pow(k, 1.1));
        qPitch.setFromAxisAngle(AXIS_Y, 0.55 * Math.cos(wave) * k);
        mesh.quaternion.copy(qYaw).multiply(Q_FLAT).multiply(qRoll).multiply(qPitch);
        mesh.layers.set(LAYER_ABOVE);
        continue;
      }

      if (leaf.landedAt === null) {
        leaf.landedAt = now;
        addRipple(land.x, land.z, time, 0.78);
        addRipple(land.x, land.z, time + 0.32, 0.32);
      }

      const sink = Math.min(1, (now - leaf.landedAt) / LEAF_SINK_MS);
      const sinkEase = 1 - Math.pow(1 - sink, 3);
      const bob = Math.sin(time * 1.2 + leaf.def.id) * 0.004;
      mesh.position.set(
        land.x + Math.sin(time * 0.21 + leaf.def.id) * 0.02,
        THREE.MathUtils.lerp(landSurfaceY, LEAF_REST_Y, sinkEase) + bob,
        land.z + Math.cos(time * 0.17 + leaf.def.id) * 0.02
      );
      qYaw.setFromAxisAngle(AXIS_Y, leaf.yaw + Math.sin(time * 0.2 + leaf.def.id) * 0.05);
      qRoll.setFromAxisAngle(AXIS_X, Math.sin(time * 0.9 + leaf.def.id) * 0.04);
      mesh.quaternion.copy(qYaw).multiply(Q_FLAT).multiply(qRoll);
      mesh.layers.set(mesh.position.y > waterLevel - 0.004 ? LAYER_ABOVE : LAYER_UNDER);
    }
  };

  let mobileSpawnRippled = false;

  const updateWaterAndStones = (now: number, time: number) => {
    const spawnElapsed = phase === 'spawn' ? Math.max(0, now - spawnStart) : 0;

    if (phase === 'fall' || phase === 'pull') {
      waterLevel = WATER_HIGH_Y;
    } else if (phase === 'spawn') {
      waterLevel = spawnElapsed < SPAWN_DROP_MS ? spawnWaterY(spawnElapsed) : WATER_REST_Y;
    } else {
      waterLevel = WATER_REST_Y;
    }

    water.position.y = waterLevel;

    // 移动端不绘制 32 枚 3D PBR 石子，在水位退至拱顶时激起数圈轻柔涟漪即可配合 2D 河石柔滑浮现
    if (perf.isMobile) {
      if (phase === 'spawn' && !mobileSpawnRippled && waterLevel <= PIECE_TOP_Y) {
        mobileSpawnRippled = true;
        const step = Math.max(1, Math.floor(latestPieces.length / 6));
        for (let i = 0; i < latestPieces.length; i += step) {
          const p = latestPieces[i];
          const w = svgToWorld(p.svgX, p.svgY);
          addRipple(w.x, w.z, time + seeded(i * 5.1) * 0.22, 0.22);
        }
      }
      return;
    }

    // fall/pull 阶段与 done 阶段隐藏 3D 石子：先干净画出棋盘，进入 spawn 后再随水位退落由 Z-buffer 物理破水而出
    const showStones = phase === 'spawn';
    for (const s of stones) s.group.visible = showStones;

    if (phase === 'spawn') {
      // 第 2 拍：石子顶部破水时激起轻柔小涟漪（低性能设备隔子触发，避免 32 圈同时叠满片元着色器）
      for (let i = 0; i < stones.length; i++) {
        const s = stones[i];
        if (!s.rippled && waterLevel <= s.yTop) {
          s.rippled = true;
          if (!perf.isLowTier || i % 2 === 0) {
            const strength = 0.15 + seeded(i * 7.3) * 0.07;
            addRipple(s.worldX, s.worldZ, time, strength);
          }
        }
      }

      // 逐帧把每颗石子当前的真实破水截面比例回传给 SVG 墨线遮罩（复用对象避免每帧 GC）
      if (onSpawnSync && stones.length > 0) {
        const domeH = PIECE_TOP_Y - PIECE_SHOULDER_Y;
        let sumRatio = 0;
        for (let i = 0; i < stones.length; i++) {
          const s = stones[i];
          let ratio = 0;
          if (waterLevel <= s.yShoulder) {
            ratio = 1;
          } else if (waterLevel < s.yTop) {
            const h = (waterLevel - s.yShoulder) / domeH;
            const sinA = Math.pow(Math.min(1, Math.max(0, h)), 1 / 0.72);
            ratio = Math.sqrt(Math.max(0, 1 - sinA * sinA));
          }
          perPieceRatioBuf[s.id] = ratio;
          sumRatio += ratio;
        }
        onSpawnSync({
          emergeRatio: sumRatio / stones.length,
          perPieceRatio: perPieceRatioBuf,
        });
      }
    }

    if (!showStones) return;

    // 第 3 拍（湿 → 干，顶到边带噪声）与 第 4 拍（干后刻槽渗墨显字）
    const dryProgress =
      phase === 'spawn'
        ? smoothstep(SPAWN_DRY_START_MS, SPAWN_DRY_START_MS + SPAWN_DRY_MS, spawnElapsed)
        : 0;
    const inkReveal =
      phase === 'spawn'
        ? smoothstep(SPAWN_INK_START_MS, SPAWN_INK_START_MS + SPAWN_INK_MS, spawnElapsed)
        : 0;
    const shadowAlpha =
      phase === 'spawn'
        ? smoothstep(SPAWN_DROP_MS - 100, SPAWN_DRY_START_MS + SPAWN_DRY_MS * 0.85, spawnElapsed) *
          0.9
        : 0;

    shadowMaterial.opacity = shadowAlpha;
    stoneUniforms.uWaterY.value = waterLevel;
    stoneUniforms.uDryProgress.value = dryProgress;
    stoneUniforms.uInkReveal.value = inkReveal;
    stoneUniforms.uTime.value = time;
  };

  const updateCamera = (now: number) => {
    let u = 1;
    if (phase === 'fall') u = 0;
    else if (phase === 'pull') u = easeInOutCubic(Math.min(1, (now - pullStart) / ENTRANCE_PULL_MS));
    camera.position.lerpVectors(START_POS, FINAL_POS, u);
    camTarget.lerpVectors(START_TARGET, FINAL_TARGET, u);
    camUp.lerpVectors(UP_START, UP_FINAL, u).normalize();
    camera.up.copy(camUp);
    camera.lookAt(camTarget);
    camera.updateMatrixWorld();
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    invViewProj.copy(viewProj).invert();
  };

  let raf = 0;
  let frame = 0;
  let disposed = false;
  let lastResizeW = -1;
  let lastResizeH = -1;
  let lastResizePr = -1;
  let resizePending = false;
  let firstFrameRendered = false;

  const render = () => {
    if (disposed) return;
    raf = requestAnimationFrame(render);
    frame++;
    const now = performance.now();
    const leavesQuiet = leaves.every((l) => l.landedAt !== null && now - l.landedAt > 5000);
    const ripplesQuiet = now - lastDisturbance > 4500;
    const settled = phase === 'done' && leavesQuiet && ripplesQuiet && spritesBakedDispatched;
    if (settled && !resizePending && frame % perf.settledFrameStride !== 0) return;

    // 调整画布会清空默认帧缓冲，必须在同一次绘制中补上完整水面。
    if (resizePending) {
      resizePending = false;
      renderer.setDrawingBufferSize(lastResizeW, lastResizeH, lastResizePr);
      camera.aspect = lastResizeW / lastResizeH;
      camera.updateProjectionMatrix();
      renderer.getDrawingBufferSize(sizeScratch);
      renderTarget.setSize(
        Math.max(2, Math.round(sizeScratch.x * perf.rtScale)),
        Math.max(2, Math.round(sizeScratch.y * perf.rtScale))
      );
      waterMaterial.uniforms.uResolution.value.copy(sizeScratch);
    }

    // pull 阶段严格暂停后台预热与烘焙，避免镜头拉远 + 画线时发生 GPU 争抢与闪屏
    if (phase === 'spawn') {
      runIncrementalPrep(true);
    } else if (phase === 'done') {
      if (!spritesBakedDispatched) {
        runIncrementalPrep(false);
      }
    } else if (phase === 'fall' && frame >= PREP_START_FRAME) {
      runIncrementalPrep(false);
    }

    const time = (now - clockStart) / 1000;
    waterMaterial.uniforms.uTime.value = time;
    bedMaterial.uniforms.uTime.value = time;
    updateCamera(now);
    updateWaterAndStones(now, time);
    updateLeaves(now, time);
    packRipples(time);

    renderer.setClearColor(deep, 1);
    camera.layers.set(LAYER_UNDER);
    renderer.setRenderTarget(renderTarget);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    camera.layers.set(LAYER_ABOVE);
    renderer.render(scene, camera);
    if (!firstFrameRendered && lastResizeW > 0) {
      firstFrameRendered = true;
      onFirstFrame?.();
    }
  };
  raf = requestAnimationFrame(render);

  return {
    setPhase(next) {
      const now = performance.now();
      if (next === 'pull' && phase !== 'pull') pullStart = now;
      if (next === 'spawn' && phase !== 'spawn') {
        spawnStart = now;
        mobileSpawnRippled = false;
        for (const s of stones) s.rippled = false;
      }
      if (next !== 'fall') {
        for (const leaf of leaves) {
          if (
            leaf.landedAt === null &&
            (now - fallStart - leaf.def.delay) / leaf.def.duration < 1
          ) {
            leaf.landedAt = -Infinity;
          }
        }
      }
      phase = next;
    },
    setPieces(pieces) {
      latestPieces = pieces;
      stonesDirty = true;
    },
    rippleAt(svgX, svgY, strength = 0.7, scale = 1) {
      const land = svgToWorld(svgX, svgY);
      const time = (performance.now() - clockStart) / 1000;
      const s = Math.max(0.15, Math.min(1.3, strength));
      const sc = Math.max(0.6, Math.min(1.45, scale));
      const angle = Math.random() * Math.PI * 2;
      const ox = Math.cos(angle) * 0.045 * sc;
      const oz = Math.sin(angle) * 0.045 * sc;
      addRipple(land.x, land.z, time, s, sc);
      addRipple(land.x + ox, land.z + oz, time + 0.22 * sc, s * 0.42, sc);
      if (s > 0.52) {
        addRipple(land.x - ox * 1.1, land.z - oz * 1.1, time + 0.48 * sc, s * 0.22, sc);
      }
    },
    moveRipple(fromX, fromY, toX, toY, options) {
      const start = svgToWorld(fromX, fromY);
      const end = svgToWorld(toX, toY);
      const time = (performance.now() - clockStart) / 1000;
      const cfg = options?.config;
      const fromStrength = cfg?.moveFromStrength ?? 0.38;
      const baseToStrength = cfg?.moveToStrength ?? 0.96;
      const captureBoost = cfg?.captureBoost ?? 1.25;
      const maxTrailSteps = cfg?.moveTrailSteps ?? 4;
      const trailStrength = cfg?.moveTrailStrength ?? 0.36;
      const moveSec = Math.max(0.08, (cfg?.moveDurationMs ?? 240) / 1000);

      // 1. 起手离位微澜
      if (fromStrength > 0) {
        addRipple(start.x, start.z, time, Math.min(1.3, fromStrength));
      }

      // 2. 沿棋子滑行轨迹激起尾波
      const dist = Math.hypot(end.x - start.x, end.z - start.z);
      if (maxTrailSteps > 0 && dist >= 0.2) {
        const trailCount = Math.min(maxTrailSteps, Math.max(1, Math.floor(dist / 0.55)));
        for (let i = 1; i <= trailCount; i++) {
          const frac = i / (trailCount + 1);
          const wx = THREE.MathUtils.lerp(start.x, end.x, frac);
          const wz = THREE.MathUtils.lerp(start.z, end.z, frac);
          addRipple(wx, wz, time + frac * moveSec * 0.78, Math.min(1.3, trailStrength));
        }
      }

      // 3. 落定主波与余韵涟漪（吃子波幅加倍）
      const captured = Boolean(options?.captured);
      const landStrength = Math.max(
        0.15,
        Math.min(1.3, baseToStrength * (captured ? captureBoost : 1))
      );
      const landTime = time + moveSec * 0.85;
      addRipple(end.x, end.z, landTime, landStrength);
      addRipple(end.x + 0.04, end.z - 0.03, landTime + 0.2, landStrength * 0.45);
      if (captured || landStrength > 0.85) {
        addRipple(end.x - 0.05, end.z + 0.04, landTime + 0.42, landStrength * 0.24);
      }
    },
    resize(width, height, pixelRatio) {
      if (width <= 0 || height <= 0) return;
      if (width === lastResizeW && height === lastResizeH && pixelRatio === lastResizePr) {
        return;
      }
      lastResizeW = width;
      lastResizeH = height;
      lastResizePr = pixelRatio;
      resizePending = true;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      incrementalBaker?.dispose();
      incrementalBaker = null;
      scene.environment = null;
      envMap?.dispose();
      for (const s of stones) scene.remove(s.group);
      stones.length = 0;
      for (const g of pebbleGeometries) g.dispose();
      shadowGeometry.dispose();
      shadowTexture.dispose();
      shadowMaterial.dispose();
      redBaseMaps?.albedo.dispose();
      redBaseMaps?.roughness.dispose();
      blackBaseMaps?.albedo.dispose();
      blackBaseMaps?.roughness.dispose();
      for (const c of carvedCache.values()) {
        c.normalMap.dispose();
        c.carveMap.dispose();
      }
      carvedCache.clear();
      for (const m of stoneMaterials.values()) m.dispose();
      stoneMaterials.clear();
      bedGeometry.dispose();
      waterGeometry.dispose();
      leafGeometry.dispose();
      leafTexture.dispose();
      bedMaterial.dispose();
      waterMaterial.dispose();
      leafMaterials.forEach((m) => m.dispose());
      depthTexture.dispose();
      renderTarget.dispose();
      renderer.dispose();
    },
  };
}
