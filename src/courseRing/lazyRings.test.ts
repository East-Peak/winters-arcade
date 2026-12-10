import { expect, it, vi } from 'vitest';
import { createRingLoader } from './lazyRings';
import type { CourseRing } from './courseRing';

const ring: CourseRing = {
  shape: 'loop',
  lapM: 100,
  climbM: 0,
  points: [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0],
  ],
};
it('loads only the requested course, shares in-flight work, and caches the outline', async () => {
  const a = vi.fn(async () => ring);
  const b = vi.fn(async () => ring);
  const loader = createRingLoader({ a, b });
  expect(loader.peek('a')).toBeNull();
  expect(a).not.toHaveBeenCalled();
  const first = loader.load('a');
  expect(loader.load('a')).toBe(first);
  expect(await first).toBe(ring);
  expect(loader.peek('a')).toBe(ring);
  expect(await loader.load('a')).toBe(ring);
  expect(a).toHaveBeenCalledTimes(1);
  expect(b).not.toHaveBeenCalled();
  await expect(loader.load('missing')).rejects.toThrow(/unknown course/);
  await expect(loader.load('constructor')).rejects.toThrow(/unknown course/);
});
it('allows a failed download to be retried', async () => {
  const a = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(ring);
  const loader = createRingLoader({ a });
  await expect(loader.load('a')).rejects.toThrow('offline');
  expect(loader.peek('a')).toBeNull();
  expect(await loader.load('a')).toBe(ring);
});
