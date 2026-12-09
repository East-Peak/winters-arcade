import type { CourseRing } from '../courseRing/courseRing';
import index from '../../courses-src/rings.index.json';
import { project } from '../seasonPicker/project';
import { paint } from '../seasonPicker/paint';
import { initialSpin, kick, spin } from '../seasonPicker/spin';

/** One canvas, one shared elevation scale. Its owner releases it when the title leaves. */
export function mountOutline(host: HTMLElement, canvas: HTMLCanvasElement) {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let ring: CourseRing | null = null,
    playable = false,
    banner: string | null = null;
  let rotation = initialSpin(),
    frame = 0,
    last = 0,
    stopped = false;
  let context: CanvasRenderingContext2D | null | undefined;
  const draw = () => {
    if (!host.isConnected || stopped) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    context ??= canvas.getContext('2d');
    if (!context) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    paint(
      context,
      project(ring, {
        width,
        height,
        angle: rotation.angle,
        zTopM: index.maxHeightM,
        enter: rotation.enter,
        direction: rotation.direction,
      }),
      { playable, ...(banner ? { banner } : {}) },
    );
  };
  const animate = (now: number) => {
    frame = 0;
    if (stopped || !host.isConnected) return;
    rotation = spin(rotation, last ? (now - last) / 1000 : 0);
    last = now;
    draw();
    if (!motion?.matches) frame = requestAnimationFrame(animate);
  };
  const refresh = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    if (motion?.matches) rotation = initialSpin();
    draw();
    if (!stopped && host.isConnected && !motion?.matches) frame = requestAnimationFrame(animate);
  };
  motion?.addEventListener('change', refresh);
  window.addEventListener('resize', refresh);
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(refresh);
  resize?.observe(canvas);
  queueMicrotask(refresh);
  return {
    show(
      next: CourseRing | null,
      available: boolean,
      label: string | null,
      direction: -1 | 1,
      changed: boolean,
    ) {
      ring = next;
      playable = available;
      banner = label;
      if (changed && !motion?.matches) rotation = kick(rotation, direction);
      refresh();
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(frame);
      resize?.disconnect();
      motion?.removeEventListener('change', refresh);
      window.removeEventListener('resize', refresh);
    },
  };
}
