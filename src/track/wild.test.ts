import { describe, expect, it } from 'vitest';
import { pickWind } from '../sim';
import { courseDefinition } from './courses';
import { drawWild, NO_WILD, type WildData } from './wild';

const winters = courseDefinition('winters');
/** The data the full lap lists (a copy: the course's own is tested against the draw in its own file). */
const wild: WildData = {
  surprise: [
    { from: 1650, to: 1950 },
    { from: 4220, to: 4300 },
    { from: 5120, to: 5380 },
  ],
  musette: { one: 6, legs: 3, two: 1 },
};

/** The wind draw as it was before wild cards existed (a frozen copy of `pickWind`'s hash). */
function windBefore(seed: number): number {
  let t = (seed ^ 0x9e3779b9) >>> 0;
  t = Math.imul(t ^ (t >>> 16), 0x85ebca6b);
  t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}
function windByHand(seed: number) {
  let at = windBefore(seed) * winters.winds.reduce((s, o) => s + o.weight, 0);
  for (const o of winters.winds) {
    at -= o.weight;
    if (at < 0) return o.wind;
  }
  return winters.winds[winters.winds.length - 1]!.wind;
}

describe('the wild cards: the draw', () => {
  it('a course without wild data has none, whatever the seed', () => {
    for (const seed of [0, 1, 99, 4294967295]) {
      expect(drawWild(courseDefinition('slice').wild, seed)).toEqual(NO_WILD);
      expect(drawWild(undefined, seed)).toBe(NO_WILD);
    }
    expect(NO_WILD.surprise).toBeNull();
    expect(NO_WILD.musette).toBe('one');
  });

  it('is the same for the same seed', () => {
    for (let seed = 0; seed < 50; seed++)
      expect(drawWild(wild, seed)).toEqual(drawWild(wild, seed));
  });

  it('puts the surprise prime inside a listed stretch, on a 10 m mark', () => {
    for (let seed = 0; seed < 2000; seed++) {
      const { surprise } = drawWild(wild, seed);
      expect(surprise).not.toBeNull();
      const at = surprise as number;
      expect(wild.surprise.some((s) => at >= s.from && at <= s.to)).toBe(true);
      expect(at % 10).toBe(0);
    }
  });

  it('draws every stretch and every musette over many seeds', () => {
    const stretches = new Set<number>();
    const bags = new Set<string>();
    for (let seed = 0; seed < 2000; seed++) {
      const d = drawWild(wild, seed);
      stretches.add(wild.surprise.findIndex((s) => (d.surprise as number) <= s.to));
      bags.add(d.musette);
    }
    expect(stretches.size).toBe(wild.surprise.length);
    expect([...bags].sort()).toEqual(['legs', 'one', 'two']);
  });

  it('draws the musette near 6, 3 and 1 in 10', () => {
    const n = { one: 0, legs: 0, two: 0 };
    for (let seed = 0; seed < 5000; seed++) n[drawWild(wild, seed).musette]++;
    expect(n.one / 5000).toBeGreaterThan(0.56);
    expect(n.one / 5000).toBeLessThan(0.64);
    expect(n.legs / 5000).toBeGreaterThan(0.27);
    expect(n.legs / 5000).toBeLessThan(0.33);
    expect(n.two / 5000).toBeGreaterThan(0.08);
    expect(n.two / 5000).toBeLessThan(0.12);
  });

  it('each card is its own stream: the musette does not move the place, nor the place the musette', () => {
    const heavyBags: WildData = { ...wild, musette: { one: 1, legs: 1, two: 8 } };
    const oneStretch: WildData = { ...wild, surprise: [{ from: 5120, to: 5120 }] };
    let bagsMoved = 0;
    let placesMoved = 0;
    for (let seed = 0; seed < 300; seed++) {
      const base = drawWild(wild, seed);
      if (drawWild(heavyBags, seed).surprise !== base.surprise) placesMoved++;
      if (drawWild(oneStretch, seed).musette !== base.musette) bagsMoved++;
    }
    expect(placesMoved).toBe(0);
    expect(bagsMoved).toBe(0);
  });

  it('leaves the wind a seed gives exactly where it was', () => {
    for (let seed = 0; seed < 5000; seed++) {
      drawWild(wild, seed);
      expect(pickWind(winters.winds, seed)).toEqual(windByHand(seed));
    }
  });
});
