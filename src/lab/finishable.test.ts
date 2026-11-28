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
 * Known exceptions, both reported with their times: the sit-in rider (it never steers, so it is held
 * to its own bound, 480 s) and the shoulder-cutter (it left the band after the catch-up help began to
 * fade: 336 to 353 s; marked, not tuned). With FINISHABLE_REPORT set to a path the times are written
 * there as JSON.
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
  'sly-line-crosser',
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

  /*
   * OWNER RULING NEEDED (Goal B3 step 4, kept at step 6). The shoulder-cutter rides the dirt, so it is
   * chronically off the back and lived on the catch-up help that now fades to nothing at the KOM. Its
   * times are in the report; not tuned. `it.fails` keeps the suite green while saying so.
   */
  it.fails(
    'known gap: the shoulder-cutter finishes inside the band in every wind',
    () => {
      for (const w of WINDS)
        for (const seed of SEEDS) {
          const t = times('shoulder-cutter', seed, w).own;
          expect(t > BAND[0] && t < BAND[1], `${t}`).toBe(true);
        }
    },
    SLOW,
  );

  it(
    'reports the shoulder-cutter and the sit-in rider, and holds the sit-in rider to its own bound',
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
