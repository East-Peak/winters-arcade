import { Box3, Color } from 'three';
import { describe, expect, it } from 'vitest';
import { describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP } from './propPalette';
import {
  chevronBoard,
  diamondSign,
  DIAMOND_VARIANTS,
  highwaySign,
  mailboxCluster,
  mileMarker,
  signProps,
  stopSign,
} from './signs';

const bounds = (b: PropBuilder): Box3 =>
  new Box3().setFromBufferAttribute(b.build().getAttribute('position') as never);

const colorCount = (b: PropBuilder, hex: number): number => {
  const c = b.build().getAttribute('color');
  const want = new Color().setHex(hex);
  let n = 0;
  for (let i = 0; i < c.count; i++) {
    if (
      Math.abs(c.getX(i) - want.r) < 0.02 &&
      Math.abs(c.getY(i) - want.g) < 0.02 &&
      Math.abs(c.getZ(i) - want.b) < 0.02
    )
      n++;
  }
  return n;
};

describeProps('sign', signProps);

describe('stop sign', () => {
  it('is a red octagon 0.75 m across on a post, facing +z', () => {
    const b = new PropBuilder();
    stopSign(b);
    const box = bounds(b);
    expect(box.max.x - box.min.x).toBeCloseTo(0.75, 1);
    expect(box.max.y).toBeGreaterThan(2);
    expect(colorCount(b, PROP.signRed)).toBeGreaterThan(0);
    expect(colorCount(b, PROP.signWhite)).toBeGreaterThan(0);
  });
});

describe('diamond warning signs', () => {
  it('come in five symbol variants, all yellow with black marks', () => {
    expect(DIAMOND_VARIANTS).toEqual([
      'arrowLeft',
      'arrowRight',
      'curveLeft',
      'curveRight',
      'narrowBridge',
    ]);
    const seen = new Set<string>();
    for (const v of DIAMOND_VARIANTS) {
      const b = new PropBuilder();
      diamondSign(b, v);
      expect(colorCount(b, PROP.signYellow)).toBeGreaterThan(0);
      expect(colorCount(b, PROP.signBlack)).toBeGreaterThan(0);
      seen.add(Array.from(b.build().getAttribute('position').array).join());
    }
    expect(seen.size).toBe(5);
  });

  it('mirror: the left arrow is the right arrow flipped', () => {
    const l = new PropBuilder();
    diamondSign(l, 'arrowLeft');
    const r = new PropBuilder();
    diamondSign(r, 'arrowRight');
    expect(bounds(l).min.x).toBeCloseTo(-bounds(r).max.x, 5);
  });
});

describe('chevron board', () => {
  it('is a yellow board with a black chevron', () => {
    const b = new PropBuilder();
    chevronBoard(b);
    expect(colorCount(b, PROP.signYellow)).toBeGreaterThan(0);
    expect(colorCount(b, PROP.signBlack)).toBeGreaterThan(0);
  });
});

describe('highway sign', () => {
  it('is a blank green panel on two posts', () => {
    const b = new PropBuilder();
    highwaySign(b);
    const box = bounds(b);
    expect(box.max.x - box.min.x).toBeGreaterThan(3);
    expect(colorCount(b, PROP.signGreen)).toBeGreaterThan(0);
  });
});

describe('mile marker', () => {
  it('is a short white post under a meter tall', () => {
    const b = new PropBuilder();
    mileMarker(b);
    expect(bounds(b).max.y).toBeLessThan(1.1);
  });
});

describe('mailbox cluster', () => {
  it('holds four boxes on one post', () => {
    const b = new PropBuilder();
    mailboxCluster(b);
    expect(b.triangleCount).toBe(10 + 10 + 4 * 10);
  });
});
