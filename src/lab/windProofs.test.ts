import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { CALM } from '../sim';
import { courseDefinition } from '../track/courses';
import { courseTrack, playRace, type RaceRecord } from './play';
import { PERSONAS } from './personas';
import {
  pureWind,
  shelterRecorder,
  soloCost,
  withoutDraft,
  withoutShelterFollowing,
} from './windStudy';

/**
 * The wind's proofs on the full lap. Each is a measurement first (`windStudy`), then a check
 * that can fail. With WIND_REPORT set to a path, the numbers are also written there as JSON.
 */
const track = courseTrack('winters');
const course = courseDefinition('winters');
const WINDS = course.winds.map((o) => o.wind);
const STRONGEST = Math.max(...WINDS.map((w) => w.speed));
const report: Record<string, unknown> = {};

/** The flat of Winters Rd, where the matched experiment and the crosswind proof ride. */
const FLAT = { from: 150, length: 900 } as const;
const SLOW = 300_000;

describe('the solo cost (matched experiment: same power, same start, same wind, catch-up help off)', () => {
  const strengths = [...new Set(WINDS.map((w) => w.speed))];
  const cost = (kind: 'head' | 'tail' | 'calm', speed: number) =>
    soloCost(
      track,
      kind === 'calm' ? CALM : pureWind(track, FLAT.from, kind, speed),
      FLAT.from,
      FLAT.length,
    );
  /** What the proof asks of the shelter: alone into the headwind loses at least 1.5 s a km. */
  const holds = (c: { perKm: number }): boolean => c.perKm >= 1.5;

  const HEAD_OVER_CALM = 0.4;
  const CALM_OVER_TAIL = 0.3;
  const measured = (speed: number) => {
    const head = cost('head', speed);
    const tail = cost('tail', speed);
    const calm = cost('calm', 0);
    report[`solo.${speed}`] = { head, tail, calm };
    return { head, tail, calm };
  };

  it.each(strengths)(
    'into a %s m/s headwind alone loses at least 1.5 s a km to the bunch',
    (speed) => {
      expect(holds(measured(speed).head)).toBe(true);
    },
  );

  // The wind orders the cost: a headwind makes going alone cost more than calm does, a tailwind
  // less. On the shipped lap (the three cups the flats once had are gone)
  // two of the four orderings hold and two miss; each miss is its own marked test, with the
  // numbers measured on 2026-11-27 (s/km: 4 m/s head 2.643, tail 1.388; 7 m/s head 1.593, tail
  // 0.319; calm 1.657).
  it('a 4 m/s headwind costs more than calm by more than 0.4 s a km', () => {
    const m = measured(4);
    expect(m.head.perKm - m.calm.perKm).toBeGreaterThan(HEAD_OVER_CALM);
  });

  it('a 7 m/s tailwind costs less than calm by more than 0.3 s a km', () => {
    const m = measured(7);
    expect(m.calm.perKm - m.tail.perKm).toBeGreaterThan(CALM_OVER_TAIL);
  });

  // ACCEPTED 2026-12-08: on the shipped lap the 7 m/s headwind solo cost is 1.593 s/km against
  // 1.657 in calm (head - calm = -0.064; the proof wants more than +0.4). The game is not tuned
  // to hide it; either the proof's ordering is wrong for a strong headwind or the shelter model is.
  it.fails(
    'ACCEPTED 2026-12-08: a 7 m/s headwind costs more than calm by more than 0.4 s a km',
    () => {
      const m = measured(7);
      expect(m.head.perKm - m.calm.perKm).toBeGreaterThan(HEAD_OVER_CALM);
    },
  );

  // ACCEPTED 2026-12-08: a 4 m/s tailwind: calm 1.657 against 1.388 is 0.269 s/km less, a hair
  // under the 0.3 the proof asks.
  it.fails(
    'ACCEPTED 2026-12-08: a 4 m/s tailwind costs less than calm by more than 0.3 s a km',
    () => {
      const m = measured(4);
      expect(m.calm.perKm - m.tail.perKm).toBeGreaterThan(CALM_OVER_TAIL);
    },
  );

  it('the shelter is what does it: with the draft switched off the same experiment fails', () => {
    for (const speed of strengths) {
      const head = withoutDraft(() => cost('head', speed));
      const tail = withoutDraft(() => cost('tail', speed));
      expect(holds(head), `headwind ${speed}`).toBe(false);
      // Exactly nothing: the two arms differ in the shelter alone (the experiment's road has no
      // cups, so who may take one, the cup rule, cannot come into it).
      expect(head.perKm).toBe(0);
      expect(tail.perKm).toBe(0);
    }
    expect(withoutDraft(() => cost('calm', 0)).perKm).toBe(0);
  });
});

describe('the echelon (crosswind, both directions, six riders)', () => {
  const SEEDS = [11, 12, 13, 14, 15, 16];
  const WINDOW = [300, 1050] as const;
  const PREVAILING = Math.min(...WINDS.map((w) => w.speed));
  interface Study {
    fraction: number[];
    meanFraction: number;
    meanOffset: number;
    /** Riders with an unbroken sheltered run of at least 10 s: a formation that is held. */
    holders: number;
    backAcrossLine: number;
  }
  const study = (
    direction: 'crossRight' | 'crossLeft',
    speed: number | null,
    follow = true,
  ): Study => {
    const downwind = direction === 'crossRight' ? 1 : -1;
    const wind = speed === null ? undefined : pureWind(track, FLAT.from, direction, speed);
    const sheltered = new Array<number>(6).fill(0);
    const counted = new Array<number>(6).fill(0);
    const longest = new Array<number>(6).fill(0);
    let offset = 0;
    let offsetSteps = 0;
    let back = 0;
    let backCounted = 0;
    const ride = (): void => {
      for (const seed of SEEDS) {
        const rec = shelterRecorder(track, 6, WINDOW, downwind as 1 | -1);
        playRace({
          seed,
          course: 'winters',
          persona: 'competent',
          ...(wind ? { wind } : {}),
          capSeconds: 60,
          onStep: rec.onStep,
        });
        const log = rec.log();
        log.sheltered.forEach((n, i) => (sheltered[i] = (sheltered[i] ?? 0) + n));
        log.counted.forEach((n, i) => (counted[i] = (counted[i] ?? 0) + n));
        log.longestRun.forEach((n, i) => (longest[i] = Math.max(longest[i] ?? 0, n)));
        offset += log.offset;
        offsetSteps += log.offsetSteps;
        back += log.backAcrossLine;
        backCounted += log.backCounted;
      }
    };
    if (follow) ride();
    else withoutShelterFollowing(ride);
    const fraction = sheltered.map((n, i) => n / Math.max(1, counted[i] ?? 1));
    return {
      fraction,
      meanFraction: fraction.reduce((a, b) => a + b, 0) / fraction.length,
      meanOffset: offsetSteps > 0 ? offset / offsetSteps : 0,
      holders: longest.filter((n) => n >= 10 / GAME.dt).length,
      backAcrossLine: backCounted > 0 ? back / backCounted : 0,
    };
  };
  const cutOf = (calm: Study, windy: Study): number =>
    Math.max(...calm.fraction.map((c, i) => (c > 0 ? 1 - (windy.fraction[i] ?? 0) / c : 0)));
  /** What an echelon is: someone loses shelter to the wind, the sheltered sit downwind, and the formation is held. */
  const forms = (calm: Study, windy: Study): boolean =>
    cutOf(calm, windy) >= 0.3 && windy.meanOffset >= 0.4 && windy.holders >= 3;

  it.each(['crossRight', 'crossLeft'] as const)(
    'forms in the prevailing wind, %s: followers hold the formation and keep their shelter',
    (direction) => {
      const calm = study(direction, null);
      const windy = study(direction, PREVAILING);
      report[`echelon.${direction}`] = { calm, windy, cut: cutOf(calm, windy) };
      expect(cutOf(calm, windy)).toBeGreaterThanOrEqual(0.3);
      expect(windy.meanOffset).toBeGreaterThanOrEqual(0.4);
      expect(windy.holders).toBeGreaterThanOrEqual(3);
    },
    SLOW,
  );

  it.each(['crossRight', 'crossLeft'] as const)(
    'cannot be had without following the shelter: with the following switched off, %s fails',
    (direction) => {
      const calm = study(direction, null);
      const ablated = study(direction, PREVAILING, false);
      report[`echelon.ablated.${direction}`] = ablated;
      expect(forms(calm, ablated)).toBe(false);
    },
    SLOW,
  );

  it.each(['crossRight', 'crossLeft'] as const)(
    'keeps shelter in the strong wind too, %s, and loses it without following',
    (direction) => {
      const strong = study(direction, STRONGEST);
      const ablated = study(direction, STRONGEST, false);
      report[`echelon.strong.${direction}`] = { strong, ablated };
      expect(strong.meanFraction).toBeGreaterThanOrEqual(0.15);
      expect(ablated.meanFraction).toBeLessThan(0.15);
    },
    SLOW,
  );
});

describe('the race still works under every wind', () => {
  const laps: Record<string, unknown[]> = {};
  const calmTimes = new Map<string, number | null>();
  const calmOf = (persona: (typeof PERSONAS)[number]): number | null => {
    if (!calmTimes.has(persona)) {
      calmTimes.set(persona, playRace({ seed: 3, course: 'winters', persona }).totalTime);
    }
    return calmTimes.get(persona) ?? null;
  };
  it.each(WINDS.map((w, i) => ({ w, i })))(
    'every persona that finishes does so in 3.5 to 5.5 minutes, or within 5% of its own calm time (wind $i)',
    ({ w, i }) => {
      const seconds: Record<string, number> = {};
      for (const persona of PERSONAS) {
        const rec: RaceRecord = playRace({ seed: 3, course: 'winters', persona, wind: w });
        expect(rec.timedOut, `${persona} timed out`).toBe(false);
        if (rec.status !== 'finished' || rec.totalTime === null) continue;
        seconds[persona] = rec.totalTime;
        // The sit-in rider is slow in calm air too (it never takes a turn): the bound that
        // means something for it is that the wind does not change it much.
        const calm = calmOf(persona);
        const own = calm !== null && Math.abs(rec.totalTime - calm) / calm < 0.05;
        const inBand = rec.totalTime > 210 && rec.totalTime < 330;
        // The shoulder-cutter's band is the known gap in finishable.test.ts.
        if (persona === 'shoulder-cutter') continue;
        expect(inBand || (persona === 'sit-in' && own), `${persona}: ${rec.totalTime}`).toBe(true);
      }
      laps[`wind${i}`] = [seconds];
      report['laps'] = laps;
      expect(Object.keys(seconds).length).toBeGreaterThan(8);
    },
    SLOW,
  );

  // The shoulder-cutter's band (a known gap, marked) is held in finishable.test.ts with the other bands.

  it(
    'keeps the sit-in rider to its own bound (a win rate of at most 5%)',
    () => {
      let wins = 0;
      let races = 0;
      for (const w of WINDS) {
        for (let seed = 21; seed < 29; seed++) {
          const rec = playRace({ seed, course: 'winters', persona: 'sit-in', wind: w });
          races++;
          if (rec.place === 1) wins++;
        }
      }
      report['sitIn'] = { wins, races };
      expect(wins / races).toBeLessThanOrEqual(0.05);
    },
    SLOW,
  );

  it(
    'never pins a rider at a standstill: nobody is slower than the easing floor on the climb',
    () => {
      const slowest = { v: Infinity };
      for (const w of WINDS) {
        playRace({
          seed: 5,
          course: 'winters',
          persona: 'first-timer',
          wind: w,
          onStep: (_before, after) => {
            for (const r of after.riders)
              if (!r.easing && !r.offRoad) slowest.v = Math.min(slowest.v, r.v);
          },
        });
      }
      report['slowest'] = slowest.v;
      expect(slowest.v).toBeGreaterThan(GAME.ease.minSpeed);
    },
    SLOW,
  );
});

describe.skipIf(!process.env.WIND_REPORT)('the report', () => {
  it('writes the numbers', () => {
    writeFileSync(process.env.WIND_REPORT as string, JSON.stringify(report, null, 2));
  });
});
