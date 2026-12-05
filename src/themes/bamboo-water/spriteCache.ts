/** 方案 A 烘焙贴图共享常量、内存缓存与移动端轻量模式判定（零 Three.js 依赖，保持主包懒加载） */
export const SPRITE_HALF_SVG = 33;

let cachedSprites: Record<string, string> | null = null;
const decodedImages: HTMLImageElement[] = [];

export function getCachedStoneSprites(): Record<string, string> | null {
  return cachedSprites;
}

export function setCachedStoneSprites(sprites: Record<string, string>) {
  cachedSprites = sprites;
  // 提前在后台触发 14 张烘焙 PNG 的位图解码并保持引用，避免 spawn 首次挂载 <image> 时出现解码闪帧
  if (typeof Image !== 'undefined' && decodedImages.length === 0) {
    for (const url of Object.values(sprites)) {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      img.decode?.().catch(() => {});
      decodedImages.push(img);
    }
  }
}

/**
 * 移动端受限 GPU 判定（供 Board / WaterSurface / waterScene 三端严格一致使用）：
 * 粗指针触屏或窄屏移动设备启用轻量水面 + 快速 2D 程序化河石贴图，避免 32 枚 3D PBR 网格、
 * SVG 动态遮罩与 WebGL readPixels 引起的严重卡顿与闪屏。
 */
export function isMobileSurfaceMode(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const smallViewport = Math.min(window.innerWidth, window.innerHeight) <= 520;
  return coarsePointer || smallViewport;
}
