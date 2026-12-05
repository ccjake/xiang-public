/** 方案 A 烘焙贴图共享常量与内存缓存（零 Three.js 依赖，保持主包懒加载） */
export const SPRITE_HALF_SVG = 33;

let cachedSprites: Record<string, string> | null = null;

export function getCachedStoneSprites(): Record<string, string> | null {
  return cachedSprites;
}

export function setCachedStoneSprites(sprites: Record<string, string>) {
  cachedSprites = sprites;
}
