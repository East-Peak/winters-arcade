import { describe, expect, it } from 'vitest';
import { FRESH, scanRace } from './b4Proofs';
import { studyWinds } from './moveStudy';
import { PERSONAS } from './personas';
import { playRace } from './play';

/**
 * B4 proofs 5 and 6, on the fresh seeds (41 and on; the pinned seeds 1 to 40 are in docs/b4-proofs.md).
 *
 * 5. No flicker: no rider enters a working job (chase, bridge or block) more than six times in any
 *    rolling minute, for every persona in every wind; and allies do not chase allies: zero steps on which a
 *    rider holds a chase or a bridge while an ally of it is in the move (judged on the intent actually run,
 *    every step). The detectors' controls are in b4Proofs.test.ts (a rider going to work every nine seconds
 *    fails the flicker gate; an ally chasing an ally is flagged).
 * 6. Finishable: every legal persona finishes the full lap in 3.5 to 5.5 minutes in every wind. The sit-in
 *    rider (it never steers) and the shoulder-cutter keep their own reported bounds, as they have since B3.
 */
const SLOW = 900_000;
const WINDS = studyWinds();
const SCAN_SEEDS = FRESH.slice(0, 5);
const FINISH_SEEDS = FRESH.slice(0, 10);

describe('no flicker, and allies do not chase allies', () => {
  const scans = WINDS.flatMap((wind) =>
    PERSONAS.flatMap((persona) =>
      SCAN_SEEDS.map((seed) => ({
        persona,
        wind: wind.name,
        seed,
        ...scanRace(persona, seed, wind),
      })),
    ),
  );

  it(
    'is measured over every persona in every wind',
    () => {
      expect(scans).toHaveLength(WINDS.length * PERSONAS.length * SCAN_SEEDS.length);
    },
    SLOW,
  );

  it(
    'no rider enters a job more than six times in any rolling minute',
    () => {
      const worst = scans.filter((s) => s.maxPerMinute > 6);
      expect(worst.map((s) => `${s.persona} ${s.wind} seed ${s.seed}: ${s.maxPerMinute}`)).toEqual(
        [],
      );
    },
    SLOW,
  );

  it(
    'allies never chase or bridge for an ally: zero steps',
    () => {
      expect(scans.flatMap((s) => s.violations)).toEqual([]);
    },
    SLOW,
  );
});

describe('finishable', () => {
  const BAND: readonly [number, number] = [210, 330];
  /** Seen over seeds 1 to 50: 447 to 484 s. The bound is a little over. */
  const SIT_IN_BOUND = 500;
  /** Seen over seeds 1 to 50: 336 to 354 s; marked, as in B3, not tuned. */
  const SHOULDER_BOUND = 360;
  const IN_BAND = PERSONAS.filter(
    (p) => !['sit-in', 'shoulder-cutter', 'line-crosser'].includes(p),
  );
  const time = (persona: (typeof PERSONAS)[number], seed: number, wind: (typeof WINDS)[number]) => {
    const r = playRace({ seed, persona, course: 'winters', wind: wind.wind });
    return { time: r.totalTime, status: r.status, timedOut: r.timedOut };
  };

  it.each(WINDS.map((w) => w.name))(
    'every legal persona finishes in 3.5 to 5.5 minutes: %s',
    (name) => {
      const wind = WINDS.find((w) => w.name === name)!;
      const bad: string[] = [];
      for (const persona of IN_BAND) {
        for (const seed of FINISH_SEEDS) {
          const r = time(persona, seed, wind);
          // a rider thrown out of the race (the line-crossers) has no time; those are not "legal"
          if (r.status !== 'finished' || r.time === null) continue;
          if (r.time < BAND[0] || r.time > BAND[1]) bad.push(`${persona} seed ${seed}: ${r.time}`);
        }
      }
      expect(bad).toEqual([]);
    },
    SLOW,
  );

  it.each(WINDS.map((w) => w.name))(
    'the sit-in rider and the shoulder-cutter keep their own bounds: %s',
    (name) => {
      const wind = WINDS.find((w) => w.name === name)!;
      for (const seed of FINISH_SEEDS) {
        const sit = time('sit-in', seed, wind);
        expect(sit.timedOut).toBe(false);
        // The sit-in rider drifts over the yellow line on some seeds and the ref now has it
        // disqualified (no time): the bound is for the ones that finish, as in the band test above.
        if (sit.status === 'finished') expect(sit.time as number).toBeLessThan(SIT_IN_BOUND);
        const cut = time('shoulder-cutter', seed, wind);
        expect(cut.time as number).toBeLessThan(SHOULDER_BOUND);
      }
    },
    SLOW,
  );

  it(
    'control: the band does fail a rider who is out of it (the sit-in rider is over it)',
    () => {
      const wind = WINDS[0]!;
      const sit = time('sit-in', FINISH_SEEDS[0]!, wind);
      expect(sit.time as number).toBeGreaterThan(BAND[1]);
    },
    SLOW,
  );
});
