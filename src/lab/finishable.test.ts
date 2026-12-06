import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CALM, type Wind } from '../sim';
import { courseDefinition } from '../track/courses';
import type { PersonaId } from './personas';
import { playRace } from './play';

/**
 * Goal B3, "finishable": every legal persona finishes the full lap in 3.5 to 5.5 minutes (210 to
 * 330 s), in calm and in each of the course's three winds, over several seeds. This is the one place
 * the band is held for the lap (the smoke test and the wind proofs ask only that riders finish).
 * One exception, reported with its times: the sit-in rider (it never steers, so it is held to its own
 * bound, 480 s). The shoulder-cutter is in the band again: it left it when the catch-up help began to
 * fade (336 to 353 s) and the help now starting at 0.45 s back brought it home in 309 to 328 s over the
 * four winds and four seeds. The sly line-crosser is not in the band, it is not legal: it is busted at least
 * twice in every race and disqualified in 10 of the 16 (see its test below). With FINISHABLE_REPORT set to a path the
 * times are written there as JSON.
 */
const course = courseDefinition('winters');
const WINDS: readonly Wind[] = [CALM, ...course.winds.map((o) => o.wind)];
const SEEDS = [1, 2, 3, 4];
const BAND: readonly [number, number] = [210, 330];
const SIT_IN_BOUND = 480;
const SLOW = 600_000;

/** Riders who play by the rules, and are held to the band. */
const IN_BAND: readonly PersonaId[] = [
  'first-timer',
  'casual',
  'competent',
  'expert',
  'masher',
  'cup-hunter',
  'legal-rider',
  'shoulder-cutter',
];

const report: Record<string, { min: number; max: number; times: number[] }> = {};
const windName = (w: Wind): string => `${w.from}/${w.speed}`;

/** Every finish time of the race: the rider and the whole field. */
function times(persona: PersonaId, seed: number, wind: Wind): { own: number; field: number[] } {
  const rec = playRace({ seed, course: 'winters', persona, wind });
  expect(rec.timedOut, `${persona} timed out`).toBe(false);
  expect(rec.status).toBe('finished');
  return {
    own: rec.totalTime!,
    field: rec.places.flatMap((p) => (p.totalTime === null ? [] : [p.totalTime])),
  };
}

function note(persona: PersonaId, wind: Wind, all: number[]): void {
  report[`${persona} ${windName(wind)}`] = {
    min: Math.min(...all),
    max: Math.max(...all),
    times: all,
  };
}

describe('finishable: every legal rider finishes the lap in 3.5 to 5.5 minutes', () => {
  describe.each(IN_BAND)('%s', (persona) => {
    it.each(WINDS.map((w) => ({ w, name: windName(w) })))(
      'wind $name, seeds 1 to 4',
      ({ w }) => {
        const own: number[] = [];
        for (const seed of SEEDS) {
          const t = times(persona, seed, w);
          own.push(t.own);
          // The whole field is held to the band too: nobody on the road is off the lap.
          for (const f of t.field) {
            expect(f, `${persona} seed ${seed}: field time`).toBeGreaterThan(BAND[0]);
            expect(f, `${persona} seed ${seed}: field time`).toBeLessThan(BAND[1]);
          }
        }
        note(persona, w, own);
        for (const t of own) {
          expect(t, `${persona}`).toBeGreaterThan(BAND[0]);
          expect(t, `${persona}`).toBeLessThan(BAND[1]);
        }
      },
      SLOW,
    );
  });

  // The sly line-crosser crosses only while the ref is out of range, and heads back to the legal side before the
  // ref can close (a margin of the ref's range plus what it closes while the rider crosses back: see
  // personas.ts). Even so a crossing of more than half a second is a close call wherever the ref is, and two of
  // them are a bust, so it is not legal: measured on these 16 races it is busted at least twice in every one,
  // disqualified in 10 and home in the band in 6 (calm 2 disqualified of 4, 225/4 4, 225/7 0, 0/4 4).
  const SLY_DISQUALIFIED: Readonly<Record<string, number>> = {
    '0/0': 2,
    '225/4': 4,
    '225/7': 0,
    '0/4': 4,
  };
  it.each(WINDS.map((w) => ({ w, name: windName(w) })))(
    'the sly line-crosser is busted at least twice, and disqualified in the measured races, wind $name, seeds 1 to 4',
    ({ w, name }) => {
      const rides = SEEDS.map((seed) => ({
        seed,
        rec: playRace({ seed, course: 'winters', persona: 'sly-line-crosser', wind: w }),
      }));
      for (const { seed, rec } of rides) {
        expect(rec.timedOut).toBe(false);
        expect(rec.busts, `seed ${seed}`).toBeGreaterThanOrEqual(2);
        if (rec.status === 'finished') {
          expect(rec.totalTime!, `seed ${seed}`).toBeGreaterThan(BAND[0]);
          expect(rec.totalTime!, `seed ${seed}`).toBeLessThan(BAND[1]);
        }
      }
      expect(rides.filter(({ rec }) => rec.status === 'dq').length).toBe(SLY_DISQUALIFIED[name]);
    },
    SLOW,
  );

  it(
    'reports the sit-in rider and the shoulder-cutter, and holds the sit-in rider to its own bound',
    () => {
      for (const w of WINDS) {
        const cutter: number[] = [];
        const sit: number[] = [];
        for (const seed of SEEDS) {
          cutter.push(times('shoulder-cutter', seed, w).own);
          sit.push(times('sit-in', seed, w).own);
        }
        note('shoulder-cutter', w, cutter);
        note('sit-in', w, sit);
        for (const t of sit) expect(t).toBeLessThan(SIT_IN_BOUND);
      }
      if (process.env.FINISHABLE_REPORT)
        writeFileSync(process.env.FINISHABLE_REPORT, JSON.stringify(report, null, 1));
    },
    SLOW,
  );
});
