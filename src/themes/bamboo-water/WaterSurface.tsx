import { useEffect, useRef } from 'react';
import type { EntrancePhase, ThemeSurfaceHandle, ThemeSurfaceProps } from '../types';
import type { WaterSceneHandle } from './waterScene';

/** 入场镜头放大时画布被 CSS 拉伸，需要更高的渲染分辨率以保持清晰 */
function pixelRatioFor(phase: EntrancePhase) {
  const dpr = window.devicePixelRatio || 1;
  return phase === 'fall' || phase === 'pull' ? Math.min(dpr * 2, 3) : Math.min(dpr, 2);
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
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}

export type { ThemeSurfaceHandle };
