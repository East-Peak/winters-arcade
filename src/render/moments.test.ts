import { describe, expect, it } from 'vitest';
import type { Line } from './lines';
import { pickDogRun } from './moments';

const line = (kind: Line['kind'], from: number, to: number, side: 1 | -1 = 1): Line => ({
  kind,
  side,
  lateral: 9,
  points: [from, to].map((s) => ({ x: s, y: 0, z: 0, s })),
});

describe('where the dog runs', () => {
  it('is along the first rail fence long enough, away from the start', () => {
    const run = pickDogRun([
      line('wire', 400, 700),
      line('rail', 100, 300),
      line('rail', 800, 1000, -1),
    ]);
    expect(run).toEqual({ side: -1, lateral: 9, from: 812, to: 874 });
  });

  it('keeps inside the fence (nearer the road than its posts)', () => {
    const run = pickDogRun([line('rail', 500, 700)])!;
    expect(run.to - run.from).toBeGreaterThanOrEqual(60);
    expect(run.from).toBeGreaterThanOrEqual(500);
    expect(run.to).toBeLessThanOrEqual(700);
  });

  it('finds none when no rail fence is long enough', () => {
    expect(pickDogRun([line('rail', 500, 560), line('wire', 100, 900)])).toBeNull();
  });
});
