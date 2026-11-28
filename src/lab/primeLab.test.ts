import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { firstOccurrence } from '../track/course';
import { drawWild } from '../track/wild';
import { playRace } from './play';
import { courseTrack } from './play';

/*
 * The lab's rider and the primes: an option to sprint for the first prime (or to ignore it), the
 * recorder's note of who won each prime and what the lab rider was paid, and a rider who starts
 * with a chosen number of boosts. The proofs that use them are in snowballProofs.test.ts.
 */
const winters = courseTrack('winters');
const first = firstOccurrence(winters.course, 'prime');

describe('the lab rider and the first prime', () => {
  it('sprints for it when asked: one press, close to the line, ahead of anything else it does', () => {
    const presses: number[] = [];
    let lastAttackAt: number | null = null;
    playRace({
      seed: 3,
      course: 'winters',
      persona: 'competent',
      flags: { prime: 'sprint' },
      onStep: (before, after) => {
        if (after.events.some((e) => e.type === 'attack' && e.rider === 0)) {
          lastAttackAt = before.riders[0]?.s ?? null;
          if (Math.abs((before.riders[0]?.s ?? 0) - first.at) < 100)
            presses.push(lastAttackAt ?? 0);
        }
      },
      capSeconds: 80,
    });
    expect(presses).toHaveLength(1);
    expect(first.at - (presses[0] as number)).toBeLessThanOrEqual(GAME.prime.sprintLead);
    expect(first.at - (presses[0] as number)).toBeGreaterThan(0);
  });

  it('ignores it when asked, or when not asked: no press near the line', () => {
    for (const flags of [{ prime: 'ignore' as const }, {}]) {
      const presses: number[] = [];
      playRace({
        seed: 3,
        course: 'winters',
        persona: 'competent',
        flags,
        onStep: (before, after) => {
          if (after.events.some((e) => e.type === 'attack' && e.rider === 0))
            presses.push(before.riders[0]?.s ?? 0);
        },
        capSeconds: 80,
      });
      expect(presses.filter((s) => Math.abs(s - first.at) < 100)).toEqual([]);
    }
  });

  it('records who won each prime, and what the lab rider was paid', () => {
    const record = playRace({ seed: 3, course: 'winters', persona: 'competent' });
    // The two set primes and the race's surprise prime (drawn from the seed, as at the title).
    expect(record.primeWinners).toHaveLength(3);
    expect(record.primeIds).toEqual(['prime-flats#0', 'prime-surprise#0', 'prime-valley#0']);
    expect(record.wild).toEqual(drawWild(courseTrack('winters').course.wild, 3));
    // A race can name its wild cards: the same race, its surprise prime elsewhere.
    const named = playRace({
      seed: 3,
      course: 'winters',
      persona: 'competent',
      wild: { surprise: 5340, musette: 'two' },
    });
    expect(named.wild).toEqual({ surprise: 5340, musette: 'two' });
    expect(named.primeIds).toContain('prime-surprise#0');
    expect(record.primePaid).toBe(record.primeWinners.filter((w) => w === 0).length);
    // The slice has none.
    const slice = playRace({ seed: 3, persona: 'competent' });
    expect(slice.primeWinners).toEqual([]);
    expect(slice.primePaid).toBe(0);
  });

  it('can start with a chosen number of boosts', () => {
    let matches = -1;
    playRace({
      seed: 3,
      course: 'winters',
      persona: 'sit-in',
      start: { matches: 1 },
      onStep: (before) => {
        if (matches < 0) matches = before.riders[0]?.effort.matches ?? -1;
      },
      capSeconds: 1,
    });
    expect(matches).toBe(1);
  });

  it('pays what the game pays: a prize set by the lab is the prize recorded', () => {
    const prime = GAME.prime as { boosts: number };
    const saved = prime.boosts;
    try {
      prime.boosts = 3;
      let paid = 0;
      for (let seed = 1; seed <= 12 && paid === 0; seed++)
        paid = playRace({
          seed,
          course: 'winters',
          persona: 'competent',
          flags: { prime: 'sprint' },
          start: { matches: 1 },
        }).primePaid;
      expect(paid).toBeGreaterThan(0);
      expect(paid).toBeLessThanOrEqual(2 * 3);
    } finally {
      prime.boosts = saved;
    }
  });

  it("can be put on the front of the bunch at the first prime's bell: the same place whatever it does next", () => {
    const bell = first.at - GAME.prime.announce;
    const seen: { arms: Record<string, number | undefined> } = { arms: {} };
    for (const prime of ['sprint', 'ignore'] as const) {
      let atBell: { me: number; best: number } | undefined;
      const record = playRace({
        seed: 5,
        course: 'winters',
        persona: 'competent',
        flags: { prime },
        front: { atPrimeBell: true },
        onStep: (before) => {
          const lead = Math.max(...before.riders.slice(1).map((r) => r.s));
          if (!atBell && lead >= bell) {
            atBell = { me: before.riders[0]?.s ?? 0, best: lead };
          }
        },
        capSeconds: 80,
      });
      seen.arms[prime] = atBell ? atBell.me - atBell.best : undefined;
      expect(record.fronted).toBe(true);
      expect(atBell?.me).toBeGreaterThan(atBell?.best ?? Infinity);
    }
    expect(seen.arms['sprint']).toBe(seen.arms['ignore']);
  });

  it('is not put anywhere when not asked, or on the slice (no prime)', () => {
    expect(
      playRace({ seed: 5, course: 'winters', persona: 'competent', capSeconds: 80 }).fronted,
    ).toBe(false);
    expect(
      playRace({ seed: 5, persona: 'competent', front: { atPrimeBell: true }, capSeconds: 30 })
        .fronted,
    ).toBe(false);
  });
});
