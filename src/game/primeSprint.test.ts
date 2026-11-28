import { describe, expect, it } from 'vitest';
import { loadTrack, firstOccurrence, type Track } from '../track';
import { aiControl } from './brain';
import { stepRace } from './race';
import { GAME } from './config';
import { ROSTER } from './roster';
import { scene } from './testScene';
import type { Race, RaceEvent } from './types';

/*
 * Computer riders and primes (spec B3, ruling 6): a rider sprints for a prime only if it holds two
 * or more boosts and is within 30 m of the front at the bell; the timid never do. The sprint is an
 * opportunistic attack, counted apart from the script.
 */

const full = loadTrack('winters');
const track: Track = { ...full, samples: full.samples.map((s) => ({ ...s, curvature: 0 })) };
const LINE = firstOccurrence(track.course, 'prime').at;
const BELL = LINE - GAME.prime.announce;
const still = { steer: 0, action: false };
const rider = { drafts: false, takesBottle: false, attacksAt: [] as number[], timid: false };
const BACK = { s: 5, d: 1.8, v: 20 };

const step = (race: Race): Race => stepRace(race, still, track);

/** Rides until the lead rider has passed `s`, returning the race the step before the first press. */
function ridesTo(race: Race, s: number): Race {
  let r = race;
  while ((r.riders[1]?.s ?? 0) < s) r = step(r);
  return r;
}

const pressesOf = (race: Race, who: number) => aiControl(who, race, track);

describe('who sprints for a prime', () => {
  it('a rider with two boosts, level with the front at the bell, presses before the line', () => {
    const race = scene(
      [
        BACK,
        { s: BELL - 0.1, d: 1.0, v: 20, matches: 2, profile: rider },
        { s: BELL - 10, d: 3.0, v: 20, matches: 2, profile: rider },
      ],
      [],
      track,
    );
    // At the bell: 300 m out, nobody has pressed yet.
    let r = ridesTo(race, BELL + 1);
    expect(pressesOf(r, 2).action).toBe(false);
    // The leader presses at sprintLead before the line, and as an opportunistic move.
    r = ridesTo(r, LINE - GAME.prime.sprintLead);
    expect(pressesOf(r, 1)).toMatchObject({ action: true, opportunistic: true });
  });

  it('presses once for a prime, not again while it is still ahead', () => {
    const race = scene(
      [BACK, { s: BELL - 0.1, d: 1.0, v: 20, matches: 3, profile: rider }],
      [],
      track,
    );
    const events: RaceEvent[] = [];
    let r = race;
    while ((r.riders[1]?.s ?? 0) < LINE + 10) {
      r = step(r);
      events.push(...r.events);
    }
    expect(events.filter((e) => e.type === 'windUp' && e.rider === 1)).toHaveLength(1);
  });

  it('a rider with one boost does not sprint', () => {
    const race = scene(
      [BACK, { s: BELL - 0.1, d: 1.0, v: 20, matches: 1, profile: rider }],
      [],
      track,
    );
    const r = ridesTo(race, LINE - GAME.prime.sprintLead + 1);
    expect(pressesOf(r, 1).action).toBe(false);
  });

  it('a rider more than 30 m behind the front at the bell does not sprint, however close it gets', () => {
    const race = scene(
      [
        BACK,
        { s: BELL - 0.1, d: 1.0, v: 20, matches: 3, profile: rider },
        { s: BELL - 40, d: 3.0, v: 20, matches: 3, profile: rider },
      ],
      [],
      track,
    );
    let r = ridesTo(race, BELL + 1);
    // Close the gap by hand: it was decided at the bell.
    r = {
      ...r,
      riders: r.riders.map((x, i) => (i === 2 ? { ...x, s: (r.riders[1]?.s ?? 0) - 2 } : x)),
    };
    expect(pressesOf(r, 2).action).toBe(false);
    r = ridesTo(r, LINE - GAME.prime.sprintLead + 1);
    expect(pressesOf(r, 2).action).toBe(false);
  });

  it('a timid rider never does', () => {
    const race = scene(
      [BACK, { s: BELL - 0.1, d: 1.0, v: 20, matches: 4, profile: { ...rider, timid: true } }],
      [],
      track,
    );
    const r = ridesTo(race, LINE - GAME.prime.sprintLead + 1);
    expect(pressesOf(r, 1).action).toBe(false);
  });

  it('the Limpet and the Rookie are the timid ones', () => {
    expect(ROSTER.filter((p) => p.timid).map((p) => p.id)).toEqual(['limpet', 'rookie']);
  });

  it('nobody sprints for a prime already won', () => {
    const race = scene(
      [BACK, { s: BELL - 0.1, d: 1.0, v: 20, matches: 3, profile: rider }],
      [],
      track,
    );
    const won = { ...race, primesWon: [{ occurrence: 'prime-flats#0', rider: 2 }] };
    const r = ridesTo(won, LINE - GAME.prime.sprintLead + 1);
    expect(pressesOf(r, 1).action).toBe(false);
  });
});

describe('the sprint and the script', () => {
  // A rider with two scripted attacks well after the prime, and boosts to spare.
  const script = [LINE + 400, LINE + 900];
  const race = scene(
    [BACK, { s: BELL - 0.1, d: 1.0, v: 20, matches: 3, profile: { ...rider, attacksAt: script } }],
    [],
    track,
  );

  it('does not use up a scripted attack: every one is still made', () => {
    const attackedAt: number[] = [];
    let r = race;
    let sprinted = 0;
    while ((r.riders[1]?.s ?? 0) < LINE + 1100) {
      const before = r;
      r = step(r);
      for (const e of r.events) {
        if (e.type !== 'windUp' || e.rider !== 1) continue;
        if ((before.riders[1]?.s ?? 0) < LINE + 100) sprinted += 1;
        else attackedAt.push(before.riders[1]?.s ?? 0);
      }
    }
    expect(sprinted).toBe(1);
    expect(attackedAt).toHaveLength(2);
    expect(attackedAt[0]).toBeGreaterThanOrEqual(script[0] as number);
    expect(attackedAt[1]).toBeGreaterThanOrEqual(script[1] as number);
    // The script spent exactly its own two places.
    expect(r.riders[1]?.attacksUsed).toBe(2);
  });

  it('counts the sprint apart: the script is where it would have been without the prime', () => {
    // A rider who cannot sprint (one boost, plus the prime's own does not matter: it lacks two at
    // the bell) and one who does end up with the same script progress.
    const noSprint = scene(
      [
        BACK,
        {
          s: BELL - 0.1,
          d: 1.0,
          v: 20,
          matches: 3,
          profile: { ...rider, attacksAt: script, timid: true },
        },
      ],
      [],
      track,
    );
    const used = (start: Race): number => {
      let r = start;
      while ((r.riders[1]?.s ?? 0) < LINE + 1100) r = step(r);
      return r.riders[1]?.attacksUsed ?? -1;
    };
    expect(used(race)).toBe(used(noSprint));
  });
});
