import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { holdLaneSteer } from '../game/dynamics';
import { GAME } from '../game/config';
import { createRace, stepRace } from '../game/race';
import type { RiderProfile } from '../game/roster';
import type { Control, Race } from '../game/types';
import { CALM, type Wind } from '../sim';
import profile from '../data/course-profile.json';
import { buildTrack } from '../track/build';
import { freezeCourse, padAt, pieces } from '../track/course';
import { courseDefinition, trackConfig } from '../track/courses';
import { sampleAt } from '../track/query';
import type { CoursePoint, Track } from '../track/types';
import { courseTrack } from './play';
import { createRng, deriveSeed } from './rng';
import { variedRoster } from './variation';

/**
 * Goal B3, "a pad is a choice, not a gift". Each proof is a measurement first, then a check that
 * can fail, with a control that must. With PAD_REPORT set to a path, the numbers are also written
 * there as JSON.
 */
const course = courseDefinition('winters');
const track = courseTrack('winters');
const pads = pieces(course, 'pad');
const report: Record<string, unknown> = {};

/** The same road with no pads: for "a pad you do not use changes nothing". */
const bareTrack: Track = buildTrack(profile.points as readonly CoursePoint[], {
  ...trackConfig('winters'),
  course: freezeCourse({ ...course, pieces: course.pieces.filter((p) => p.kind !== 'pad') }),
});

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const SLOW = 300_000;

/** Run `fn` with the pad's boost scale set, and put it back. */
function withBoostScale<T>(scale: number, fn: () => T): T {
  const pad = GAME.pad as { boostScale: number };
  const saved = pad.boostScale;
  pad.boostScale = scale;
  try {
    return fn();
  } finally {
    pad.boostScale = saved;
  }
}

const clamp = (x: number): number => Math.max(-1, Math.min(1, x));

/** The player holds the right lane and never touches the stick; presses the button where told. */
function control(race: Race, on: Track, press: boolean): Control {
  const me = race.riders[0]!;
  const { curvature } = sampleAt(on, me.s);
  return { steer: clamp((1.8 - me.d) * 1.6 + holdLaneSteer(me.v, curvature)), action: press };
}

interface Ride {
  /** Each step: race clock and the player's distance. */
  readonly t: number[];
  readonly s: number[];
  /** Every rider's state at every step, flattened: the whole trace. */
  readonly trace: number[];
  readonly ignitions: number;
}

/**
 * One scripted race: a varied field from the seed, the player lighting one boost at the first
 * step at or past `lightAt` (never, when it is null), ridden until the player reaches `until`.
 * `quiet` takes the field's scripted attacks away, so nobody else lights anything; `lead` starts the
 * player that many metres up the road; `alone` rides the player with no field at all.
 */
function ride(
  on: Track,
  seed: number,
  lightAt: number | null,
  until: number,
  {
    quiet = false,
    lead = 0,
    wind = CALM,
    alone = false,
  }: { quiet?: boolean; lead?: number; wind?: Wind; alone?: boolean } = {},
): Ride {
  const field = variedRoster(seed, course);
  const roster: RiderProfile[] = (alone ? field.slice(0, 1) : field).map((p) =>
    quiet ? { ...p, attacksAt: [] } : p,
  );
  let race = createRace(on, roster, wind);
  // A rider put out in front rides an open road: the boost, not the wheel ahead, sets the speed.
  if (lead > 0)
    race = {
      ...race,
      riders: race.riders.map((r, i) => (i === 0 ? { ...r, s: r.s + lead } : r)),
    };
  const out: Ride = { t: [0], s: [race.riders[0]!.s], trace: [], ignitions: 0 };
  let lit = false;
  let ignitions = 0;
  while (race.phase === 'racing' && race.riders[0]!.s < until) {
    const me = race.riders[0]!;
    const press = !lit && lightAt !== null && me.s >= lightAt;
    race = stepRace(race, control(race, on, press), on);
    if (press) lit = true;
    ignitions += race.events.filter((e) => e.type === 'attack' && e.rider === 0).length;
    out.t.push(race.time);
    out.s.push(race.riders[0]!.s);
    for (const r of race.riders)
      out.trace.push(
        r.s,
        r.d,
        r.v,
        r.effort.legs,
        r.effort.matches,
        r.effort.attackTimeLeft,
        r.effort.stack,
      );
  }
  return { ...out, ignitions };
}

/** The time the series reaches distance `x`, by linear interpolation between steps. */
function timeAt(r: Ride, x: number): number {
  const i = r.s.findIndex((s) => s >= x);
  if (i <= 0) throw new Error(`never reached ${x}`);
  const f = (x - r.s[i - 1]!) / (r.s[i]! - r.s[i - 1]!);
  return r.t[i - 1]! + f * (r.t[i]! - r.t[i - 1]!);
}

/** The distance covered at time `t`, by linear interpolation between steps. */
function distanceAt(r: Ride, t: number): number {
  const i = r.t.findIndex((x) => x >= t);
  if (i <= 0) throw new Error(`never reached ${t} s`);
  const f = (t - r.t[i - 1]!) / (r.t[i]! - r.t[i - 1]!);
  return r.s[i - 1]! + f * (r.s[i]! - r.s[i - 1]!);
}

describe('a pad is a choice, not a gift: the same attack lit at the same place', () => {
  const pad = pads[0]!;
  /** Lit in the middle of the pad; measured at a fixed point far enough down the road for the boost to have run out. */
  const LIGHT = (pad.from + pad.to) / 2;
  const POINT = pad.to + 400;

  interface Margin {
    seed: number;
    wind: string;
    lightAt: number;
    seconds: number;
    metres: number;
    /** The two rides agree on every number of every rider at every step. */
    identical: boolean;
  }
  /** The calm and the course's three winds, in turn; and the start, middle and end of the pad. */
  const WINDS: readonly Wind[] = [CALM, ...course.winds.map((o) => o.wind)];
  const PLACES = [pad.from + 10, LIGHT, pad.to - 10];
  /** What a boost lit at the same place gains with `scale` over the same one with scale 1. */
  const margins = (scale: number, alone: boolean): Margin[] =>
    SEEDS.map((seed) => {
      const wind = WINDS[seed % WINDS.length]!;
      const lightAt = PLACES[seed % PLACES.length]!;
      const open = { lead: 40, wind, alone };
      const plain = withBoostScale(1, () => ride(track, seed, lightAt, POINT + 50, open));
      const padded = withBoostScale(scale, () => ride(track, seed, lightAt, POINT + 50, open));
      const seconds = timeAt(plain, POINT) - timeAt(padded, POINT);
      return {
        seed,
        wind: `${wind.from}/${wind.speed}`,
        lightAt,
        seconds,
        metres: distanceAt(padded, timeAt(plain, POINT)) - POINT,
        identical:
          plain.trace.length === padded.trace.length &&
          plain.trace.every((v, i) => v === padded.trace[i]),
      };
    });
  /** What the proof asks of an open road: a real margin on every seed (a fifth of a second, five metres; measured: 0.26 to 0.37 s, 6.9 to 7.7 m). */
  const holds = (m: readonly Margin[]): boolean =>
    m.every((x) => x.seconds >= 0.2 && x.metres >= 5);
  const mean = (m: readonly Margin[], key: 'seconds' | 'metres'): number =>
    m.reduce((a, x) => a + x[key], 0) / m.length;

  it(
    'on an open road, a scale of 1.5 gains a measured margin over a scale of 1, on every seed',
    () => {
      const m = margins(GAME.pad.boostScale, true);
      report['margin.openRoad'] = {
        scale: GAME.pad.boostScale,
        measuredAt: POINT,
        perSeed: m,
        meanSeconds: mean(m, 'seconds'),
        meanMetres: mean(m, 'metres'),
      };
      expect(holds(m), JSON.stringify(m)).toBe(true);
    },
    SLOW,
  );

  it(
    'in the field the margin is reported, not gated: mean, least, greatest, and how many seeds lose time',
    () => {
      const m = margins(GAME.pad.boostScale, false);
      const seconds = m.map((x) => x.seconds);
      // A longer boost need not arrive sooner amid collisions, drafting and contested cups, so no
      // sign is required of any seed; what the field does is a number for the report.
      report['margin.inField'] = {
        scale: GAME.pad.boostScale,
        measuredAt: POINT,
        perSeed: m,
        meanSeconds: mean(m, 'seconds'),
        meanMetres: mean(m, 'metres'),
        leastSeconds: Math.min(...seconds),
        greatestSeconds: Math.max(...seconds),
        negative: seconds.filter((x) => x < 0).length,
        of: m.length,
      };
      expect(m.length).toBe(SEEDS.length);
      expect(seconds.every(Number.isFinite)).toBe(true);
    },
    SLOW,
  );

  it(
    'the control fails: with the scale at 1 on both sides the margin is exactly zero',
    () => {
      for (const alone of [true, false]) {
        const m = margins(1, alone);
        report[`marginControl.${alone ? 'openRoad' : 'inField'}`] = m;
        for (const x of m) {
          expect(x.identical, `seed ${x.seed}`).toBe(true);
          expect(x.seconds).toBe(0);
          expect(x.metres).toBeCloseTo(0, 9);
        }
        expect(holds(m)).toBe(false);
      }
    },
    SLOW,
  );

  it(
    'a boost lit off the pad is the plain boost: a scale of 1.5 changes nothing for it',
    () => {
      const offPad = pad.from - 40;
      for (const seed of SEEDS.slice(0, 3)) {
        const a = withBoostScale(1, () => ride(track, seed, offPad, POINT));
        const b = withBoostScale(GAME.pad.boostScale, () => ride(track, seed, offPad, POINT));
        expect(b.trace).toEqual(a.trace);
      }
    },
    SLOW,
  );
});

describe('riding over a pad without lighting a boost changes nothing (exact)', () => {
  /** Past all three pads, before the climb's first cup. */
  const UNTIL = pads[2]!.to + 100;

  it(
    'the whole race, every rider, every step: the same as on a road with the pad removed',
    () => {
      for (const seed of SEEDS) {
        const withPads = ride(track, seed, null, UNTIL, { quiet: true });
        const without = ride(bareTrack, seed, null, UNTIL, { quiet: true });
        expect(withPads.trace.length).toBeGreaterThan(30_000);
        expect(withPads.trace, `seed ${seed}`).toEqual(without.trace);
      }
    },
    SLOW,
  );

  it(
    'and so does a boost lit between the pads, never on one',
    () => {
      const between = (pads[0]!.to + pads[1]!.from) / 2;
      expect(padAt(course, between)).toBeNull();
      for (const seed of SEEDS.slice(0, 4)) {
        const withPads = ride(track, seed, between, UNTIL, { quiet: true });
        const without = ride(bareTrack, seed, between, UNTIL, { quiet: true });
        expect(withPads.ignitions).toBe(1);
        expect(withPads.trace, `seed ${seed}`).toEqual(without.trace);
      }
    },
    SLOW,
  );

  it(
    'the control fails: lit on the pad, the same race is not the one with the pad removed',
    () => {
      const on = (pads[0]!.from + pads[0]!.to) / 2;
      const withPads = ride(track, 1, on, UNTIL, { quiet: true });
      const without = ride(bareTrack, 1, on, UNTIL, { quiet: true });
      expect(JSON.stringify(withPads.trace) === JSON.stringify(without.trace)).toBe(false);
    },
    SLOW,
  );
});

describe("a computer rider's scripted attack in reach of a pad ignites on it", () => {
  const rookiePad = pads[2]!;
  interface Ignition {
    readonly rider: string;
    /** Where the rider was at ignition, and how long its boost has to burn. */
    readonly s: number;
    readonly timeLeft: number;
  }
  /** Rides a field (the player holding a lane, lighting nothing) past the foot of Cantelow; who lit a boost, and where. */
  function ignitions(roster: readonly RiderProfile[]): Ignition[] {
    let race = createRace(track, roster, CALM);
    const found: Ignition[] = [];
    while (race.phase === 'racing' && race.riders[0]!.s < rookiePad.to + 150) {
      const before = race;
      race = stepRace(race, control(race, track, false), track);
      for (const e of race.events)
        if (e.type === 'attack' && e.rider > 0)
          found.push({
            rider: roster[e.rider]!.id,
            s: before.riders[e.rider]!.s,
            timeLeft: race.riders[e.rider]!.effort.attackTimeLeft,
          });
    }
    return found;
  }
  const onPad = (x: Ignition): boolean => x.s >= rookiePad.from && x.s <= rookiePad.to;
  /** The Rookie's scripted attack: its first ignition within reach of the pad (a cup can light one earlier). */
  const firstOf = (roster: readonly RiderProfile[]): Ignition | undefined =>
    ignitions(roster).find((x) => x.rider === 'rookie' && x.s >= rookiePad.from - 150);

  it(
    "lands the Rookie's early attack on the foot of Cantelow, on every seed, and it burns the long timer",
    () => {
      const rows: unknown[] = [];
      for (const seed of SEEDS) {
        const first = firstOf(variedRoster(seed, course));
        expect(first, `seed ${seed}: the Rookie never lit a boost`).toBeDefined();
        rows.push({ seed, ...first });
        expect(onPad(first!), `seed ${seed}: lit at ${first!.s}`).toBe(true);
        // A pad boost: 6 s less a step, where the base boost is 4 s.
        expect(first!.timeLeft).toBeGreaterThan(5);
      }
      report['rookieIgnitions'] = rows;
    },
    SLOW,
  );

  it(
    'the control fails: with the script left where it stood before the pads, the same jitter misses the pad',
    () => {
      const rows: unknown[] = [];
      let off = 0;
      for (const seed of SEEDS) {
        const roster = variedRoster(seed, course).map((p) => {
          if (p.id !== 'rookie') return p;
          // The raw script point (50 m past where it is placed) with the same kind of jitter, no placing.
          const raw = p.attacksAt[0]! + 50 + createRng(deriveSeed(seed, 'control')).range(-40, 40);
          return { ...p, attacksAt: [raw, ...p.attacksAt.slice(1)] };
        });
        const first = firstOf(roster);
        if (!first || !onPad(first)) off++;
        rows.push({ seed, ...first });
      }
      report['rookieControl'] = { off, of: SEEDS.length, rows };
      expect(off, 'unplaced, some seeds miss the pad').toBeGreaterThan(0);
    },
    SLOW,
  );
});

describe.skipIf(!process.env.PAD_REPORT)('the report', () => {
  it('writes the numbers', () => {
    writeFileSync(process.env.PAD_REPORT as string, JSON.stringify(report, null, 2));
  });
});
