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

  it("stand about 2.9 m (the riders' figure at the riders' world scale): a head, torso, legs and shoes", () => {
    const b = make('standing', 0);
    const box = boundsOf(b);
    expect(box.max.y).toBeGreaterThan(2.7);
    expect(box.max.y).toBeLessThan(3.2);
    expect(Math.abs(box.min.y)).toBeLessThan(0.01);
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
