import { useEffect, useRef } from 'react';
import type { EntrancePhase, ThemeSurfaceHandle, ThemeSurfaceProps } from '../types';
import { isMobileSurfaceMode } from './spriteCache';
import type { WaterSceneHandle } from './waterScene';

/**
 * 按设备性能分级确定恒定渲染 DPR：
 * - 移动端上限 2.25（配合 2.1x 镜头贴近水面仍保持竹叶顺滑无锯齿；全阶段恒定避免重建帧缓冲）
 * - 低核桌面上限 1.5、高配桌面上限 2.0
 */
function pixelRatioFor(_phase: EntrancePhase) {
  const dpr = window.devicePixelRatio || 1;
  if (isMobileSurfaceMode()) return Math.min(dpr, 2.25);
  const cores = navigator.hardwareConcurrency ?? 8;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const isLowTier = cores <= 4 || memory <= 4;
  return isLowTier ? Math.min(dpr, 1.5) : Math.min(dpr, 2);
}

export function WaterSurface({
  phase,
  className,
  style,
  onUnavailable,
  apiRef,
  pieces,
  onSpawnSync,
  onSpritesBaked,
}: ThemeSurfaceProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<WaterSceneHandle | null>(null);
  const phaseRef = useRef(phase);
  const onUnavailableRef = useRef(onUnavailable);
  const onSpawnSyncRef = useRef(onSpawnSync);
  const onSpritesBakedRef = useRef(onSpritesBaked);
  const piecesRef = useRef(pieces);
  phaseRef.current = phase;
  onUnavailableRef.current = onUnavailable;
  onSpawnSyncRef.current = onSpawnSync;
  onSpritesBakedRef.current = onSpritesBaked;
  piecesRef.current = pieces;

  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | undefined;

    import('./waterScene')
      .then(({ createWaterScene }) => {
        const container = containerRef.current;
        const canvas = canvasRef.current;
        if (disposed || !container || !canvas) return;
        const handle = createWaterScene(
          canvas,
          phaseRef.current,
          (sync) => {
            onSpawnSyncRef.current?.(sync);
          },
          (sprites) => {
            onSpritesBakedRef.current?.(sprites);
          }
        );
        handleRef.current = handle;
        handle.setPieces(piecesRef.current ?? []);
        if (apiRef) {
          apiRef.current = {
            rippleAt: (x, y, strength, scale) => handle.rippleAt(x, y, strength, scale),
            moveRipple: (fx, fy, tx, ty, options) =>
              handle.moveRipple(fx, fy, tx, ty, options),
          };
        }
        const applySize = () =>
          handle.resize(container.clientWidth, container.clientHeight, pixelRatioFor(phaseRef.current));
        applySize();
        observer = new ResizeObserver(applySize);
        observer.observe(container);
      })
      .catch(() => {
        if (!disposed) onUnavailableRef.current();
      });

    return () => {
      disposed = true;
      observer?.disconnect();
      if (apiRef) apiRef.current = null;
      handleRef.current?.dispose();
      handleRef.current = null;
    };
  }, [apiRef]);

  useEffect(() => {
    const handle = handleRef.current;
    const container = containerRef.current;
    if (!handle || !container) return;
    handle.setPhase(phase);
    handle.resize(container.clientWidth, container.clientHeight, pixelRatioFor(phase));
  }, [phase]);

  useEffect(() => {
    handleRef.current?.setPieces(pieces ?? []);
  }, [pieces]);

  return (
    <div ref={containerRef} className={className} style={style} aria-hidden>
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        style={{ borderRadius: 'inherit' }}
      />
    </div>
  );
}

export type { ThemeSurfaceHandle };
