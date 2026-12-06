import { describe, expect, it, vi } from 'vitest';
import { LIMITS } from './report';
import { captureFrame, fitWithin, type FrameSource } from './capture';

const PREFIX = 'data:image/jpeg;base64,';

/** A data URL whose payload decodes to about `bytes` bytes. */
const jpegOf = (bytes: number): string => `${PREFIX}${'A'.repeat(Math.ceil(bytes / 3) * 4)}`;

function fakes(opts: { sizes?: number[]; width?: number; height?: number } = {}) {
  const order: string[] = [];
  const drawImage = vi.fn(() => void order.push('drawImage'));
  const qualities: number[] = [];
  const sizes = opts.sizes ?? [1000];
  const flat = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage }),
    toDataURL: (_type: string, quality: number) => {
      qualities.push(quality);
      return jpegOf(sizes[Math.min(qualities.length - 1, sizes.length - 1)] ?? 0);
    },
  };
  const source: FrameSource = {
    renderNow: vi.fn(() => void order.push('renderNow')),
    canvas: { width: opts.width ?? 1280, height: opts.height ?? 720 } as HTMLCanvasElement,
  };
  const make2d = vi.fn((w: number, h: number) => {
    flat.width = w;
    flat.height = h;
    return flat as unknown as HTMLCanvasElement;
  });
  return { source, make2d, drawImage, order, qualities, flat };
}

describe('fitWithin', () => {
  it('shrinks a wide canvas to the width, keeping the aspect', () => {
    expect(fitWithin(1280, 720, 640)).toEqual([640, 360]);
  });

  it('never upscales', () => {
    expect(fitWithin(320, 568, 640)).toEqual([320, 568]);
  });

  it('gives whole pixels', () => {
    const [w, h] = fitWithin(1001, 333, 640);
    expect(Number.isInteger(w) && Number.isInteger(h)).toBe(true);
    expect(w).toBe(640);
  });
});

describe('captureFrame', () => {
  it('renders the frame before it draws it', () => {
    const f = fakes();
    captureFrame(f.source, f.make2d);
    expect(f.order).toEqual(['renderNow', 'drawImage']);
  });

  it('draws onto a canvas at most 640 wide and returns a JPEG data URL', () => {
    const f = fakes();
    const url = captureFrame(f.source, f.make2d);
    expect(f.make2d).toHaveBeenCalledWith(640, 360);
    expect(url?.startsWith(PREFIX)).toBe(true);
    expect(f.qualities).toEqual([0.7]);
  });

  it('steps the quality down until it fits', () => {
    const f = fakes({ sizes: [LIMITS.imageBytes + 5000, LIMITS.imageBytes + 10, 150_000] });
    const url = captureFrame(f.source, f.make2d);
    expect(f.qualities).toEqual([0.7, 0.5, 0.35]);
    expect(url).not.toBeNull();
  });

  it('returns null when none of the three fits', () => {
    const f = fakes({ sizes: [300_000] });
    expect(captureFrame(f.source, f.make2d)).toBeNull();
    expect(f.qualities).toEqual([0.7, 0.5, 0.35]);
  });

  it('returns null when renderNow throws', () => {
    const f = fakes();
    f.source.renderNow = () => {
      throw new Error('context lost');
    };
    expect(captureFrame(f.source, f.make2d)).toBeNull();
  });

  it('returns null when drawImage throws', () => {
    const f = fakes();
    f.drawImage.mockImplementation(() => {
      throw new Error('tainted');
    });
    expect(captureFrame(f.source, f.make2d)).toBeNull();
  });

  it('returns null for an empty canvas or an encoder that gives something else', () => {
    expect(captureFrame(fakes({ width: 0, height: 0 }).source, fakes().make2d)).toBeNull();
    const f = fakes();
    f.flat.toDataURL = () => 'data:,';
    expect(captureFrame(f.source, f.make2d)).toBeNull();
  });
});
