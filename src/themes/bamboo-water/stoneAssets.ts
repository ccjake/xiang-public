/**
 * 《棋理透视》竹叶清潭 · 3D 河石棋子共享资产与方案 A 烘焙器
 *
 * 1. 扁圆河石几何：边缘圆润、顶部微鼓，按种子带极轻微自然不规则起伏
 * 2. 程序化石纹 PBR 贴图（配色 a：红方暖米白河石 + 朱砂刻字，黑方冷灰白河石 + 墨黑刻字）：
 *    - albedoMap：矿物颗粒、微斑点、细石脉、磨圆包浆
 *    - roughnessMap：不均匀石面粗糙度
 *    - normalMap：石面微颗粒 + 阴刻内圈与楷体字槽真实凹凸法线
 *    - carveMap：R = 刻槽上色遮罩（字+圈），G = 刻槽凹陷 AO，B = 不规则收干噪声
 * 3. 石面着色器：支持弯月面水线、由顶向边带噪声边界的湿→干过渡、干后刻槽渗墨显字
 * 4. 方案 A 贴图烘焙：使用与 3D 场景完全一致的几何、材质与灯光，将 14 种棋子烘焙为透明高清图供 2D SVG 使用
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

function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2D(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 19.3) * amp;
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
export function createPebbleGeometry(radius: number, seed = 0): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  pts.push(new THREE.Vector2(0.001, PIECE_BASE_Y));
  pts.push(new THREE.Vector2(radius * 0.86, PIECE_BASE_Y));
  pts.push(new THREE.Vector2(radius * 0.965, PIECE_BASE_Y + 0.015));
  pts.push(new THREE.Vector2(radius, (PIECE_BASE_Y + PIECE_SHOULDER_Y) * 0.5 + 0.008));
  pts.push(new THREE.Vector2(radius * 0.992, PIECE_SHOULDER_Y));

  const domeSteps = 18;
  const domeH = PIECE_TOP_Y - PIECE_SHOULDER_Y;
  for (let i = 1; i <= domeSteps; i++) {
    const t = i / domeSteps;
    const angle = t * (Math.PI / 2);
    const r = Math.max(0.0008, radius * 0.992 * Math.cos(angle));
    const y = PIECE_SHOULDER_Y + domeH * Math.pow(Math.sin(angle), 0.72);
    pts.push(new THREE.Vector2(r, y));
  }

  const geometry = new THREE.LatheGeometry(pts, 48);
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

/** 柔和方向性棋底投影贴图 */
export function createStoneShadowTexture(): THREE.CanvasTexture {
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
  const tex = new THREE.CanvasTexture(canvas);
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

/**
 * 为红方（暖米白河石）或黑方（冷灰白河石）生成共享基础石纹、粗糙度、石面高度与收干噪声
 */
export function createBaseStoneMaps(side: PieceSide): BaseStoneMaps {
  const size = 256;
  const seed = side === 'red' ? 11.7 : 47.3;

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

  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const dist = Math.hypot(nx, ny);
      const idx = y * size + x;
      const p4 = idx * 4;

      // 多尺度石面云纹
      const macro = fbm2D(nx * 2.4 + 3.1, ny * 2.4 + 1.7, seed, 4);
      const mid = fbm2D(nx * 7.5 + 8.2, ny * 7.5 + 5.4, seed + 5, 3);
      const fine = valueNoise2D(x * 0.42, y * 0.42, seed + 13);

      // 弯曲细石脉
      const warp = fbm2D(nx * 3.0 + 1.2, ny * 3.0 - 2.1, seed + 29, 3);
      const veinWave = Math.abs(Math.sin((nx * 2.1 + ny * 1.4 + warp * 1.8) * Math.PI));
      const vein = Math.pow(Math.max(0, 1 - veinWave * 4.2), 2.4);

      // 矿物斑点（细小深色云母点 & 微亮石英粒）
      const speckRaw = hash2(x * 1.13, y * 1.13, seed + 41);
      const darkSpeck = speckRaw > 0.968 ? (speckRaw - 0.968) * 18 : 0;
      const lightSpeck = speckRaw < 0.022 ? (0.022 - speckRaw) * 22 : 0;

      // 极微小石面凹坑
      const pitRaw = fbm2D(nx * 14.0, ny * 14.0, seed + 71, 2);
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

      aImg.data[p4] = Math.min(255, Math.max(0, Math.round(r)));
      aImg.data[p4 + 1] = Math.min(255, Math.max(0, Math.round(g)));
      aImg.data[p4 + 2] = Math.min(255, Math.max(0, Math.round(b)));
      aImg.data[p4 + 3] = 255;

      // 石面不均匀粗糙度（0.52 ~ 0.96，凹坑和脉络更哑光）
      const roughVal = Math.min(
        0.96,
        Math.max(0.52, 0.68 + (mid - 0.5) * 0.18 + pit * 0.2 + vein * 0.12 + darkSpeck * 0.1)
      );
      const roughByte = Math.round(roughVal * 255);
      rImg.data[p4] = roughByte;
      rImg.data[p4 + 1] = roughByte;
      rImg.data[p4 + 2] = roughByte;
      rImg.data[p4 + 3] = 255;

      baseHeight[idx] = 0.5 + (mid - 0.5) * 0.24 + (fine - 0.5) * 0.11 - pit * 0.38 - vein * 0.12;

      const dryN = fbm2D(nx * 3.8 + 4.5, ny * 3.8 - 2.3, seed + 97, 3);
      dryNoise[idx] = Math.min(255, Math.max(0, Math.round(dryN * 255)));
    }
  }

  ag.putImageData(aImg, 0, 0);
  rg.putImageData(rImg, 0, 0);

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 8;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.colorSpace = THREE.NoColorSpace;
  roughness.anisotropy = 4;

  return { albedo, roughness, baseHeight, dryNoise, size };
}

export interface CarvedFaceTextures {
  normalMap: THREE.CanvasTexture;
  /** R = 刻槽上色掩码（文字+细内圈），G = 刻槽凹陷 AO，B = 收干噪声 */
  carveMap: THREE.CanvasTexture;
}

/**
 * 为指定汉字生成阴刻高度图 → Sobel 法线贴图 + 刻槽掩码/AO 贴图
 * 让石子一出水就能在斜光下看到真实的刻字凹槽，之后再由 uInkReveal 渗出朱砂/墨黑
 */
export function createCarvedFaceTextures(
  label: string,
  baseMaps: BaseStoneMaps
): CarvedFaceTextures {
  const { size, baseHeight, dryNoise } = baseMaps;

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
  cg.lineWidth = 4.2;
  cg.beginPath();
  cg.arc(cx, cy, size * 0.375, 0, Math.PI * 2);
  cg.stroke();

  cg.fillStyle = '#ffffff';
  cg.font = '700 116px "KaiTi","STKaiti","FangSong","Songti SC",serif';
  cg.textAlign = 'center';
  cg.textBaseline = 'middle';
  cg.fillText(label, cx, cy + 4);

  const crispData = cg.getImageData(0, 0, size, size).data;

  // 2. 柔化字形生成 V 形斜坡阴刻深度图
  const bevelCanvas = document.createElement('canvas');
  bevelCanvas.width = size;
  bevelCanvas.height = size;
  const bg = bevelCanvas.getContext('2d')!;
  bg.fillStyle = '#000000';
  bg.fillRect(0, 0, size, size);
  bg.filter = 'blur(2.2px)';
  bg.drawImage(crispCanvas, 0, 0);
  bg.filter = 'blur(0.9px)';
  bg.globalAlpha = 0.72;
  bg.drawImage(crispCanvas, 0, 0);
  const bevelData = bg.getImageData(0, 0, size, size).data;

  // 3. 合并石面微起伏 + 阴刻槽深度，并用 Sobel 算子生成切线空间法线贴图
  const combinedH = new Float32Array(size * size);
  const carveCanvas = document.createElement('canvas');
  carveCanvas.width = size;
  carveCanvas.height = size;
  const mg = carveCanvas.getContext('2d')!;
  const mImg = mg.createImageData(size, size);

  for (let i = 0; i < size * size; i++) {
    const p4 = i * 4;
    const crisp = crispData[p4] / 255;
    const depth = bevelData[p4] / 255;
    combinedH[i] = baseHeight[i] * 0.72 - depth * 1.52;

    mImg.data[p4] = Math.round(Math.min(1, crisp * 1.05) * 255);
    mImg.data[p4 + 1] = Math.round((1 - depth * 0.42) * 255);
    mImg.data[p4 + 2] = dryNoise[i];
    mImg.data[p4 + 3] = 255;
  }
  mg.putImageData(mImg, 0, 0);

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const ng = normalCanvas.getContext('2d')!;
  const nImg = ng.createImageData(size, size);

  const strength = 2.6;
  const sampleH = (x: number, y: number) => {
    const cx0 = x < 0 ? 0 : x >= size ? size - 1 : x;
    const cy0 = y < 0 ? 0 : y >= size ? size - 1 : y;
    return combinedH[cy0 * size + cx0];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;

      let nx = -dX;
      let ny = dY;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;

      const p4 = (y * size + x) * 4;
      nImg.data[p4] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[p4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[p4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[p4 + 3] = 255;
    }
  }
  ng.putImageData(nImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 8;

  const carveMap = new THREE.CanvasTexture(carveCanvas);
  carveMap.colorSpace = THREE.NoColorSpace;
  carveMap.anisotropy = 4;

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

/**
 * 为真实 3D 河石棋子安装自定义 PBR 注入：
 * - 不再自己把水下涂暗（交由水面着色器的真实 DepthTexture 光学吸收）
 * - 水线处绘制细腻弯月面亮边
 * - 湿→干由拱顶中心向边缘推进，交界叠加噪声呈现自然有机收干形态
 * - 湿区深润高光、干区哑光温润
 * - 最后由 uInkReveal 驱动朱砂红 / 墨黑从刻槽深处平滑渗出
 */
export function createRiverStoneMaterial(
  side: PieceSide,
  baseMaps: BaseStoneMaps,
  carved: CarvedFaceTextures,
  sharedUniforms: StoneShaderUniforms
): THREE.MeshPhysicalMaterial {
  const inkColor =
    side === 'red'
      ? new THREE.Color('#a41919')
      : new THREE.Color('#191d1b');

  const mat = new THREE.MeshPhysicalMaterial({
    map: baseMaps.albedo,
    roughnessMap: baseMaps.roughness,
    normalMap: carved.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0,
    envMapIntensity: 0.42,
    // 始终保持 MIN_FILM 下限，避免 0 <-> 非 0 触发 three.js 重编着色器
    clearcoat: MIN_FILM,
    clearcoatRoughness: 0.14,
    sheen: MIN_FILM,
    sheenRoughness: 0.4,
    sheenColor: new THREE.Color('#eefcf4'),
  });

  mat.customProgramCacheKey = () => `bw-river-stone-v3-${side}`;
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
       roughnessFactor = mix(roughnessFactor, max(0.14, roughnessFactor * 0.32), _localWet * _aboveWater);`
    );

    // Three.js 0.181 必须在 lights_physical_fragment 之后修改 material.clearcoat 与 clearcoatRoughness
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_physical_fragment>',
      `#include <lights_physical_fragment>
       #ifdef USE_CLEARCOAT
         material.clearcoat = max(${MIN_FILM}, _localWet * _aboveWater * 0.85);
         material.clearcoatRoughness = clamp(mix(0.28, 0.06, _localWet * _aboveWater) + geometryRoughness, 0.0525, 1.0);
       #endif`
    );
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

/**
 * 方案 A 贴图烘焙器：
 * 使用与 3D 入场场景完全一致的河石几何、石纹/刻槽法线、灯光与环境贴图，
 * 从正上方俯视视角将 14 种完全收干显字后的棋子（含棋底投影）烘焙为透明高清 PNG。
 * 先渲染至线性 HalfFloat RT，再经 sRGB + un-premultiply 后处理输出至 RGBA8 RT，确保色彩零偏差。
 */
export function bakeStoneSprites(
  renderer: THREE.WebGLRenderer,
  envMap: THREE.Texture,
  redBase: BaseStoneMaps,
  blackBase: BaseStoneMaps,
  getCarved: (side: PieceSide, label: string) => CarvedFaceTextures,
  shadowTexture: THREE.Texture
): Record<string, string> {
  const existing = getCachedStoneSprites();
  if (existing) return existing;

  const size = 192;
  const linearRt = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    depthBuffer: true,
  });
  const srgbRt = new THREE.WebGLRenderTarget(size, size, {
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
    -SPRITE_HALF_WORLD,
    SPRITE_HALF_WORLD,
    SPRITE_HALF_WORLD,
    -SPRITE_HALF_WORLD,
    0.1,
    10
  );
  cam.position.set(0, 4, 0);
  cam.up.set(0, 0, -1);
  cam.lookAt(0, 0, 0);

  const stoneGeo = createPebbleGeometry(STONE_SVG_RADIUS, 0);
  const shadowGeo = new THREE.PlaneGeometry(STONE_SVG_RADIUS * 2.48, STONE_SVG_RADIUS * 2.48);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.set(0.015, PIECE_BASE_Y - 0.002, 0.036);
  bakeScene.add(shadowMesh);

  // 后处理全屏 Quad：解除预乘 + 线性转 sRGB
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

  const bakedUniforms: StoneShaderUniforms = {
    uWaterY: { value: -1.0 },
    uDryProgress: { value: 1.0 },
    uInkReveal: { value: 1.0 },
    uTime: { value: 0 },
  };

  const pixelBuf = new Uint8Array(size * size * 4);
  const outCanvas = document.createElement('canvas');
  outCanvas.width = size;
  outCanvas.height = size;
  const outCtx = outCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(size, size);

  const prevTarget = renderer.getRenderTarget();
  const prevClearColor = new THREE.Color();
  renderer.getClearColor(prevClearColor);
  const prevClearAlpha = renderer.getClearAlpha();

  const result: Record<string, string> = {};

  for (const { side, label } of ALL_XIANGQI_FACES) {
    const base = side === 'red' ? redBase : blackBase;
    const carved = getCarved(side, label);
    const mat = createRiverStoneMaterial(side, base, carved, bakedUniforms);
    const mesh = new THREE.Mesh(stoneGeo, mat);
    bakeScene.add(mesh);

    // 1. 线性空间渲染 3D 河石 + 投影
    renderer.setRenderTarget(linearRt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(bakeScene, cam);

    // 2. 转直通 Alpha + sRGB
    renderer.setRenderTarget(srgbRt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.render(postScene, postCam);
    renderer.readRenderTargetPixels(srgbRt, 0, 0, size, size, pixelBuf);

    // 3. Y 轴翻转写入 2D Canvas 导出 PNG
    for (let y = 0; y < size; y++) {
      const srcRow = (size - 1 - y) * size * 4;
      const dstRow = y * size * 4;
      for (let x = 0; x < size * 4; x++) {
        outImg.data[dstRow + x] = pixelBuf[srcRow + x];
      }
    }
    outCtx.putImageData(outImg, 0, 0);
    result[`${side}:${label}`] = outCanvas.toDataURL('image/png');

    bakeScene.remove(mesh);
    mat.dispose();
  }

  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClearColor, prevClearAlpha);

  stoneGeo.dispose();
  shadowGeo.dispose();
  shadowMat.dispose();
  postGeo.dispose();
  postMat.dispose();
  linearRt.dispose();
  srgbRt.dispose();

  setCachedStoneSprites(result);
  return result;
}
