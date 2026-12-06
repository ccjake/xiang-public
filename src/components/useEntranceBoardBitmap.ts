import { useEffect, useRef } from 'react';

/** 在落叶阶段把最终的盘面墨线画成透明位图，供镜头拉远时使用。 */
export function useEntranceBoardBitmap(prepare: boolean, pull: boolean, width: number, height: number, duration: number) {
  const svgRef = useRef<SVGSVGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paint = useRef<((progress: number) => void) | null>(null);

  useEffect(() => {
    if (!prepare) return;
    paint.current = null;
    const svg = svgRef.current;
    const canvas = canvasRef.current;
    const defs = svg?.querySelector('defs');
    const base = svg?.querySelector('#layer-board-base');
    if (!svg || !canvas || !defs || !base) return;

    const snapshot = document.createElementNS(svg.namespaceURI, 'svg');
    // 两倍分辨率可保留近景中的细线，又不随超宽视口分配整屏贴图。
    canvas.width = width * 2;
    canvas.height = height * 2;
    snapshot.setAttribute('width', String(canvas.width));
    snapshot.setAttribute('height', String(canvas.height));
    snapshot.setAttribute('viewBox', `0 0 ${width} ${height}`);
    snapshot.setAttribute('font-family', getComputedStyle(svg).fontFamily);
    const ink = base.cloneNode(true) as SVGGElement;
    for (const element of ink.querySelectorAll<SVGElement>('[class], [style]')) {
      element.removeAttribute('class');
      element.style.removeProperty('opacity');
    }
    snapshot.append(defs.cloneNode(true), ink);
    // 静态贴图保留文字和玉框。棋线使用同一份 SVG 的坐标和长度单独描边。
    const strokes = Array.from(base.querySelectorAll<SVGGeometryElement>(
      '[data-entrance-grid] :is(line, rect, path)'
    )).map(element => {
      const num = (key: string) => Number(element.getAttribute(key));
      const path = new Path2D(element.getAttribute('d') ?? '');
      if (element.localName === 'line') {
        path.moveTo(num('x1'), num('y1'));
        path.lineTo(num('x2'), num('y2'));
      } else if (element.localName === 'rect') {
        path.rect(num('x'), num('y'), num('width'), num('height'));
      }
      return {
        path, length: element.getTotalLength(), color: element.getAttribute('stroke')!,
        width: num('stroke-width'), opacity: Number(element.getAttribute('opacity') ?? 1),
        cap: (element.getAttribute('stroke-linecap') ?? 'butt') as CanvasLineCap,
      };
    });
    ink.querySelectorAll('[data-entrance-grid] :is(line, rect, path)').forEach(element => element.remove());
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(snapshot)], {
      type: 'image/svg+xml;charset=utf-8',
    }));
    const image = new Image();
    image.onload = () => {
      const context = canvas.getContext('2d');
      if (context) {
        paint.current = progress => {
          context.setTransform(2, 0, 0, 2, 0, 0);
          context.clearRect(0, 0, width, height);
          context.globalAlpha = Math.min(1, progress * 2);
          context.drawImage(image, 0, 0, width, height);
          for (const stroke of strokes) {
            context.globalAlpha = stroke.opacity;
            context.strokeStyle = stroke.color;
            context.lineWidth = stroke.width;
            context.lineCap = stroke.cap;
            context.setLineDash(progress < 1 ? [stroke.length, stroke.length] : []);
            context.lineDashOffset = stroke.length * (1 - progress);
            context.stroke(stroke.path);
          }
        };
      }
    };
    image.src = url;
    return () => {
      image.onload = null;
      URL.revokeObjectURL(url);
    };
  }, [prepare, width, height]);

  useEffect(() => {
    if (!prepare && !pull) paint.current = null;
    if (!pull || !paint.current) return;
    const draw = paint.current;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      draw(t * t * (3 - 2 * t));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [prepare, pull, duration]);

  return { svgRef, canvasRef, ready: Boolean(paint.current) };
}
