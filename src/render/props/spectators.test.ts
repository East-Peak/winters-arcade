import { describe, expect, it } from 'vitest';
import { centroidOfColor, boundsOf, countColor, describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP, SHIRTS } from './propPalette';
import { spectator, spectatorProps, SPECTATOR_POSES } from './spectators';

describeProps('spectator', spectatorProps);

const make = (pose: (typeof SPECTATOR_POSES)[number], shirt: number): PropBuilder => {
  const b = new PropBuilder();
  spectator(b, pose, shirt);
  return b;
};

describe('spectators', () => {
  it('come in three poses', () => {
    expect([...SPECTATOR_POSES]).toEqual(['standing', 'armsUp', 'leaning']);
  });

  it('stand about 2.9 m (the riders figure at the riders world scale), a head and a torso and legs, not a box', () => {
    const b = make('standing', 0);
    const box = boundsOf(b);
    expect(box.max.y).toBeGreaterThan(2.8);
    expect(box.max.y).toBeLessThan(3.0);
    expect(countColor(b, PROP.skin)).toBeGreaterThan(0);
    expect(countColor(b, PROP.hair)).toBeGreaterThan(0);
    expect(countColor(b, SHIRTS[0])).toBeGreaterThan(0);
    const legs = countColor(b, PROP.jeans) + countColor(b, PROP.shorts);
    expect(legs).toBeGreaterThan(0);
    // The shirt above the legs, the head (its hair) above the shirt.
    const shirtY = centroidOfColor(b, SHIRTS[0])[1];
    expect(centroidOfColor(b, PROP.hair)[1]).toBeGreaterThan(shirtY);
    expect(shirtY).toBeGreaterThan(centroidOfColor(b, PROP.jeans)[1]);
  });

  it('wear six different shirt colors', () => {
    expect(new Set(SHIRTS).size).toBe(6);
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const b = make('standing', i);
      expect(countColor(b, SHIRTS[i] as number)).toBeGreaterThan(0);
      seen.add(Array.from(b.build().getAttribute('color').array).join());
    }
    expect(seen.size).toBe(6);
  });

  it('throw their arms up above their heads', () => {
    expect(boundsOf(make('armsUp', 1)).max.y).toBeGreaterThan(1.9);
    expect(boundsOf(make('armsUp', 1)).max.x - boundsOf(make('armsUp', 1)).min.x).toBeGreaterThan(
      0.8,
    );
  });

  it('lean forward onto a barrier: the head comes ahead of the feet', () => {
    const lean = make('leaning', 1);
    const stand = make('standing', 1);
    expect(centroidOfColor(lean, PROP.skin)[2]).toBeGreaterThan(
      centroidOfColor(stand, PROP.skin)[2] + 0.15,
    );
  });
});
