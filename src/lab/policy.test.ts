import { describe, expect, it } from 'vitest';
import { withOverrides } from './league/knobs';
import { realRoots } from './overrides';
import { raceSeed } from './plan';
import { playRace } from './play';
import { LAB } from './policy';
import { rosterFor } from '../game/roster';
import type { Race } from '../game/types';
import { TUNING } from '../sim';
import { courseTrack } from './play';

const SEEDS = [0, 1, 2, 3].map((i) => raceSeed(1, i));
const pushed = (style: 'honest' | 'attacker' | 'expert', set: string[]): number =>
  withOverrides(set, realRoots(), () =>
    SEEDS.reduce((sum, seed) => sum + playRace({ seed, persona: style }).pushSec, 0),
  );

describe('the lab riders’ Legs policy', () => {
  it('ships as the riders always rode: push a ramp down to 0.08, the attacker down to 0.1', () => {
    expect(LAB).toEqual({
      reserve: 0.08,
      attackerReserve: 0.1,
      attackFirst: 10,
      attackGap: 8,
      attackSave: 0,
      slice: { tactics: 0, care: 1, willing: 1, allies: 1 },
    });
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

/** The player's boosts in one attacker race: when each was lit, and the fewest it held before the last 400 m. */
function attacks(set: string[]): { at: number[]; fewest: number } {
  return withOverrides(set, realRoots(), () => {
    const at: number[] = [];
    let fewest = Infinity;
    playRace({
      seed: SEEDS[0] as number,
      persona: 'attacker',
      onStep: (_before: Race, race: Race) => {
        const me = race.riders[0]!;
        if (race.events.some((e) => e.type === 'attack' && e.rider === 0)) at.push(race.time);
        if (race.phase === 'racing' && me.s < 1500) fewest = Math.min(fewest, me.effort.matches);
      },
    });
    return { at, fewest };
  });
}

describe('the attacker’s boost policy', () => {
  it('ships as the script it was: the first boost at 10 s, then one every 8 s, none saved', () => {
    const { at, fewest } = attacks([]);
    expect(at[0]).toBeGreaterThanOrEqual(10);
    expect(at[0]).toBeLessThan(11);
    expect((at[1] as number) - (at[0] as number)).toBeCloseTo(8, 0);
    expect(fewest).toBe(0);
  }, 60_000);

  it('can wait, stagger and save: three numbers a search can move', () => {
    expect(attacks(['LAB.attackFirst=30']).at[0]).toBeGreaterThanOrEqual(30);
    const staggered = attacks(['LAB.attackGap=16']).at.filter((t) => t < 50);
    for (let i = 1; i < staggered.length; i++) {
      expect((staggered[i] as number) - (staggered[i - 1] as number)).toBeGreaterThanOrEqual(16);
    }
    expect(attacks(['LAB.attackSave=2']).fewest).toBeGreaterThanOrEqual(2);
    expect(TUNING.effort.startMatches).toBeGreaterThan(2);
  }, 60_000);
});

describe('the slice with the full lap’s tactics', () => {
  /** The computer riders' tactics and whether jobs were ever handed out, in one race. */
  const ridden = (course: 'slice' | 'winters', set: string[]) =>
    withOverrides(set, realRoots(), () => {
      let jobs = false;
      let cares: (number | undefined)[] = [];
      let allies: (string | undefined)[] = [];
      const record = playRace({
        seed: SEEDS[1] as number,
        persona: 'attacker',
        course,
        ...(course === 'winters' && { capSeconds: 40 }),
        onStep: (_before: Race, race: Race) => {
          jobs ||= race.allocation.tick >= 0;
          cares = race.riders.map((r) => r.profile.tactics?.care);
          allies = race.riders.map((r) => r.profile.ally);
        },
      });
      return { jobs, cares, allies, record };
    });

  it('is off as shipped: the slice’s riders have no tactics and nobody is given a job', () => {
    const plain = ridden('slice', []);
    expect(plain.jobs).toBe(false);
    expect(plain.cares.every((c) => c === undefined)).toBe(true);
  }, 60_000);

  it('switches them on for the slice only: the riders care, and jobs are handed out', () => {
    const on = ridden('slice', ['LAB.slice.tactics=1']);
    expect(on.jobs).toBe(true);
    const lap = rosterFor(courseTrack('winters').course);
    expect(on.cares.slice(1)).toEqual(lap.slice(1).map((r) => r.tactics?.care));
    expect(on.allies.slice(1)).toEqual(lap.slice(1).map((r) => r.ally));
    expect(ridden('winters', ['LAB.slice.tactics=1']).record).toEqual(ridden('winters', []).record);
  }, 60_000);

  it('scales how soon the riders care and how willing they are, and can ride without alliances', () => {
    const lap = rosterFor(courseTrack('winters').course);
    const scaled = ridden('slice', [
      'LAB.slice.tactics=1',
      'LAB.slice.care=0.5',
      'LAB.slice.allies=0',
    ]);
    expect(scaled.cares.slice(1)).toEqual(lap.slice(1).map((r) => (r.tactics?.care ?? 0) * 0.5));
    expect(scaled.allies.every((a) => a === undefined)).toBe(true);
    // The scales are the slice's: they do nothing while its tactics are off.
    expect(ridden('slice', ['LAB.slice.care=0.5']).record).toEqual(ridden('slice', []).record);
  }, 60_000);
});
