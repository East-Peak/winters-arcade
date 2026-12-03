import { describe, expect, it } from 'vitest';
import { beaconLit, CHEER, dogAt, REACH, reactionWeight, swayOffset } from './reaction';

describe('who reacts when', () => {
  it('does nothing for a person far ahead, and cheers fully as the rider comes up to them', () => {
    expect(reactionWeight(60, 3, CHEER)).toBe(0);
    expect(reactionWeight(CHEER.from, 3, CHEER)).toBe(0);
    expect(reactionWeight(CHEER.full, 3, CHEER)).toBe(1);
    expect(reactionWeight(0, 3, CHEER)).toBe(1);
  });

  it('builds up across the 25 m ahead, never stepping', () => {
    const w = [24, 20, 16, 14].map((a) => reactionWeight(a, 3, CHEER));
    for (let i = 1; i < w.length; i++) expect(w[i]).toBeGreaterThan(w[i - 1]!);
    expect(w[0]).toBeGreaterThan(0);
  });

  it('settles after the rider has passed, and is done 22 m behind', () => {
    expect(reactionWeight(CHEER.hold, 3, CHEER)).toBe(1);
    expect(reactionWeight(-12, 3, CHEER)).toBeGreaterThan(0);
    expect(reactionWeight(-12, 3, CHEER)).toBeLessThan(1);
    expect(reactionWeight(CHEER.until, 3, CHEER)).toBe(0);
    expect(reactionWeight(-60, 3, CHEER)).toBe(0);
  });

  it('ignores people far off to the side of the road', () => {
    expect(reactionWeight(0, 60, CHEER)).toBe(0);
    expect(reactionWeight(0, 5, CHEER)).toBe(1);
  });

  it('has the handler reach only as the rider enters the lane, and let go just after', () => {
    expect(reactionWeight(20, 3, REACH)).toBe(0);
    expect(reactionWeight(0, 3, REACH)).toBe(1);
    expect(reactionWeight(-30, 3, REACH)).toBe(0);
  });
});

describe('the sway of cloth', () => {
  it('moves both ways about nothing and never past its amplitude', () => {
    for (let t = 0; t < 10; t += 0.37) {
      expect(Math.abs(swayOffset(t, 1.2, 0.05))).toBeLessThanOrEqual(0.05);
    }
    expect(swayOffset(0.9, 0, 0.05)).not.toBe(swayOffset(0.9, 2, 0.05));
  });
});

describe('the dog on the fence run', () => {
  const run = { from: 100, to: 160 };
  it('waits sitting at the start until the rider is near', () => {
    expect(dogAt(0, run)).toEqual({ s: 100, mode: 'sit' });
    expect(dogAt(60, run)).toEqual({ s: 100, mode: 'sit' });
  });

  it('runs along the fence as the rider passes, faster than the rider', () => {
    const a = dogAt(90, run);
    const b = dogAt(100, run);
    expect(a.mode).toBe('run');
    expect(b.s).toBeGreaterThan(a.s);
    expect(b.s - a.s).toBeGreaterThan(10);
  });

  it('stops and sits at the end of the run for good', () => {
    expect(dogAt(200, run)).toEqual({ s: 160, mode: 'sit' });
    expect(dogAt(900, run)).toEqual({ s: 160, mode: 'sit' });
  });
});

describe('the mast beacon', () => {
  it('flashes red for 0.7 s of every 2 s, the same each cycle', () => {
    expect(beaconLit(0)).toBe(true);
    expect(beaconLit(0.69)).toBe(true);
    expect(beaconLit(0.71)).toBe(false);
    expect(beaconLit(1.99)).toBe(false);
    expect(beaconLit(2.3)).toBe(true);
    expect(beaconLit(101.3)).toBe(false);
    expect(beaconLit(-0.5)).toBe(false);
  });
});
