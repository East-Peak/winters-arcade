import { describe, expect, it } from 'vitest';
import { withOverrides } from './league/knobs';
import { realRoots } from './overrides';
import { raceSeed } from './plan';
import { playRace } from './play';
import { LAB } from './policy';

const SEEDS = [0, 1, 2, 3].map((i) => raceSeed(1, i));
const pushed = (style: 'honest' | 'attacker' | 'expert', set: string[]): number =>
  withOverrides(set, realRoots(), () =>
    SEEDS.reduce((sum, seed) => sum + playRace({ seed, persona: style }).pushSec, 0),
  );

describe('the lab riders’ Legs policy', () => {
  it('ships as the riders always rode: push a ramp down to 0.08, the attacker down to 0.1', () => {
    expect(LAB).toEqual({ reserve: 0.08, attackerReserve: 0.1 });
  });

  it('is a root `--set` can reach, and is put back after', () => {
    withOverrides(['LAB.reserve=0.4'], realRoots(), () => expect(LAB.reserve).toBe(0.4));
    expect(LAB.reserve).toBe(0.08);
  });

  it('makes the skilled riders keep a reserve: they push less with more held back', () => {
    for (const style of ['honest', 'expert'] as const) {
      expect(pushed(style, ['LAB.reserve=0.44']), style).toBeLessThan(pushed(style, []));
    }
  }, 60_000);

  it('gives the attacker its own reserve, so an exploiter who adapts can be ridden too', () => {
    expect(pushed('attacker', ['LAB.attackerReserve=0.4'])).toBeLessThan(pushed('attacker', []));
    expect(pushed('attacker', ['LAB.reserve=0.44'])).toBe(pushed('attacker', []));
  }, 60_000);
});
