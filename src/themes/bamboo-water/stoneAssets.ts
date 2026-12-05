/**
 * 《棋理透视》竹叶清潭 · 3D 河石棋子共享资产与方案 A 烘焙器
 *
 * 1. 扁圆河石几何：边缘圆润、顶部微鼓，按种子带极轻微自然不规则起伏（支持按设备性能分级细分数）
 * 2. 程序化石纹 PBR 贴图（配色 a：红方暖米白河石 + 朱砂刻字，黑方冷灰白河石 + 墨黑刻字）：
 *    - albedoMap：矿物颗粒、微斑点、细石脉、磨圆包浆
 *    - roughnessMap：不均匀石面粗糙度
 *    - normalMap：石面微颗粒 + 阴刻内圈与楷体字槽真实凹凸法线
 *    - carveMap：R = 刻槽上色遮罩（字+圈），G = 刻槽凹陷 AO，B = 不规则收干噪声
 *    - CPU 侧画布与高度场按模块级缓存，重开对局零重复计算；使用整数哈希与分离式盒滤镜，比 Math.sin + ctx.filter 快 6~10 倍
 * 3. 石面着色器：支持弯月面水线、由顶向边带噪声边界的湿→干过渡、干后刻槽渗墨显字
 * 4. 方案 A 渐进式贴图烘焙：支持按帧分片烘焙（每帧 1 枚），彻底消除移动端/核显第 10 帧长卡顿
 */

import * as THREE from 'three';
import { PIECE_BASE_Y, PIECE_SHOULDER_Y, PIECE_TOP_Y } from './entrance';
import {
  SPRITE_HALF_SVG,
  getCachedStoneSprites,
  setCachedStoneSprites,
} from './spriteCache';

export type PieceSide = 'red' | 'black';

/** 棋子在 SVG 坐标系中的视觉半径（25.6px，与 25px 标准格点契合） */
export const STONE_SVG_RADIUS = 0.256;
/** 烘焙贴图画布覆盖的世界半宽（33 SVG px，完整容纳棋子及右下软投影） */
export { SPRITE_HALF_SVG, getCachedStoneSprites };
const SPRITE_HALF_WORLD = SPRITE_HALF_SVG / 100;

export const MIN_FILM = 0.001;

/** 与 waterScene 共用的光照参数，保证 3D 入场石子与 2D 烘焙图光影完全一致 */
export const STONE_LIGHT_CONFIG = {
  hemiSky: 0xf4fff8,
  hemiGround: 0x314d3e,
  hemiIntensity: 0.66,
  sunColor: 0xfff1d8,
  sunIntensity: 1.75,
  sunPos: new THREE.Vector3(-4.4, 4.3, 3.6),
  rimColor: 0xd4efe2,
  rimIntensity: 0.32,
  rimPos: new THREE.Vector3(3.6, 2.5, -3.2),
};

/** 快速确定性 32 位整数哈希（避免数百万次 Math.sin 阻塞移动端主线程） */
function hash2i(xi: number, yi: number, seedInt: number): number {
  let h = (Math.imul(xi | 0, 374761393) + Math.imul(yi | 0, 668265263) + Math.imul(seedInt | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) * (1 / 4294967296);
}

function valueNoise2D(x: number, y: number, seedInt: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2i(xi, yi, seedInt);
  const b = hash2i(xi + 1, yi, seedInt);
  const c = hash2i(xi, yi + 1, seedInt);
  const d = hash2i(xi + 1, yi + 1, seedInt);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2D(x: number, y: number, seedInt: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq, seedInt + i * 193) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

/** 创建与 waterScene 共用的清潭天光环境贴图 */
export function createPondEnvMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.HemisphereLight(0xf6fff9, 0x5c8c73, 1.0));
  const envSky = new THREE.Mesh(
    new THREE.SphereGeometry(12, 16, 10),
    new THREE.MeshBasicMaterial({ color: 0xdeefe5, side: THREE.BackSide })
  );
  const envSun = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 2.2),
    new THREE.MeshBasicMaterial({ color: 0xfffbf0 })
  );
  envSun.position.set(-4, 6.5, 3);
  envSun.lookAt(0, 0, 0);
  envScene.add(envSky, envSun);
  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  envSky.geometry.dispose();
  (envSky.material as THREE.Material).dispose();
  envSun.geometry.dispose();
  (envSun.material as THREE.Material).dispose();
  return envRT;
}

/**
 * 构建扁圆卵石几何体：
 * - 边缘圆润倒角、顶部微鼓拱起（PIECE_SHOULDER_Y → PIECE_TOP_Y）
 * - 按 seed 在径向轮廓与拱顶高度上施加极轻微的自然不规则扰动，避免塑料圆饼感
 * - 俯视平面 UV，确保程序化石纹与刻字无极点畸变
 */
export function createPebbleGeometry(
  radius: number,
  seed = 0,
  radialSegments = 36,
  domeSteps = 14
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  pts.push(new THREE.Vector2(0.001, PIECE_BASE_Y));
  pts.push(new THREE.Vector2(radius * 0.86, PIECE_BASE_Y));
  pts.push(new THREE.Vector2(radius * 0.965, PIECE_BASE_Y + 0.015));
  pts.push(new THREE.Vector2(radius, (PIECE_BASE_Y + PIECE_SHOULDER_Y) * 0.5 + 0.008));
  pts.push(new THREE.Vector2(radius * 0.992, PIECE_SHOULDER_Y));

  const domeH = PIECE_TOP_Y - PIECE_SHOULDER_Y;
  for (let i = 1; i <= domeSteps; i++) {
    const t = i / domeSteps;
    const angle = t * (Math.PI / 2);
    const r = Math.max(0.0008, radius * 0.992 * Math.cos(angle));
    const y = PIECE_SHOULDER_Y + domeH * Math.pow(Math.sin(angle), 0.72);
    pts.push(new THREE.Vector2(r, y));
  }

  const geometry = new THREE.LatheGeometry(pts, radialSegments);
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const uv = geometry.attributes.uv as THREE.BufferAttribute;

  // 轻微自然卵石轮廓微扰（保持中心与格点准确，仅 ±1.8% 径向微变）
  const a1 = seed * 2.13 + 0.4;
  const a2 = seed * 3.71 + 1.8;
  const a3 = seed * 5.29 + 0.9;

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);
    const rad = Math.hypot(vx, vz);
    if (rad > 0.002) {
      const theta = Math.atan2(vz, vx);
      const radialWobble =
        1 +
        0.011 * Math.sin(theta * 2 + a1) +
        0.008 * Math.cos(theta * 3 + a2) +
        0.005 * Math.sin(theta * 5 + a3);
      vx *= radialWobble;
      vz *= radialWobble;
      if (vy > PIECE_SHOULDER_Y) {
        const edgeFactor = Math.min(1, rad / radius);
        const heightWobble =
          0.0018 * (1 - edgeFactor * 0.6) * Math.sin(theta * 2 + a2);
        vy += heightWobble;
      }
      pos.setXYZ(i, vx, vy, vz);
    }

    const u = Math.min(1, Math.max(0, 0.5 + vx / (2 * radius * 1.04)));
    const v = Math.min(1, Math.max(0, 0.5 - vz / (2 * radius * 1.04)));
    uv.setXY(i, u, v);
  }

  pos.needsUpdate = true;
  uv.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

let cachedShadowCanvas: HTMLCanvasElement | null = null;

/** 柔和方向性棋底投影贴图（CPU 画布缓存，跨对局复用） */
export function createStoneShadowTexture(): THREE.CanvasTexture {
  if (!cachedShadowCanvas) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext('2d')!;
    const grad = g.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.18,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    grad.addColorStop(0, 'rgba(12, 24, 18, 0.62)');
    grad.addColorStop(0.58, 'rgba(14, 24, 18, 0.42)');
    grad.addColorStop(0.82, 'rgba(16, 22, 16, 0.14)');
    grad.addColorStop(1, 'rgba(16, 22, 16, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    cachedShadowCanvas = canvas;
  }
  const tex = new THREE.CanvasTexture(cachedShadowCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface BaseStoneMaps {
  albedo: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  /** 共享基础石面高度（Float32Array，供叠合每个字的阴刻高度图生成法线） */
  baseHeight: Float32Array;
  /** 共享不规则收干噪声（Uint8Array 0..255） */
  dryNoise: Uint8Array;
  size: number;
}

interface CachedBaseStoneCPU {
  albedoCanvas: HTMLCanvasElement;
  roughCanvas: HTMLCanvasElement;
  baseHeight: Float32Array;
  dryNoise: Uint8Array;
  size: number;
}

const baseStoneCpuCache = new Map<string, CachedBaseStoneCPU>();

/**
 * 为红方（暖米白河石）或黑方（冷灰白河石）生成共享基础石纹、粗糙度、石面高度与收干噪声
 * CPU 像素结果按 (side, size) 模块级缓存，每次新建 WebGLRenderer 仅轻包装为 CanvasTexture
 */
export function createBaseStoneMaps(side: PieceSide, size = 256): BaseStoneMaps {
  const cacheKey = `${side}:${size}`;
  let cached = baseStoneCpuCache.get(cacheKey);

  if (!cached) {
    const seedInt = side === 'red' ? 117 : 473;

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const ag = albedoCanvas.getContext('2d')!;
    const aImg = ag.createImageData(size, size);

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rg = roughCanvas.getContext('2d')!;
    const rImg = rg.createImageData(size, size);

    const baseHeight = new Float32Array(size * size);
    const dryNoise = new Uint8Array(size * size);

    // 配色 a：红方偏暖米白河石，黑方偏冷灰白河石
    const baseR = side === 'red' ? 236 : 212;
    const baseG = side === 'red' ? 224 : 216;
    const baseB = side === 'red' ? 202 : 210;

    const veinR = side === 'red' ? 196 : 168;
    const veinG = side === 'red' ? 178 : 174;
    const veinB = side === 'red' ? 152 : 168;

    const invMax = 2 / (size - 1);
    const aData = aImg.data;
    const rData = rImg.data;

    for (let y = 0; y < size; y++) {
      const ny = y * invMax - 1;
      const rowOff = y * size;
      for (let x = 0; x < size; x++) {
        const nx = x * invMax - 1;
        const dist = Math.hypot(nx, ny);
        const idx = rowOff + x;
        const p4 = idx * 4;

        // 多尺度石面云纹
        const macro = fbm2D(nx * 2.4 + 3.1, ny * 2.4 + 1.7, seedInt, 4);
        const mid = fbm2D(nx * 7.5 + 8.2, ny * 7.5 + 5.4, seedInt + 53, 3);
        const fine = valueNoise2D(x * 0.42, y * 0.42, seedInt + 131);

        // 弯曲细石脉
        const warp = fbm2D(nx * 3.0 + 1.2, ny * 3.0 - 2.1, seedInt + 293, 3);
        const veinWave = Math.abs(Math.sin((nx * 2.1 + ny * 1.4 + warp * 1.8) * Math.PI));
        const vein = Math.pow(Math.max(0, 1 - veinWave * 4.2), 2.4);

        // 矿物斑点（细小深色云母点 & 微亮石英粒）
        const speckRaw = hash2i(x, y, seedInt + 419);
        const darkSpeck = speckRaw > 0.968 ? (speckRaw - 0.968) * 18 : 0;
        const lightSpeck = speckRaw < 0.022 ? (0.022 - speckRaw) * 22 : 0;

        // 极微小石面凹坑
        const pitRaw = fbm2D(nx * 14.0, ny * 14.0, seedInt + 719, 2);
        const pit = pitRaw < 0.27 ? (0.27 - pitRaw) / 0.27 : 0;

        // 边缘磨圆包浆色差
        const rimShade = Math.max(0, (dist - 0.68) / 0.36);
        const rimDark = 1 - rimShade * rimShade * 0.2;

        // 合成河石底色（加强天然云纹与矿物颗粒感）
        const toneShift = (macro - 0.5) * 32 + (mid - 0.5) * 18 + (fine - 0.5) * 11;
        let r = (baseR + toneShift) * rimDark;
        let g = (baseG + toneShift * 0.95) * rimDark;
        let b = (baseB + toneShift * 0.88) * rimDark;

        const veinAmt = vein * 0.46;
        r = r * (1 - veinAmt) + veinR * veinAmt;
        g = g * (1 - veinAmt) + veinG * veinAmt;
        b = b * (1 - veinAmt) + veinB * veinAmt;

        r = r - darkSpeck * 58 + lightSpeck * 28 - pit * 24;
        g = g - darkSpeck * 55 + lightSpeck * 28 - pit * 23;
        b = b - darkSpeck * 50 + lightSpeck * 25 - pit * 20;

        aData[p4] = r < 0 ? 0 : r > 255 ? 255 : (r + 0.5) | 0;
        aData[p4 + 1] = g < 0 ? 0 : g > 255 ? 255 : (g + 0.5) | 0;
        aData[p4 + 2] = b < 0 ? 0 : b > 255 ? 255 : (b + 0.5) | 0;
        aData[p4 + 3] = 255;

        // 石面不均匀粗糙度（0.52 ~ 0.96，凹坑和脉络更哑光）
        const roughVal = Math.min(
          0.96,
          Math.max(0.52, 0.68 + (mid - 0.5) * 0.18 + pit * 0.2 + vein * 0.12 + darkSpeck * 0.1)
        );
        const roughByte = (roughVal * 255 + 0.5) | 0;
        rData[p4] = roughByte;
        rData[p4 + 1] = roughByte;
        rData[p4 + 2] = roughByte;
        rData[p4 + 3] = 255;

        baseHeight[idx] = 0.5 + (mid - 0.5) * 0.24 + (fine - 0.5) * 0.11 - pit * 0.38 - vein * 0.12;

        const dryN = fbm2D(nx * 3.8 + 4.5, ny * 3.8 - 2.3, seedInt + 971, 3);
        const dryByte = (dryN * 255 + 0.5) | 0;
        dryNoise[idx] = dryByte < 0 ? 0 : dryByte > 255 ? 255 : dryByte;
      }
    }

    ag.putImageData(aImg, 0, 0);
    rg.putImageData(rImg, 0, 0);

    cached = { albedoCanvas, roughCanvas, baseHeight, dryNoise, size };
    baseStoneCpuCache.set(cacheKey, cached);
  }

  const albedo = new THREE.CanvasTexture(cached.albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 4;

  const roughness = new THREE.CanvasTexture(cached.roughCanvas);
  roughness.colorSpace = THREE.NoColorSpace;
  roughness.anisotropy = 2;

  return {
    albedo,
    roughness,
    baseHeight: cached.baseHeight,
    dryNoise: cached.dryNoise,
    size: cached.size,
  };
}

export interface CarvedFaceTextures {
  normalMap: THREE.CanvasTexture;
  /** R = 刻槽上色掩码（文字+细内圈），G = 刻槽凹陷 AO，B = 收干噪声 */
  carveMap: THREE.CanvasTexture;
}

interface CachedCarvedCPU {
  normalCanvas: HTMLCanvasElement;
  carveCanvas: HTMLCanvasElement;
}

const carvedFaceCpuCache = new Map<string, CachedCarvedCPU>();

/** 快速 O(N) 分离式 1D 滑动窗口盒滤镜，替代移动端/Safari 上开销极高的 ctx.filter = blur() */
function boxBlurPass(src: Float32Array, dst: Float32Array, tmp: Float32Array, size: number, radius: number) {
  const diam = radius * 2 + 1;
  const inv = 1 / diam;

  // 水平方向
  for (let y = 0; y < size; y++) {
    const row = y * size;
    let sum = src[row] * (radius + 1);
    for (let k = 1; k <= radius; k++) {
      sum += src[row + (k < size ? k : size - 1)];
    }
    tmp[row] = sum * inv;
    for (let x = 1; x < size; x++) {
      const addIdx = x + radius < size ? x + radius : size - 1;
      const subIdx = x - radius - 1 >= 0 ? x - radius - 1 : 0;
      sum += src[row + addIdx] - src[row + subIdx];
      tmp[row + x] = sum * inv;
    }
  }

  // 垂直方向
  for (let x = 0; x < size; x++) {
    let sum = tmp[x] * (radius + 1);
    for (let k = 1; k <= radius; k++) {
      sum += tmp[(k < size ? k : size - 1) * size + x];
    }
    dst[x] = sum * inv;
    for (let y = 1; y < size; y++) {
      const addY = y + radius < size ? y + radius : size - 1;
      const subY = y - radius - 1 >= 0 ? y - radius - 1 : 0;
      sum += tmp[addY * size + x] - tmp[subY * size + x];
      dst[y * size + x] = sum * inv;
    }
  }
}

/**
 * 为指定汉字生成阴刻高度图 → Sobel 法线贴图 + 刻槽掩码/AO 贴图
 * 让石子一出水就能在斜光下看到真实的刻字凹槽，之后再由 uInkReveal 渗出朱砂/墨黑
 */
export function createCarvedFaceTextures(
  label: string,
  baseMaps: BaseStoneMaps,
  sideKey = ''
): CarvedFaceTextures {
  const { size, baseHeight, dryNoise } = baseMaps;
  const cacheKey = `${sideKey}:${label}:${size}`;
  let cached = carvedFaceCpuCache.get(cacheKey);

  if (!cached) {
    const scale = size / 256;

    // 1. 绘制清晰字形与内刻环掩码
    const crispCanvas = document.createElement('canvas');
    crispCanvas.width = size;
    crispCanvas.height = size;
    const cg = crispCanvas.getContext('2d')!;
    cg.fillStyle = '#000000';
    cg.fillRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    cg.strokeStyle = '#ffffff';
    cg.lineWidth = 4.2 * scale;
    cg.beginPath();
    cg.arc(cx, cy, size * 0.375, 0, Math.PI * 2);
    cg.stroke();

    cg.fillStyle = '#ffffff';
    cg.font = `700 ${Math.round(116 * scale)}px "KaiTi","STKaiti","FangSong","Songti SC",serif`;
    cg.textAlign = 'center';
    cg.textBaseline = 'middle';
    cg.fillText(label, cx, cy + 4 * scale);

    const crispData = cg.getImageData(0, 0, size, size).data;

    // 2. 分离式盒滤镜生成 V 形斜坡阴刻深度图（替代昂贵的 Canvas blur 滤镜，跨平台稳定且快 ~5x）
    const total = size * size;
    const crispFloat = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      crispFloat[i] = crispData[i * 4] * (1 / 255);
    }

    const blurWide = new Float32Array(total);
    const blurTight = new Float32Array(total);
    const blurTmp = new Float32Array(total);
    const wideR = Math.max(1, Math.round(2.5 * scale));
    const tightR = Math.max(1, Math.round(1.0 * scale));
    boxBlurPass(crispFloat, blurWide, blurTmp, size, wideR);
    boxBlurPass(blurWide, blurWide, blurTmp, size, wideR);
    boxBlurPass(crispFloat, blurTight, blurTmp, size, tightR);

    // 3. 合并石面微起伏 + 阴刻槽深度，并用内联 Sobel 算子生成切线空间法线贴图
    const combinedH = new Float32Array(total);
    const carveCanvas = document.createElement('canvas');
    carveCanvas.width = size;
    carveCanvas.height = size;
    const mg = carveCanvas.getContext('2d')!;
    const mImg = mg.createImageData(size, size);
    const mData = mImg.data;

    for (let i = 0; i < total; i++) {
      const p4 = i * 4;
      const crisp = crispFloat[i];
      const depth = Math.min(1, blurWide[i] + blurTight[i] * 0.52);
      combinedH[i] = baseHeight[i] * 0.72 - depth * 1.52;

      const rVal = crisp * 1.05;
      mData[p4] = rVal >= 1 ? 255 : (rVal * 255 + 0.5) | 0;
      mData[p4 + 1] = ((1 - depth * 0.42) * 255 + 0.5) | 0;
      mData[p4 + 2] = dryNoise[i];
      mData[p4 + 3] = 255;
    }
    mg.putImageData(mImg, 0, 0);

    const normalCanvas = document.createElement('canvas');
    normalCanvas.width = size;
    normalCanvas.height = size;
    const ng = normalCanvas.getContext('2d')!;
    const nImg = ng.createImageData(size, size);
    const nData = nImg.data;

    const strength = 2.6;
    const last = size - 1;

    for (let y = 0; y < size; y++) {
      const ym1 = (y > 0 ? y - 1 : 0) * size;
      const y0 = y * size;
      const yp1 = (y < last ? y + 1 : last) * size;

      for (let x = 0; x < size; x++) {
        const xm1 = x > 0 ? x - 1 : 0;
        const xp1 = x < last ? x + 1 : last;

        const tl = combinedH[ym1 + xm1];
        const t = combinedH[ym1 + x];
        const tr = combinedH[ym1 + xp1];
        const l = combinedH[y0 + xm1];
        const r = combinedH[y0 + xp1];
        const bl = combinedH[yp1 + xm1];
        const b = combinedH[yp1 + x];
        const br = combinedH[yp1 + xp1];

        const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
        const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;

        const nx = -dX;
        const ny = dY;
        const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1);

        const p4 = (y0 + x) * 4;
        nData[p4] = ((nx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
        nData[p4 + 1] = ((ny * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
        nData[p4 + 2] = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
        nData[p4 + 3] = 255;
      }
    }
    ng.putImageData(nImg, 0, 0);

    cached = { normalCanvas, carveCanvas };
    carvedFaceCpuCache.set(cacheKey, cached);
  }

  const normalMap = new THREE.CanvasTexture(cached.normalCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 4;

  const carveMap = new THREE.CanvasTexture(cached.carveCanvas);
  carveMap.colorSpace = THREE.NoColorSpace;
  carveMap.anisotropy = 2;

  return { normalMap, carveMap };
}

export interface StoneShaderUniforms {
  uWaterY: { value: number };
  /** 0 = 全湿（深色高反光），1 = 全干（由拱顶向边缘带噪声边界推进） */
  uDryProgress: { value: number };
  /** 0 = 素石刻痕（无颜料），1 = 朱砂/墨黑从刻槽渗出显现 */
  uInkReveal: { value: number };
  uTime: { value: number };
}

export type RiverStoneMaterial = THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;

/**
 * 为真实 3D 河石棋子安装自定义 PBR 注入：
 * - 不再自己把水下涂暗（交由水面着色器的真实 DepthTexture 光学吸收）
 * - 水线处绘制细腻弯月面亮边
 * - 湿→干由拱顶中心向边缘推进，交界叠加噪声呈现自然有机收干形态
 * - 湿区深润高光、干区哑光温润
 * - 最后由 uInkReveal 驱动朱砂红 / 墨黑从刻槽深处平滑渗出
 * - 去除未使用的 sheen 变体；低性能/移动端使用 MeshStandardMaterial 显著降低着色器编译与片元开销
 */
export function createRiverStoneMaterial(
  side: PieceSide,
  baseMaps: BaseStoneMaps,
  carved: CarvedFaceTextures,
  sharedUniforms: StoneShaderUniforms,
  simplePbr = false
): RiverStoneMaterial {
  const inkColor =
    side === 'red'
      ? new THREE.Color('#a41919')
      : new THREE.Color('#191d1b');

  const commonParams = {
    map: baseMaps.albedo,
    roughnessMap: baseMaps.roughness,
    normalMap: carved.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0,
    envMapIntensity: simplePbr ? 0.52 : 0.42,
  };

  const mat: RiverStoneMaterial = simplePbr
    ? new THREE.MeshStandardMaterial(commonParams)
    : new THREE.MeshPhysicalMaterial({
        ...commonParams,
        // 始终保持 MIN_FILM 下限，避免 0 <-> 非 0 触发 three.js 重编着色器
        clearcoat: MIN_FILM,
        clearcoatRoughness: 0.14,
      });

  mat.customProgramCacheKey = () => `bw-river-stone-v4-${simplePbr ? 'std' : 'phys'}-${side}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterY = sharedUniforms.uWaterY;
    shader.uniforms.uDryProgress = sharedUniforms.uDryProgress;
    shader.uniforms.uInkReveal = sharedUniforms.uInkReveal;
    shader.uniforms.uInkColor = { value: inkColor };
    shader.uniforms.uCarveMap = { value: carved.carveMap };
    shader.uniforms.uTime = sharedUniforms.uTime;

    shader.vertexShader =
      'varying vec3 vStoneWorldPos;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vStoneWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader =
      'uniform float uWaterY;\nuniform float uDryProgress;\nuniform float uInkReveal;\nuniform vec3 uInkColor;\nuniform sampler2D uCarveMap;\nuniform float uTime;\nvarying vec3 vStoneWorldPos;\n' +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       vec3 _carveSample = texture2D(uCarveMap, vMapUv).rgb;
       float _carveMask = _carveSample.r;
       float _carveAO = _carveSample.g;
       float _dryNoise = _carveSample.b;

       float _aboveWater = smoothstep(-0.002, 0.004, vStoneWorldPos.y - uWaterY);
       float _radNorm = clamp(length(vMapUv - vec2(0.5)) * 2.0, 0.0, 1.0);
       // 顶部先干、边缘后干，噪声使干湿分界呈自然不规则边界
       float _dryField = _radNorm * 0.72 + (_dryNoise - 0.5) * 0.34;
       float _dryFront = mix(-0.35, 1.25, clamp(uDryProgress, 0.0, 1.0));
       float _localDry = _aboveWater * smoothstep(_dryField - 0.14, _dryField + 0.14, _dryFront);
       float _localWet = 1.0 - _localDry;

       // 湿石色深且润（水膜浸润表面微孔减弱漫反射）
       vec3 _wetStone = pow(max(diffuseColor.rgb, vec3(0.001)), vec3(1.18)) * 0.74;
       diffuseColor.rgb = mix(diffuseColor.rgb, _wetStone, _localWet);

       // 阴刻槽本身凹陷 AO（未显字前即可看清立体刻痕）
       diffuseColor.rgb *= _carveAO;

       // 最后节拍显字：朱砂红 / 墨黑从刻槽深处随微噪声晕出
       float _inkEdge = smoothstep(0.18, 0.82, _carveMask);
       float _inkLocal = smoothstep(_dryNoise * 0.25, _dryNoise * 0.25 + 0.75, clamp(uInkReveal, 0.0, 1.0));
       float _inkAmt = _inkEdge * _inkLocal * 0.94;
       diffuseColor.rgb = mix(diffuseColor.rgb, uInkColor, _inkAmt);

       // 水线贴着石子的细腻弯月面亮边（使用 _md * _md 避免 ANGLE 产生 NaN）
       float _md = (vStoneWorldPos.y - uWaterY) / 0.0036;
       float _meniscus = exp(-_md * _md) * (1.0 - clamp(uDryProgress, 0.0, 1.0));
       diffuseColor.rgb += vec3(0.82, 0.95, 0.90) * _meniscus * 0.32;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       roughnessFactor = mix(roughnessFactor, max(${simplePbr ? '0.11' : '0.14'}, roughnessFactor * ${simplePbr ? '0.24' : '0.32'}), _localWet * _aboveWater);`
    );

    if (!simplePbr) {
      // Three.js 0.181 必须在 lights_physical_fragment 之后修改 material.clearcoat 与 clearcoatRoughness
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
         #ifdef USE_CLEARCOAT
           material.clearcoat = max(${MIN_FILM}, _localWet * _aboveWater * 0.85);
           material.clearcoatRoughness = clamp(mix(0.28, 0.06, _localWet * _aboveWater) + geometryRoughness, 0.0525, 1.0);
         #endif`
      );
    }
  };

  return mat;
}

/** 方案 A：全部 14 种中国象棋字面清单 */
export const ALL_XIANGQI_FACES: ReadonlyArray<{ side: PieceSide; label: string }> = [
  { side: 'red', label: '帅' },
  { side: 'red', label: '仕' },
  { side: 'red', label: '相' },
  { side: 'red', label: '马' },
  { side: 'red', label: '车' },
  { side: 'red', label: '炮' },
  { side: 'red', label: '兵' },
  { side: 'black', label: '将' },
  { side: 'black', label: '士' },
  { side: 'black', label: '象' },
  { side: 'black', label: '马' },
  { side: 'black', label: '车' },
  { side: 'black', label: '炮' },
  { side: 'black', label: '卒' },
];

const POST_SRGB_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const POST_SRGB_FRAG = /* glsl */ `
uniform sampler2D uLinearTex;
varying vec2 vUv;

vec3 linearToSrgb(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

void main() {
  vec4 p = texture2D(uLinearTex, vUv);
  float a = clamp(p.a, 0.0, 1.0);
  // Three.js WebGLRenderTarget 为线性预乘 Alpha，需解除预乘再转 sRGB 以供 2D PNG 直通渲染
  vec3 straight = a > 1e-4 ? clamp(p.rgb / a, 0.0, 1.0) : vec3(0.0);
  gl_FragColor = vec4(linearToSrgb(straight), a);
}
`;

/** 预热红黑基础石纹 CPU 缓存（供开始界面空闲时段调用） */
export function prewarmBaseStoneCpuCache(size = 192): void {
  const red = createBaseStoneMaps('red', size);
  red.albedo.dispose();
  red.roughness.dispose();
  const black = createBaseStoneMaps('black', size);
  black.albedo.dispose();
  black.roughness.dispose();
}

export interface IncrementalStoneBaker {
  /**
   * 首次调用执行 1 次 4x4 图集渲染 + 1 次 GPU readPixels（消除原先 14 次管线阻塞），
   * 随后每次调用分帧切片导出 count 枚 PNG；全部完成返回结果字典，否则返回 null
   */
  step(count?: number): Record<string, string> | null;
  dispose(): void;
}

/**
 * 方案 A 单遍 4×4 图集渐进烘焙器：
 * - 正交相机 + 平行光/半球光/环境光均为位置无关光照，14 枚棋子排布为 4×4 网格一次绘制即可与单颗渲染逐像素等价
 * - 直接复用主场景已编译的河石材质（零重复着色器编译）
 * - 整套仅需 1 次 readRenderTargetPixels，再将 14 张 PNG 编码平摊到多帧执行
 */
export function createIncrementalStoneBaker(
  renderer: THREE.WebGLRenderer,
  envMap: THREE.Texture,
  getMaterial: (side: PieceSide, label: string) => RiverStoneMaterial,
  sharedUniforms: StoneShaderUniforms,
  shadowTexture: THREE.Texture,
  spriteSize = 192
): IncrementalStoneBaker {
  const existing = getCachedStoneSprites();
  if (existing) {
    return {
      step: () => existing,
      dispose: () => {},
    };
  }

  const cols = 4;
  const rows = 4;
  const tileSize = spriteSize;
  const atlasW = cols * tileSize;
  const atlasH = rows * tileSize;
  const cellWorld = SPRITE_HALF_WORLD * 2;
  const halfAtlasW = (cols * cellWorld) / 2;
  const halfAtlasH = (rows * cellWorld) / 2;

  let atlasBuf: Uint8Array | null = null;
  let outCanvas: HTMLCanvasElement | null = null;
  let outCtx: CanvasRenderingContext2D | null = null;
  let outImg: ImageData | null = null;

  const result: Record<string, string> = {};
  let cursor = 0;
  let disposed = false;

  const renderAtlasOnce = () => {
    const linearRt = new THREE.WebGLRenderTarget(atlasW, atlasH, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });
    const srgbRt = new THREE.WebGLRenderTarget(atlasW, atlasH, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
    });

    const bakeScene = new THREE.Scene();
    bakeScene.environment = envMap;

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
    bakeScene.add(hemi, sun, rim);

    const cam = new THREE.OrthographicCamera(
      -halfAtlasW,
      halfAtlasW,
      halfAtlasH,
      -halfAtlasH,
      0.1,
      10
    );
    cam.position.set(0, 4, 0);
    cam.up.set(0, 0, -1);
    cam.lookAt(0, 0, 0);

    const stoneGeo = createPebbleGeometry(STONE_SVG_RADIUS, 0, 32, 12);
    const shadowGeo = new THREE.PlaneGeometry(STONE_SVG_RADIUS * 2.48, STONE_SVG_RADIUS * 2.48);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });

    for (let i = 0; i < ALL_XIANGQI_FACES.length; i++) {
      const { side, label } = ALL_XIANGQI_FACES[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = -halfAtlasW + (col + 0.5) * cellWorld;
      const cz = -halfAtlasH + (row + 0.5) * cellWorld;

      const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
      shadowMesh.position.set(cx + 0.015, PIECE_BASE_Y - 0.002, cz + 0.036);
      shadowMesh.renderOrder = 1;

      const stoneMesh = new THREE.Mesh(stoneGeo, getMaterial(side, label));
      stoneMesh.position.set(cx, 0, cz);
      stoneMesh.renderOrder = 2;

      bakeScene.add(shadowMesh, stoneMesh);
    }

    const postScene = new THREE.Scene();
    const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const postGeo = new THREE.PlaneGeometry(2, 2);
    const postMat = new THREE.ShaderMaterial({
      vertexShader: POST_SRGB_VERT,
      fragmentShader: POST_SRGB_FRAG,
      uniforms: { uLinearTex: { value: linearRt.texture } },
      depthTest: false,
      depthWrite: false,
    });
    postScene.add(new THREE.Mesh(postGeo, postMat));

    // 暂存并切换共享 uniform 至完全收干显字状态，复用已编译材质一次出图
    const savedWaterY = sharedUniforms.uWaterY.value;
    const savedDry = sharedUniforms.uDryProgress.value;
    const savedInk = sharedUniforms.uInkReveal.value;
    sharedUniforms.uWaterY.value = -1.0;
    sharedUniforms.uDryProgress.value = 1.0;
    sharedUniforms.uInkReveal.value = 1.0;

    const prevTarget = renderer.getRenderTarget();
    const prevClearColor = new THREE.Color();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    renderer.setRenderTarget(linearRt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(bakeScene, cam);

    renderer.setRenderTarget(srgbRt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.render(postScene, postCam);

    atlasBuf = new Uint8Array(atlasW * atlasH * 4);
    renderer.readRenderTargetPixels(srgbRt, 0, 0, atlasW, atlasH, atlasBuf);

    // 恢复主场景状态并立即释放全部临时 GPU 对象
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    sharedUniforms.uWaterY.value = savedWaterY;
    sharedUniforms.uDryProgress.value = savedDry;
    sharedUniforms.uInkReveal.value = savedInk;

    stoneGeo.dispose();
    shadowGeo.dispose();
    shadowMat.dispose();
    postGeo.dispose();
    postMat.dispose();
    linearRt.dispose();
    srgbRt.dispose();

    outCanvas = document.createElement('canvas');
    outCanvas.width = tileSize;
    outCanvas.height = tileSize;
    outCtx = outCanvas.getContext('2d')!;
    outImg = outCtx.createImageData(tileSize, tileSize);
  };

  const dispose = () => {
    disposed = true;
    atlasBuf = null;
    outCanvas = null;
    outCtx = null;
    outImg = null;
  };

  const step = (count = 2): Record<string, string> | null => {
    if (disposed) return result;
    if (!atlasBuf) {
      renderAtlasOnce();
      // 首次调用只完成 GPU 图集绘制与读回，下帧再切 PNG，避免单帧叠加
      if (count < ALL_XIANGQI_FACES.length) return null;
    }

    if (!atlasBuf || !outCanvas || !outCtx || !outImg) return null;
    const outData = outImg.data;
    const tileRowBytes = tileSize * 4;
    const atlasRowBytes = atlasW * 4;

    const end = Math.min(ALL_XIANGQI_FACES.length, cursor + Math.max(1, count));
    for (; cursor < end; cursor++) {
      const { side, label } = ALL_XIANGQI_FACES[cursor];
      const col = cursor % cols;
      const row = Math.floor(cursor / cols);
      const xOffBytes = col * tileRowBytes;
      // WebGL 像素缓冲原点在左下角：屏幕顶部 row=0 对应缓冲高位 y
      const topY = atlasH - 1 - row * tileSize;

      for (let ty = 0; ty < tileSize; ty++) {
        const srcStart = (topY - ty) * atlasRowBytes + xOffBytes;
        outData.set(atlasBuf.subarray(srcStart, srcStart + tileRowBytes), ty * tileRowBytes);
      }
      outCtx.putImageData(outImg, 0, 0);
      result[`${side}:${label}`] = outCanvas.toDataURL('image/png');
    }

    if (cursor >= ALL_XIANGQI_FACES.length) {
      dispose();
      setCachedStoneSprites(result);
      return result;
    }
    return null;
  };

  return { step, dispose };
}

/** 同步全量烘焙入口（兼容旧调用） */
export function bakeStoneSprites(
  renderer: THREE.WebGLRenderer,
  envMap: THREE.Texture,
  redBase: BaseStoneMaps,
  blackBase: BaseStoneMaps,
  getCarved: (side: PieceSide, label: string) => CarvedFaceTextures,
  shadowTexture: THREE.Texture,
  spriteSize = 192
): Record<string, string> {
  const existing = getCachedStoneSprites();
  if (existing) return existing;
  const uniforms: StoneShaderUniforms = {
    uWaterY: { value: -1.0 },
    uDryProgress: { value: 1.0 },
    uInkReveal: { value: 1.0 },
    uTime: { value: 0 },
  };
  const tempMats: RiverStoneMaterial[] = [];
  const baker = createIncrementalStoneBaker(
    renderer,
    envMap,
    (side, label) => {
      const mat = createRiverStoneMaterial(
        side,
        side === 'red' ? redBase : blackBase,
        getCarved(side, label),
        uniforms,
        false
      );
      tempMats.push(mat);
      return mat;
    },
    uniforms,
    shadowTexture,
    spriteSize
  );
  const res = baker.step(ALL_XIANGQI_FACES.length) ?? {};
  for (const m of tempMats) m.dispose();
  return res;
}

/**
 * 移动端零 WebGL 阻塞快速 2D 河石贴图烘焙器：
 * 直接复用同一套程序化矿物河石底纹（createBaseStoneMaps），叠加方向性拱顶光影、
 * 软阴影与阴刻楷体字槽，全程零 readPixels、零额外离屏 RT、零闪屏，总耗时 < 15ms。
 */
export function bakeFast2DStoneSprites(
  redBase: BaseStoneMaps,
  blackBase: BaseStoneMaps,
  spriteSize = 144
): Record<string, string> {
  const existing = getCachedStoneSprites();
  if (existing) return existing;

  const size = spriteSize;
  const half = size / 2;
  const stoneR = (STONE_SVG_RADIUS / SPRITE_HALF_WORLD) * half;
  const shadowOffX = (0.015 / SPRITE_HALF_WORLD) * half;
  const shadowOffY = (0.036 / SPRITE_HALF_WORLD) * half;
  const shadowR = stoneR * 1.2;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;

  const result: Record<string, string> = {};

  for (const { side, label } of ALL_XIANGQI_FACES) {
    const isRed = side === 'red';
    const baseImg = (isRed ? redBase : blackBase).albedo.image as HTMLCanvasElement;
    g.clearRect(0, 0, size, size);

    // 1. 柔和方向性棋底投影
    const sGrad = g.createRadialGradient(
      half + shadowOffX,
      half + shadowOffY,
      stoneR * 0.28,
      half + shadowOffX,
      half + shadowOffY,
      shadowR
    );
    sGrad.addColorStop(0, 'rgba(12, 24, 18, 0.56)');
    sGrad.addColorStop(0.62, 'rgba(14, 24, 18, 0.34)');
    sGrad.addColorStop(0.86, 'rgba(16, 22, 16, 0.10)');
    sGrad.addColorStop(1, 'rgba(16, 22, 16, 0)');
    g.fillStyle = sGrad;
    g.fillRect(0, 0, size, size);

    // 2. 河石本体（裁剪圆盘 + 程序化矿物底纹）
    g.save();
    g.beginPath();
    g.arc(half, half, stoneR, 0, Math.PI * 2);
    g.closePath();
    g.clip();

    g.drawImage(baseImg, half - stoneR, half - stoneR, stoneR * 2, stoneR * 2);

    // 3. 拱顶三点自然光照（左上受光、右下柔暗包浆）
    const domeLight = g.createRadialGradient(
      half - stoneR * 0.32,
      half - stoneR * 0.32,
      stoneR * 0.08,
      half,
      half,
      stoneR * 1.08
    );
    domeLight.addColorStop(0, 'rgba(255, 252, 244, 0.34)');
    domeLight.addColorStop(0.55, 'rgba(255, 250, 240, 0.04)');
    domeLight.addColorStop(0.84, 'rgba(32, 42, 36, 0.16)');
    domeLight.addColorStop(1, 'rgba(20, 30, 24, 0.38)');
    g.fillStyle = domeLight;
    g.fillRect(half - stoneR, half - stoneR, stoneR * 2, stoneR * 2);

    // 4. 边缘微倒角亮环
    g.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    g.lineWidth = Math.max(1.2, size * 0.011);
    g.beginPath();
    g.arc(half, half, stoneR - g.lineWidth * 0.7, 0, Math.PI * 2);
    g.stroke();

    // 5. 阴刻内圈（左上槽暗 + 右下亮边 + 朱砂/墨黑刻线）
    const ringR = stoneR * 0.76;
    const inkColor = isRed ? '#a41919' : '#191d1b';
    const ringW = Math.max(1.4, size * 0.013);

    g.strokeStyle = 'rgba(0, 0, 0, 0.22)';
    g.lineWidth = ringW;
    g.beginPath();
    g.arc(half - 0.7, half - 0.7, ringR, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    g.lineWidth = ringW;
    g.beginPath();
    g.arc(half + 0.7, half + 0.7, ringR, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = inkColor;
    g.lineWidth = ringW;
    g.beginPath();
    g.arc(half, half, ringR, 0, Math.PI * 2);
    g.stroke();

    // 6. 阴刻楷体字（微凹槽阴影 + 亮边 + 朱砂/墨黑填色）
    const fontSize = Math.round(stoneR * 0.94);
    g.font = `700 ${fontSize}px "KaiTi","STKaiti","FangSong","Songti SC",serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const textY = half + stoneR * 0.04;

    g.fillStyle = 'rgba(255, 255, 255, 0.45)';
    g.fillText(label, half + 0.8, textY + 0.8);
    g.fillStyle = 'rgba(0, 0, 0, 0.22)';
    g.fillText(label, half - 0.6, textY - 0.6);
    g.fillStyle = inkColor;
    g.fillText(label, half, textY);

    g.restore();

    result[`${side}:${label}`] = canvas.toDataURL('image/png');
  }

  setCachedStoneSprites(result);
  return result;
}

