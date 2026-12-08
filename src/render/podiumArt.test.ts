import { describe, expect, it, vi } from 'vitest';
import { createArtLoader } from './podiumArt';

const image = {} as CanvasImageSource;

describe('the podium artwork loader', () => {
  it('fetches nothing until it is asked, and only once however often it is asked', async () => {
    const fetchIt = vi.fn(async () => image);
    const art = createArtLoader(fetchIt);
    expect(fetchIt).not.toHaveBeenCalled();
    expect(art.ready()).toBeNull();
    const [a, b] = await Promise.all([art.load(), art.load()]);
    expect(a).toBe(image);
    expect(b).toBe(image);
    expect(fetchIt).toHaveBeenCalledTimes(1);
    expect(art.ready()).toBe(image);
    await art.load();
    expect(fetchIt).toHaveBeenCalledTimes(1);
  });

  it('gives null when the file cannot be had, so the wall keeps its lettered tiles, and asks again next time', async () => {
    const fetchIt = vi
      .fn<() => Promise<CanvasImageSource>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(image);
    const art = createArtLoader(fetchIt);
    expect(await art.load()).toBeNull();
    expect(art.ready()).toBeNull();
    expect(await art.load()).toBe(image);
  });
});
