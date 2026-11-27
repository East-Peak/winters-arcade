import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { courseDefinition } from '../track/courses';
import { courseTrack, playRace, type RaceRecord } from './play';
import { PERSONAS } from './personas';
import { pureWind, shelterRecorder, soloCost } from './windStudy';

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

describe('the solo cost (matched experiment: same power, same start, catch-up help off)', () => {
  const strengths = [...new Set(WINDS.map((w) => w.speed))];
  it.each(strengths)(
    'into a %s m/s headwind alone loses at least 1.5 s a km; with the tailwind under a third of that',
    (speed) => {
      const head = soloCost(
        track,
        pureWind(track, FLAT.from, 'head', speed),
        FLAT.from,
        FLAT.length,
      );
      const tail = soloCost(
        track,
        pureWind(track, FLAT.from, 'tail', speed),
        FLAT.from,
        FLAT.length,
      );
      report[`solo.${speed}`] = { head, tail };
      expect(head.perKm).toBeGreaterThanOrEqual(1.5);
      expect(tail.perKm).toBeLessThan(head.perKm / 3);
    },
  );
  it('is nothing in calm air', () => {
    const calm = soloCost(track, { from: 0, speed: 0 }, FLAT.from, FLAT.length);
    expect(Math.abs(calm.perKm)).toBeLessThan(0.15);
  });
});

describe('the echelon (crosswind, both directions, six riders)', () => {
  const SEEDS = [11, 12, 13, 14];
  const WINDOW = [300, 1050] as const;
  const study = (direction: 'crossRight' | 'crossLeft', calm: boolean) => {
    const downwind = direction === 'crossRight' ? 1 : -1;
    const wind = calm ? undefined : pureWind(track, FLAT.from, direction, STRONGEST);
    const sheltered = new Array<number>(6).fill(0);
    const counted = new Array<number>(6).fill(0);
    let offset = 0;
    let offsetSteps = 0;
    let back = 0;
    let backCounted = 0;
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
      offset += log.offset;
      offsetSteps += log.offsetSteps;
      back += log.backAcrossLine;
      backCounted += log.backCounted;
    }
    return {
      fraction: sheltered.map((n, i) => n / Math.max(1, counted[i] ?? 1)),
      meanOffset: offsetSteps > 0 ? offset / offsetSteps : 0,
      backAcrossLine: backCounted > 0 ? back / backCounted : 0,
    };
  };

  it.each(['crossRight', 'crossLeft'] as const)(
    'forms: %s costs someone at least 30% of their sheltered time, and the sheltered sit downwind',
    (direction) => {
      const calm = study(direction, true);
      const windy = study(direction, false);
      const cut = calm.fraction.map((c, i) => (c > 0 ? 1 - (windy.fraction[i] ?? 0) / c : 0));
      report[`echelon.${direction}`] = { calm, windy, cut };
      expect(Math.max(...cut)).toBeGreaterThanOrEqual(0.3);
      expect(windy.meanOffset).toBeGreaterThanOrEqual(0.3);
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
        expect(inBand || (persona === 'sit-in' && own), `${persona}: ${rec.totalTime}`).toBe(true);
      }
      laps[`wind${i}`] = [seconds];
      report['laps'] = laps;
      expect(Object.keys(seconds).length).toBeGreaterThan(8);
    },
    SLOW,
  );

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
