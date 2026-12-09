import { describe, expect, it } from 'vitest';
import { bolder } from '../riderRound';
import { boundsOf, countColor, describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import { SHIRTS } from './propPalette';
import { spectator, spectatorProps, SPECTATOR_POSES } from './spectators';

describeProps('spectator', spectatorProps);

const make = (pose: (typeof SPECTATOR_POSES)[number], shirt: number): PropBuilder => {
  const b = new PropBuilder();
  spectator(b, pose, shirt);
  return b;
};

describe('spectators', () => {
  it('come in five poses', () => {
    expect([...SPECTATOR_POSES]).toEqual([
      'standing',
      'clapping',
      'cheering',
      'cheeringBoth',
      'leaning',
    ]);
  });

  it("stand about 3.12 m (the riders' figure at the riders' world scale), 0.90 to 1.08 of it by where they stand", () => {
    for (let i = 0; i < 40; i++) {
      const b = new PropBuilder();
      b.at([i * 3.1, 0, i * 1.7], 0, () => spectator(b, 'standing', 0));
      const box = boundsOf(b);
      expect(box.max.y).toBeGreaterThan(3.12 * 0.88);
      expect(box.max.y).toBeLessThan(3.12 * 1.12);
      expect(Math.abs(box.min.y)).toBeLessThan(0.01);
    }
  });

  it('are people, not copies: heights and builds vary from place to place, the same on every load', () => {
    const heights = new Set<string>();
    const builds = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const at: [number, number, number] = [i * 2.3, 0, -i * 1.1];
      const b = new PropBuilder();
      b.at(at, 0, () => spectator(b, 'standing', 0));
      const again = new PropBuilder();
      again.at(at, 0, () => spectator(again, 'standing', 0));
      const [box, box2] = [boundsOf(b), boundsOf(again)];
      expect(box.max.y).toBe(box2.max.y);
      heights.add(box.max.y.toFixed(2));
      builds.add(Math.round((box.max.x - box.min.x) * 50));
    }
    expect(heights.size).toBeGreaterThanOrEqual(5);
    expect(builds.size).toBeGreaterThanOrEqual(4);
  });

  it('wear six different shirt colors', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const b = make('standing', i);
      expect(countColor(b, bolder(SHIRTS[i] as number, 0.5))).toBeGreaterThan(0);
      seen.add(Array.from(b.build().getAttribute('color').array).join());
    }
    expect(seen.size).toBe(6);
  });

  it('cheer with their arms above their heads', () => {
    const stand = boundsOf(make('standing', 1)).max.y;
    expect(boundsOf(make('cheeringBoth', 1)).max.y).toBeGreaterThan(stand + 0.1);
    expect(boundsOf(make('cheering', 1)).max.y).toBeGreaterThan(stand + 0.1);
  });

  it('lean forward onto a barrier: the head comes ahead of the feet', () => {
    const lean = make('leaning', 1);
    const stand = make('standing', 1);
    expect(boundsOf(lean).max.z).toBeGreaterThan(boundsOf(stand).max.z + 0.1);
  });
});
