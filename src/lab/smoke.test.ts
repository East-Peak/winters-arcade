import { DEFAULT_FIELD } from '../game/field';
import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import type { Race } from '../game/types';
import { raceDistance } from '../track/course';
import { courseDefinition } from '../track/courses';
import { courseTrack, playRace, type PlayOptions, type RaceRecord } from './play';
import type { PersonaId } from './personas';

/**
 * A smoke test of the full lap, not a balance check: no win-rate target is held here (the lap
 * has not been balanced). It rides the course with real riders on real rules and asks only
 * that nothing is broken: every legal rider crosses the line on their own wheels, in about the
 * time a lap should take, and no step of the ride has a number out of its mind.
 */

/**
 * Riders who play by the rules: all of them finish the lap. The sit-in rider is tested apart, below,
 * and so are the two who cross the yellow line (the sly one finished when the ref sat at a fixed
 * place; with the patrol swinging in and out it is busted twice or more, and disqualified in some, see below).
 */
const LEGAL: readonly PersonaId[] = [
  'first-timer',
  'casual',
  'competent',
  'expert',
  'masher',
  'shoulder-cutter',
  'cup-hunter',
  'legal-rider',
];
const SEEDS = [1, 2, 3] as const;
/** The lap takes between three and a half and five and a half minutes (legal finishers). */
const BAND: readonly [number, number] = [210, 330];
/** The passive sit-in rider is not held to the band; it must still finish inside this (seconds). */
const SIT_IN_BOUND = 480;
/** Nobody moves further in one step than this (the top speed, a step, and half as much again). */
const MAX_STEP_M = GAME.dynamics.maxSpeed * GAME.dt * 1.5;
/**
 * Sideways, a rider steers at most 5.4 m/s; the one move that is more than steering is the
 * bounce off the hay bales (0.7 m back toward the road), so this allows that and a little over.
 */
const MAX_SIDE_M = GAME.bales.bounce + 0.3;
/** A rider who makes less than this much ground in this many seconds is stuck. */
const STUCK_WINDOW_S = 10;
const STUCK_METRES = 5;

/** The path of the first number in `value` (an object, an array) that is NaN or infinite, if any. */
function notFinite(value: unknown, path = ''): string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? null : path;
  if (typeof value !== 'object' || value === null) return null;
  for (const [key, inner] of Object.entries(value)) {
    const bad = notFinite(inner, path ? `${path}.${key}` : key);
    if (bad) return bad;
  }
  return null;
}

/** The things a ride must never do, looked for at every step. */
function watcher(riderCount: number) {
  const problems: string[] = [];
  /** Where each rider was `STUCK_WINDOW_S` ago, from a ring of the last positions. */
  const trail: number[][] = [];
  const window = Math.round(STUCK_WINDOW_S / GAME.dt);
  return {
    problems,
    onStep(before: Race, after: Race): void {
      const note = (what: string): void => {
        if (problems.length < 5) problems.push(`t=${after.time.toFixed(2)} ${what}`);
      };
      for (let i = 0; i < riderCount; i++) {
        const a = before.riders[i]!;
        const b = after.riders[i]!;
        const who = b.profile.id;
        const bad = notFinite(b);
        if (bad) note(`${who}: NaN or Infinity in ${bad}`);
        if (b.s < a.s - 1e-9) note(`${who}: went backwards ${(a.s - b.s).toFixed(3)} m`);
        if (b.s - a.s > MAX_STEP_M) note(`${who}: leapt ${(b.s - a.s).toFixed(2)} m in a step`);
        if (Math.abs(b.d - a.d) > MAX_SIDE_M)
          note(`${who}: jumped sideways ${(b.d - a.d).toFixed(2)} m`);
      }
      trail.push(after.riders.map((r) => r.s));
      if (trail.length > window) {
        const old = trail.shift()!;
        for (let i = 0; i < riderCount; i++) {
          // A rider who has crossed the line is done: only the ones still racing can be stuck.
          if (after.riders[i]!.finishTime === null && after.riders[i]!.s - old[i]! < STUCK_METRES) {
            note(`${after.riders[i]!.profile.id}: stuck for ${STUCK_WINDOW_S} s`);
          }
        }
      }
    },
  };
}

function ride(persona: PersonaId, seed: number, over: Partial<PlayOptions> = {}) {
  const track = courseTrack('winters');
  const watch = watcher(DEFAULT_FIELD);
  const record = playRace({
    seed,
    persona,
    course: 'winters',
    onStep: watch.onStep,
    ...over,
  });
  return { record, problems: watch.problems, track };
}

const finishTimes = (r: RaceRecord): number[] =>
  r.places.flatMap((p) => (p.totalTime === null ? [] : [p.totalTime]));

describe('the full lap, ridden by every kind of rider', () => {
  it('is the winters course, the shipped field, a lap of about 6,000 m', () => {
    const { track } = ride('competent', 1);
    expect(track.course.id).toBe('winters');
    expect(raceDistance(courseDefinition('winters'))).toBe(5540);
  });

  describe.each(LEGAL)('%s', (persona) => {
    it.each(SEEDS)('finishes the lap on its own wheels in about four minutes: seed %i', (seed) => {
      const { record, problems } = ride(persona, seed);
      // A real line crossing for everyone: no cap, no projected finish.
      expect(record.timedOut, 'the race was called off at the cap').toBe(false);
      expect(record.projected, 'finishes that were projected, not ridden').toEqual([]);
      expect(record.status).toBe('finished');
      expect(record.places.every((p) => p.status === 'finished')).toBe(true);
      // Nothing wrong at any step: finite numbers, nobody backwards, nobody leaping, nobody stuck.
      expect(problems).toEqual([]);
      // The lap takes between 3.5 and 5.5 minutes, for the player and for the whole field.
      // (The shoulder-cutter is held to it too: it rides 309 to 328 s now, it was out of the band, 336 to 353 s.)
      for (const t of finishTimes(record)) {
        expect(t).toBeGreaterThan(BAND[0]);
        expect(t).toBeLessThan(BAND[1]);
      }
    });
  });

  // The sit-in rider is deliberately passive (it never steers), so the 210-330 s band is not asked of
  // it: it gets its own bound and really has to finish. It takes about 441 s because the corners
  // push it onto the line and the ref holds it twice; that slowness is a finding for B2's balance
  // work (wind and the solo cost), not something B1 papers over.
  it.each(SEEDS)('sit-in (passive, its own bound: finishes in under 480 s): seed %i', (seed) => {
    const { record, problems } = ride('sit-in', seed);
    expect(record.timedOut).toBe(false);
    expect(record.projected).toEqual([]);
    expect(record.status).toBe('finished');
    expect(record.totalTime).toBeLessThan(SIT_IN_BOUND);
    expect(problems).toEqual([]);
    // The field the player left behind has done the lap in the band.
    const others = record.places.filter((p) => p.id !== 'you');
    for (const p of others) {
      expect(p.totalTime).toBeGreaterThan(BAND[0]);
      expect(p.totalTime).toBeLessThan(BAND[1]);
    }
  });

  // The line-crosser stays over the line: disqualified, with the rest of the field riding home.
  it.each(SEEDS)(
    'disqualifies the rider who stays over the yellow line, and rides the rest home: seed %i',
    (seed) => {
      const { record, problems } = ride('line-crosser', seed);
      expect(record.status).toBe('dq');
      expect(record.timedOut).toBe(false);
      // A disqualified player is not a projection; every other rider crossed the line.
      expect(record.projected).toEqual([]);
      expect(problems).toEqual([]);
      for (const p of record.places.filter((p) => p.id !== 'you')) {
        expect(p.status).toBe('finished');
        expect(p.totalTime).toBeGreaterThan(BAND[0]);
        expect(p.totalTime).toBeLessThan(BAND[1]);
      }
    },
  );

  // The sly line-crosser crosses only while the ref is out of range, with a margin (see personas.ts), but a
  // crossing of over half a second is a close call wherever the ref is: measured on these seeds (calm) it is
  // busted twice in each, disqualified in seed 1 and home in the band in seeds 2 and 3.
  const SLY: Readonly<Record<number, 'dq' | 'finished'>> = {
    1: 'dq',
    2: 'finished',
    3: 'finished',
  };
  it.each(SEEDS)(
    'the sly line-crosser: busted twice at least, and the field rides home: seed %i',
    (seed) => {
      const { record, problems } = ride('sly-line-crosser', seed);
      expect(record.timedOut).toBe(false);
      expect(record.projected).toEqual([]);
      expect(problems).toEqual([]);
      expect(record.busts).toBeGreaterThanOrEqual(2);
      expect(record.status).toBe(SLY[seed]);
      if (record.status === 'finished') {
        expect(record.totalTime!).toBeGreaterThan(BAND[0]);
        expect(record.totalTime!).toBeLessThan(BAND[1]);
      }
      for (const p of record.places.filter((p) => p.id !== 'you')) {
        expect(p.status).toBe('finished');
        expect(p.totalTime).toBeGreaterThan(BAND[0]);
        expect(p.totalTime).toBeLessThan(BAND[1]);
      }
    },
  );
});

describe('the smoke test can fail', () => {
  it('says so when the race is called off before the line, and which finishes were projected', () => {
    const { record } = ride('competent', 1, { capSeconds: 60 });
    expect(record.timedOut).toBe(true);
    expect(record.projected.length).toBe(DEFAULT_FIELD);
  });

  it('looks at every number of a rider, not a few, and at the field after the player is done', () => {
    expect(notFinite({ a: { b: [1, 2, { c: Number.NaN }] } })).toBe('a.b.2.c');
    expect(notFinite({ ok: 1, nested: { fine: 2 }, text: 'x' })).toBeNull();
    let lastTime = 0;
    const record = playRace({
      seed: 1,
      persona: 'line-crosser',
      course: 'winters',
      onStep: (_before, after) => (lastTime = Math.max(lastTime, after.time)),
    });
    expect(record.status).toBe('dq');
    // The player was thrown out early; the field's ride to the line was still watched.
    expect(lastTime).toBeGreaterThan(BAND[0]);
  });

  it('notices a rider who goes backwards, leaps, or is not a number', () => {
    const w = watcher(1);
    const race = (s: number, d = 1.8, v = 20): Race =>
      ({
        time: 1,
        riders: [
          { s, d, v, lean: 0, effort: { legs: 1 }, finishTime: null, profile: { id: 'you' } },
        ],
      }) as unknown as Race;
    w.onStep(race(100), race(99));
    w.onStep(race(100), race(110));
    w.onStep(race(100), race(100.1, 5));
    w.onStep(race(100), race(Number.NaN));
    expect(w.problems.join('\n')).toMatch(/backwards/);
    expect(w.problems.join('\n')).toMatch(/leapt/);
    expect(w.problems.join('\n')).toMatch(/sideways/);
    expect(w.problems.join('\n')).toMatch(/NaN/);
  });
});
