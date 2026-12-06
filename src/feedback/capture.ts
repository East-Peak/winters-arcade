import { LIMITS } from './report';

/** What a screenshot needs from the game: draw the frame once more, and the canvas it draws on. */
export interface FrameSource {
  renderNow(): void;
  canvas: HTMLCanvasElement;
}

const MAX_WIDTH = 640;
const QUALITIES = [0.7, 0.5, 0.35] as const;
const JPEG_PREFIX = 'data:image/jpeg;base64,';

/** The size to draw at: no wider than `maxW`, the same aspect, never larger than the source. */
export function fitWithin(w: number, h: number, maxW: number): [number, number] {
  if (w <= maxW) return [Math.round(w), Math.round(h)];
  return [maxW, Math.max(1, Math.round((h * maxW) / w))];
}

/** Decoded size of a JPEG data URL's payload. */
function payloadBytes(url: string): number {
  const payload = url.slice(JPEG_PREFIX.length);
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  return (payload.length / 4) * 3 - padding;
}

const newCanvas = (w: number, h: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
};

/**
 * The game picture as a small JPEG data URL, or null on any failure (it never throws, and the
 * report goes without a picture). The scene is drawn again and copied in the same call, because
 * the drawing buffer is cleared once the frame that drew it has been shown.
 */
export function captureFrame(
  src: FrameSource,
  make2d: (w: number, h: number) => HTMLCanvasElement = newCanvas,
): string | null {
  try {
    src.renderNow();
    const [w, h] = fitWithin(src.canvas.width, src.canvas.height, MAX_WIDTH);
    if (w < 1 || h < 1) return null;
    const flat = make2d(w, h);
    const context = flat.getContext('2d');
    if (!context) return null;
    context.drawImage(src.canvas, 0, 0, w, h);
    for (const quality of QUALITIES) {
      const url = flat.toDataURL('image/jpeg', quality);
      if (url.startsWith(JPEG_PREFIX) && payloadBytes(url) <= LIMITS.imageBytes) return url;
    }
    return null;
  } catch {
    return null;
  }
}
