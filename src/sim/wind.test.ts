import { describe, expect, it } from 'vitest';
import {
  CALM,
  compassName,
  onRoad,
  pickWind,
  strengthWord,
  windLine,
  windWord,
  type Wind,
} from './wind';

const south = (speed: number): Wind => ({ from: 180, speed });

describe('onRoad', () => {
  it('is a pure headwind when the wind comes from where the road is heading', () => {
    const { head, cross } = onRoad(south(5), Math.PI);
    expect(head).toBeCloseTo(5, 9);
    expect(cross).toBeCloseTo(0, 9);
  });
  it('is a tailwind (negative head) when the wind comes from behind', () => {
    expect(onRoad(south(5), 0).head).toBeCloseTo(-5, 9);
  });
  it('blows toward the right when it comes from the rider left', () => {
    // Riding north; wind from the west blows east, toward the rider's right.
    const { head, cross } = onRoad({ from: 270, speed: 4 }, 0);
    expect(head).toBeCloseTo(0, 9);
    expect(cross).toBeCloseTo(4, 9);
  });
  it('blows toward the left when it comes from the rider right', () => {
    expect(onRoad({ from: 90, speed: 4 }, 0).cross).toBeCloseTo(-4, 9);
  });
  it('is exactly nothing in calm air, whatever the road does', () => {
    expect(onRoad(CALM, 1.234)).toEqual({ head: 0, cross: 0 });
  });
});

describe('pickWind', () => {
  const options = [
    { wind: south(3), weight: 3 },
    { wind: south(7), weight: 1 },
  ];
  it('is the same for the same seed', () => {
    expect(pickWind(options, 41)).toBe(pickWind(options, 41));
  });
  it('always returns the only option of a one-wind course', () => {
    for (let seed = 0; seed < 20; seed++) {
      expect(pickWind([{ wind: CALM, weight: 1 }], seed)).toBe(CALM);
    }
  });
  it('follows the weights over many seeds', () => {
    let strong = 0;
    for (let seed = 0; seed < 2000; seed++) if (pickWind(options, seed).speed === 7) strong++;
    expect(strong / 2000).toBeGreaterThan(0.2);
    expect(strong / 2000).toBeLessThan(0.3);
  });
});

describe('words', () => {
  it('names the compass point the wind comes from', () => {
    expect(compassName(225)).toBe('southwest');
    expect(compassName(0)).toBe('north');
    expect(compassName(359)).toBe('north');
  });
  it('grades the strength', () => {
    expect(strengthWord(0)).toBe('CALM');
    expect(strengthWord(3)).toBe('BREEZE');
    expect(strengthWord(9)).toBe('WINDY');
  });
  it('writes the title line', () => {
    expect(windLine({ from: 225, speed: 3 })).toBe('Wind: southwest, breezy');
    expect(windLine(CALM)).toBe('Wind: calm');
  });
});

describe('windWord', () => {
  it('names the bigger part of the wind on the road', () => {
    expect(windWord({ head: 4, cross: 2 })).toBe('HEADWIND');
    expect(windWord({ head: -4, cross: 2 })).toBe('TAILWIND');
    expect(windWord({ head: 1, cross: -3 })).toBe('CROSSWIND');
    expect(windWord({ head: 1, cross: 3 })).toBe('CROSSWIND');
  });
  it('says nothing in calm air or a whisper', () => {
    expect(windWord({ head: 0, cross: 0 })).toBeNull();
    expect(windWord({ head: 0.4, cross: -0.4 })).toBeNull();
  });
});
