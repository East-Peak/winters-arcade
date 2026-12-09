import { Box3, Color } from 'three';
import { describe, expect, it } from 'vitest';
import {
  crowdBarrier,
  fenceProps,
  fenceRail,
  fenceWire,
  guardrail,
  pipeGate,
  GUARDRAIL_BAY,
} from './fences';
import { describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP } from './propPalette';

const bounds = (b: PropBuilder): Box3 =>
  new Box3().setFromBufferAttribute(b.build().getAttribute('position') as never);

const usesColor = (b: PropBuilder, hex: number): boolean => {
  const c = b.build().getAttribute('color');
  const want = new Color().setHex(hex);
  for (let i = 0; i < c.count; i++) {
    const near = (a: number, w: number): boolean => Math.abs(a - w) < 0.2 * Math.max(w, 0.2);
    if (near(c.getX(i), want.r) && near(c.getY(i), want.g) && near(c.getZ(i), want.b)) return true;
  }
  return false;
};

describeProps('fence', fenceProps);

describe('wire fence', () => {
  it('puts a post every 3 m with three strands in each bay', () => {
    const one = new PropBuilder();
    fenceWire(one, 3);
    // two 10-triangle posts and three 4-triangle double-sided strands
    expect(one.triangleCount).toBe(2 * 10 + 3 * 4);
    const three = new PropBuilder();
    fenceWire(three, 9);
    expect(three.triangleCount).toBe(4 * 10 + 9 * 4);
  });

  it('runs the requested length along +z', () => {
    const b = new PropBuilder();
    fenceWire(b, 15);
    const box = bounds(b);
    expect(box.max.z - box.min.z).toBeCloseTo(15.1, 1);
    expect(box.max.y).toBeCloseTo(1.2, 2);
  });

  it('keeps a short remainder as a final bay rather than dropping it', () => {
    const b = new PropBuilder();
    fenceWire(b, 7);
    expect(bounds(b).max.z).toBeCloseTo(7.05, 2);
  });
});

describe('wooden rail fence', () => {
  it('has two rails per bay and posts every 2.4 m', () => {
    const b = new PropBuilder();
    fenceRail(b, 4.8);
    expect(b.triangleCount).toBe(3 * 10 + 2 * 2 * 4);
  });
});

describe('pipe gate', () => {
  it('spans its width between two posts, over a meter tall', () => {
    const b = new PropBuilder();
    pipeGate(b, 3.6);
    const box = bounds(b);
    expect(box.max.x - box.min.x).toBeCloseTo(3.6 + 0.15, 1);
    expect(box.max.y).toBeGreaterThan(1.2);
    expect(usesColor(b, PROP.galvanized)).toBe(true);
  });
});

describe('guardrail', () => {
  it('has reflectors on its posts and a post every 3.81 m', () => {
    const b = new PropBuilder();
    guardrail(b, 3);
    expect(usesColor(b, PROP.reflector)).toBe(true);
    expect(bounds(b).max.z - bounds(b).min.z).toBeCloseTo(3 * GUARDRAIL_BAY + 0.15, 2);
    // four 10-triangle posts, the 10-triangle rail (no underside), a 2-triangle reflector each
    expect(b.triangleCount).toBe(4 * 10 + 24 + 20 + 4 * 2);
  });
});

describe('crowd barrier', () => {
  it('has a red band across each white panel, on both faces', () => {
    const b = new PropBuilder();
    crowdBarrier(b, 2);
    expect(usesColor(b, PROP.signRed)).toBe(true);
    expect(usesColor(b, PROP.signWhite)).toBe(true);
  });

  it('chains panels that are a meter or more tall', () => {
    const b = new PropBuilder();
    crowdBarrier(b, 2);
    const box = bounds(b);
    expect(box.max.y).toBeGreaterThanOrEqual(1.0);
    expect(box.max.z - box.min.z).toBeCloseTo(5, 0);
  });
});
