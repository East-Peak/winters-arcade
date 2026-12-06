import { describe, expect, it } from 'vitest';
import { withOverrides } from './league/knobs';
import { realRoots } from './overrides';
import { raceSeed } from './plan';
import { playRace } from './play';
import { LAB } from './policy';
import { shippedRoster } from '../game/field';
import type { Race } from '../game/types';
import { TUNING } from '../sim';
import { courseTrack } from './play';
import { finishLine } from '../track/course';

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
      attackSitUntil: 0,
      attackSkill: 0,
      attackPush: 1,
      expertTiming: 1,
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
    // The timetable's first boost moves from 10 s to 30 s. A boost before it is the rider answering an
    // attack, off the timetable: with eleven rivals someone attacks early (one at 19.55 s on this seed),
    // so the first boost is no longer the timetable's. The default has three on the timetable before 30 s
    // (10, 18, 26); waiting leaves one (the answer) and puts the timetable's first at 30.03 s.
    const waited = attacks(['LAB.attackFirst=30']).at;
    expect(waited.some((t) => t >= 30 && t < 31)).toBe(true);
    expect(waited.filter((t) => t < 30).length).toBeLessThan(
      attacks([]).at.filter((t) => t < 30).length,
    );
    // The timetable's boosts sit at the first one plus whole gaps (a step's rounding adds 0.01 s each). A boost
    // anywhere else is off the timetable: the rider answering an attack (30.03 s: with eleven rivals someone
    // attacks early), or a timetable boost held back until the rider is idle again. Measured on this seed: the
    // grid boosts are at 10.02, 26.03 and 74.03 s. Every consecutive pair of them keeps the gap, not only the
    // first, and the wider gap thins the boosts: 3 by 30.5 s against 4 on the default.
    const GAP = 16;
    const staggered = attacks([`LAB.attackGap=${GAP}`]).at;
    const first = staggered[0] as number;
    const timetable = staggered.filter((t) => {
      const k = Math.round((t - first) / GAP);
      return Math.abs(t - (first + k * GAP)) <= 0.1;
    });
    expect(timetable.length, JSON.stringify(staggered)).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < timetable.length; i++) {
      expect((timetable[i] as number) - (timetable[i - 1] as number)).toBeGreaterThanOrEqual(GAP);
    }
    expect(staggered.filter((t) => t < 30.5).length).toBeLessThan(
      attacks([]).at.filter((t) => t < 30.5).length,
    );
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
    const lap = shippedRoster(courseTrack('winters').course);
    expect(on.cares.slice(1)).toEqual(lap.slice(1).map((r) => r.tactics?.care));
    expect(on.allies.slice(1)).toEqual(lap.slice(1).map((r) => r.ally));
    expect(ridden('winters', ['LAB.slice.tactics=1']).record).toEqual(ridden('winters', []).record);
  }, 60_000);

  it('scales how soon the riders care and how willing they are, and can ride without alliances', () => {
    const lap = shippedRoster(courseTrack('winters').course);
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

describe('where the attacker rides', () => {
  const sheltered = (set: string[]): number =>
    withOverrides(set, realRoots(), () =>
      SEEDS.reduce((sum, seed) => sum + playRace({ seed, persona: 'attacker' }).draftSec, 0),
    );

  it('can sit on the wheels until a distance from the line, and only then go', () => {
    expect(sheltered(['LAB.attackSitUntil=600'])).toBeGreaterThan(sheltered([]) * 1.5);
  }, 60_000);

  it('can be built on the expert’s skill, and can leave the pushing to that rider’s own habit', () => {
    expect(pushed('attacker', ['LAB.attackPush=0'])).toBeLessThan(pushed('attacker', []));
    const places = (set: string[]): number[] =>
      withOverrides(set, realRoots(), () =>
        SEEDS.map((seed) => playRace({ seed, persona: 'attacker' }).totalTime ?? 0),
      );
    expect(places(['LAB.attackSkill=1'])).not.toEqual(places([]));
  }, 60_000);
});

describe('the expert taught the late attack', () => {
  /** How far from the line the expert was when it lit its first boost, in one race. */
  const firstBoost = (set: string[], seed: number): number =>
    withOverrides(set, realRoots(), () => {
      let toGo = -1;
      playRace({
        seed,
        persona: 'expert',
        onStep: (_before: Race, race: Race) => {
          if (toGo < 0 && race.events.some((e) => e.type === 'attack' && e.rider === 0)) {
            toGo = finishLine(courseTrack('slice').course).at - race.riders[0]!.s;
          }
        },
      });
      return toGo;
    });

  it('is the lab’s expert on the slice as shipped: no boost until 1,100 m from the line', () => {
    for (const seed of SEEDS.slice(0, 3)) {
      const at = firstBoost([], seed);
      expect(at).toBeLessThanOrEqual(1100);
      expect(at).toBeGreaterThan(1000);
    }
  }, 60_000);

  it('is a slice timing: as shipped the full lap’s expert rides as it always did', () => {
    const ride = (set: string[]) =>
      withOverrides(set, realRoots(), () =>
        playRace({ seed: SEEDS[2] as number, persona: 'expert', course: 'winters' }),
      );
    const plain = ride(['LAB.expertTiming=0']);
    expect(ride([])).toEqual(plain);
    expect(ride(['LAB.expertTiming=2'])).not.toEqual(plain);
  }, 120_000);

  it('switched off, the slice’s expert spends its boosts as it always did', () => {
    const plain = (set: string[]) =>
      withOverrides(set, realRoots(), () =>
        playRace({ seed: SEEDS[2] as number, persona: 'expert' }),
      );
    expect(plain(['LAB.expertTiming=0'])).not.toEqual(plain([]));
    expect(firstBoost(['LAB.expertTiming=0'], SEEDS[2] as number)).toBeGreaterThan(1100);
  }, 60_000);

  it('switched on, holds every boost until 1,100 m from the line, then spends them', () => {
    for (const seed of SEEDS.slice(0, 3)) {
      const at = firstBoost(['LAB.expertTiming=1'], seed);
      expect(at).toBeLessThanOrEqual(1100);
      expect(at).toBeGreaterThan(1000);
    }
  }, 60_000);
});
