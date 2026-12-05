import { describe, expect, it } from 'vitest';
import { lodScore, nearCap, nextNear, RIDER_LOD, sightRadius } from './riderLod';

const { farAt, band } = RIDER_LOD;
const all = (n: number, near: boolean): boolean[] => Array.from({ length: n }, () => near);

describe('which riders are drawn in full', () => {
  it('is everyone, for six riders close to the camera', () => {
    expect(nextNear(all(6, true), [16, 18, 20, 22, 24, 26], nearCap(6))).toEqual(all(6, true));
    // ...whatever they were drawn as before.
    expect(nextNear(all(6, false), [16, 18, 20, 22, 24, 26], nearCap(6))).toEqual(all(6, true));
  });

  it('never caps the six: only distance sends one of them far', () => {
    expect(nearCap(6)).toBe(6);
    expect(nearCap(2)).toBe(2);
    const near = nextNear(all(6, true), [16, 18, 20, 22, 24, farAt + band], nearCap(6));
    expect(near).toEqual([true, true, true, true, true, false]);
  });

  it('goes far past the far distance and comes back inside it, with a band between where it keeps what it was', () => {
    const one = (was: boolean, d: number): boolean => nextNear([was], [d], 6)[0]!;
    expect(one(true, farAt + band / 2 + 0.1)).toBe(false);
    expect(one(false, farAt - band / 2 - 0.1)).toBe(true);
    for (const d of [farAt - band / 2 + 0.1, farAt, farAt + band / 2 - 0.1]) {
      expect(one(true, d)).toBe(true);
      expect(one(false, d)).toBe(false);
    }
  });

  it('never flickers for a rider hovering at the far distance', () => {
    let near = true;
    let changes = 0;
    for (let i = 0; i < 200; i++) {
      const next: boolean = nextNear([near], [farAt + Math.sin(i) * (band / 2 - 0.5)], 6)[0]!;
      if (next !== near) changes++;
      near = next;
    }
    expect(changes).toBe(0);
  });

  it('draws only the nearest few of a big field in full', () => {
    const cap = nearCap(20);
    expect(cap).toBe(4);
    const distances = Array.from({ length: 20 }, (_, i) => 16 + i * 1.5);
    const near = nextNear(all(20, true), distances, cap);
    // The first evaluation of a new race: the nearest `cap`, and the ones in the keep band behind them.
    expect(near.filter(Boolean).length).toBeLessThanOrEqual(cap + RIDER_LOD.keep);
    expect(near.slice(0, cap)).toEqual(all(cap, true));
    expect(near.slice(cap + RIDER_LOD.keep)).toEqual(all(20 - cap - RIDER_LOD.keep, false));
  });

  it('never draws more than the cap and its keep band (six of a big field) in full, however the bunch churns', () => {
    const cap = nearCap(20);
    let near = all(20, false);
    let seed = 7;
    const random = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const distances = Array.from({ length: 20 }, (_, i) => 16 + i * 1.2);
    for (let frame = 0; frame < 2000; frame++) {
      for (let i = 0; i < 20; i++)
        distances[i] = Math.max(5, distances[i]! + (random() - 0.5) * 0.6);
      near = nextNear(near, distances, cap);
      expect(near.filter(Boolean).length).toBeLessThanOrEqual(cap + RIDER_LOD.keep);
      expect(cap + RIDER_LOD.keep).toBe(6);
      // The nearest of all is always in full.
      expect(near[distances.indexOf(Math.min(...distances))]).toBe(true);
    }
  });

  it('holds riders at the edge of the cap: two trading places settle at once and never flip back', () => {
    const cap = 5;
    const base = [10, 12, 14, 16, 18, 20, 22, 24];
    let near = nextNear(all(8, false), base, cap);
    expect(near).toEqual([true, true, true, true, true, false, false, false]);
    let changes = 0;
    for (let i = 0; i < 100; i++) {
      const d = [...base];
      // The riders ranked fifth and sixth trade places, back and forth.
      if (i % 2 === 0) [d[4], d[5]] = [d[5]!, d[4]!];
      const next = nextNear(near, d, cap);
      changes += next.filter((v, k) => v !== near[k]).length;
      near = next;
    }
    // The sixth comes near the first time it is fifth, and from then on both keep what they have.
    expect(changes).toBe(1);
    expect(near.filter(Boolean)).toHaveLength(cap + 1);
  });

  it('takes a move of three places to flip a rider twice: the scramble off the start grid does not', () => {
    const cap = 4;
    const base = [10, 12, 14, 16, 18, 20, 22, 24];
    let near = nextNear(all(8, false), base, cap);
    expect(near).toEqual([true, true, true, true, false, false, false, false]);
    // The fourth rider drops two places and comes back, over and over: it stays in full throughout.
    let flips = 0;
    for (let i = 0; i < 50; i++) {
      const d = [...base];
      if (i % 2 === 0) d[3] = 21;
      const next = nextNear(near, d, cap);
      if (next[3] !== near[3]) flips++;
      near = next;
    }
    expect(flips).toBe(0);
  });

  it('is settled by the list alone: the same answer whichever order the riders are listed in', () => {
    const d = [30, 12, 55, 18, 41, 16, 20, 25];
    const near = nextNear(all(8, true), d, 3);
    const flipped = nextNear(all(8, true), [...d].reverse(), 3).reverse();
    expect(flipped).toEqual(near);
  });
});

describe('the score a rider is ranked by', () => {
  it('is nothing at all for the player, who is therefore always drawn in full', () => {
    expect(lodScore(16, true, true)).toBe(0);
    // Riders behind the player sit nearer the chase camera than the player does: the player still ranks first.
    const scores = [
      lodScore(16, true, true),
      ...[11, 12, 12.5, 13, 14, 15, 15.5].map((d) => lodScore(d, true)),
    ];
    expect(nextNear([], scores, 5)[0]).toBe(true);
  });

  it('is the distance from the camera for a rider the camera can see', () => {
    expect(lodScore(20, true)).toBe(20);
  });

  it('puts a rider the camera cannot see behind every rider it can: no place in full is spent off screen', () => {
    expect(lodScore(6, false)).toBeGreaterThan(lodScore(RIDER_LOD.farAt + RIDER_LOD.band, true));
    // Nearer ones still rank ahead of further ones among those out of sight.
    expect(lodScore(6, false)).toBeLessThan(lodScore(12, false));
    // Under the camera and out of the picture, three riders; in the picture, six: the six get the places.
    const scores = [
      lodScore(16, true, true),
      ...[9, 10, 11].map((d) => lodScore(d, false)),
      ...[17, 19, 21, 23, 25, 27].map((d) => lodScore(d, true)),
    ];
    const near = nextNear([], scores, 5);
    expect(near.slice(1, 4)).toEqual([false, false, false]);
    expect(near.slice(4, 8)).toEqual([true, true, true, true]);
  });
});

describe('whether the camera can see a rider', () => {
  it('is judged by a bigger ball for a rider drawn in full than for a far one: at the edge of the picture it keeps what it has', () => {
    expect(sightRadius(true)).toBeGreaterThan(sightRadius(false) + 1);
    // The smaller ball still holds the whole rider and bike (2.3 m long, 2.3 m tall at the game's scale).
    expect(sightRadius(false)).toBeGreaterThanOrEqual(1.6);
  });
});
