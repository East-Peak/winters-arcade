import { describe, expect, it } from 'vitest';
import { TUNING } from '../sim';
import { loadTrack, occurrenceIndex, type Track } from '../track';
import { NO_WILD, type Wild } from '../track/wild';
import { aiControl } from './brain';
import { GAME } from './config';
import { racePrimes } from './racePrimes';
import { createRace, fieldControls, stepRace } from './race';
import { scene } from './testScene';
import type { Race, RaceEvent } from './types';

/*
 * The surprise prime (spec B3, item 7): one a race on the full lap, at a place drawn at the title.
 * It pays exactly as a set prime does and follows every set-prime rule (ruling 7). The race keeps
 * ONE list of its primes (the course's set ones and the drawn one); the rule, the bell, the events
 * and the recorder all read it.
 */

const full = loadTrack('winters');
const track: Track = { ...full, samples: full.samples.map((s) => ({ ...s, curvature: 0 })) };
const AT = 1800;
const WILD: Wild = { surprise: AT, musette: 'one' };
const ID = 'prime-surprise#0';
const MAX = TUNING.effort.maxMatches;
const still = { steer: 0, action: false };
const twin = { strength: 1, drafts: false, takesBottle: false, attacksAt: [] as number[] };
const BACK = { s: 5, d: 1.8 };

const raced = (race: Race, wild: Wild = WILD): Race => ({ ...race, wild });
const step = (race: Race): Race => stepRace(race, still, track);
const primeEvents = (race: Race) => race.events.filter((e) => e.type === 'prime');

describe('the race’s primes: one list', () => {
  const marks = occurrenceIndex(track.course);

  it('is the course’s set primes alone when no surprise was drawn', () => {
    expect(racePrimes(marks, NO_WILD)).toBe(marks.prime);
    expect(racePrimes(marks, NO_WILD).map((p) => p.at)).toEqual([1200, 4700]);
  });

  it('adds the drawn one, in order along the road, named for its own showing', () => {
    const list = racePrimes(marks, WILD);
    expect(list.map((p) => p.at)).toEqual([1200, AT, 4700]);
    expect(list[1]).toMatchObject({ kind: 'prime', id: 'prime-surprise', occurrence: ID, lap: 0 });
  });

  it('is the same list for the same draw (the step asks for it every step)', () => {
    expect(racePrimes(marks, WILD)).toBe(racePrimes(marks, { ...WILD }));
  });
});

describe('a surprise prime pays as a set prime does', () => {
  it('goes to the first rider across the line, with one boost, and to no one else', () => {
    const race = raced(
      scene(
        [
          BACK,
          { s: AT - 0.1, d: 1.0, v: 20, matches: 2, profile: twin },
          { s: AT - 1, d: 3.0, v: 20, matches: 2, profile: twin },
        ],
        [],
        track,
      ),
    );
    const after = step(race);
    expect(primeEvents(after)).toEqual([{ type: 'prime', rider: 1, boost: true, occurrence: ID }]);
    expect(after.riders[1]?.effort.matches).toBe(3);
    expect(after.riders[2]?.effort.matches).toBe(2);
    expect(after.primesWon).toEqual([{ occurrence: ID, rider: 1 }]);
  });

  it('names a rider with a full rack, who is paid nothing', () => {
    const after = step(
      raced(scene([BACK, { s: AT - 0.1, d: 1.0, v: 20, matches: MAX, profile: twin }], [], track)),
    );
    expect(primeEvents(after)).toEqual([{ type: 'prime', rider: 1, boost: false, occurrence: ID }]);
    expect(after.riders[1]?.effort.matches).toBe(MAX);
  });

  it('cannot be won by a rider who has finished or been disqualified', () => {
    const race = raced(
      scene(
        [
          BACK,
          { s: AT - 0.1, d: 1.0, v: 20, matches: 2, profile: twin },
          { s: AT - 0.2, d: 2.0, v: 20, matches: 2, profile: twin },
          { s: AT - 0.3, d: 3.0, v: 20, matches: 2, profile: twin },
        ],
        [],
        track,
      ),
    );
    const out = {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 1
          ? { ...r, finishTime: 1 }
          : i === 2
            ? { ...r, penalty: { ...r.penalty, disqualified: true } }
            : r,
      ),
    };
    const after = step(out);
    expect(after.riders[1]?.effort.matches).toBe(2);
    expect(after.riders[2]?.effort.matches).toBe(2);
    expect(after.primesWon).toEqual([{ occurrence: ID, rider: 3 }]);
  });

  it('goes to the lower roster index when two riders are level', () => {
    const after = step(
      raced(
        scene(
          [
            BACK,
            { s: AT - 0.1, d: 1.0, v: 20, matches: 2, profile: twin },
            { s: AT - 0.1, d: 3.0, v: 20, matches: 2, profile: twin },
          ],
          [],
          track,
        ),
      ),
    );
    expect(after.primesWon).toEqual([{ occurrence: ID, rider: 1 }]);
  });

  it('is won once; a fresh race with the same draw has won nothing (Restart: same place)', () => {
    const won = step(
      raced(scene([BACK, { s: AT - 0.1, d: 1.0, v: 20, matches: 2, profile: twin }], [], track)),
    );
    expect(won.primesWon).toHaveLength(1);
    const fresh = createRace(track, undefined, won.wind, won.wild);
    expect(fresh.primesWon).toEqual([]);
    expect(fresh.wild.surprise).toBe(AT);
  });

  it('does not exist in a race that drew none', () => {
    const after = step(
      scene([BACK, { s: AT - 0.1, d: 1.0, v: 20, matches: 2, profile: twin }], [], track),
    );
    expect(primeEvents(after)).toEqual([]);
  });
});

describe('the bell of a surprise prime', () => {
  it('rings once, when the leading rider is 300 m from the line, before the line is crossed', () => {
    const lead = AT - GAME.prime.announce;
    let race = raced(
      scene(
        [
          BACK,
          { s: lead - 0.1, d: 1.0, v: 20, profile: twin },
          { s: lead - 40, d: 3.0, profile: twin },
        ],
        [],
        track,
      ),
    );
    const heard: RaceEvent[] = [];
    for (let i = 0; i < 40; i++) {
      race = step(race);
      heard.push(...race.events.filter((e) => e.type === 'primeAhead'));
    }
    expect(heard).toEqual([{ type: 'primeAhead', occurrence: ID }]);
  });
});

describe('computer riders and the surprise prime', () => {
  const rider = { drafts: false, takesBottle: false, attacksAt: [] as number[], timid: false };
  const BELL = AT - GAME.prime.announce;

  it('know nothing of its place before the bell: the same controls whatever was drawn', () => {
    const at = (surprise: number | null): Race =>
      raced(
        scene(
          [
            BACK,
            { s: BELL - 80, d: 1.0, v: 20, matches: 3, profile: rider },
            { s: BELL - 90, d: 2.0, v: 20, matches: 3, profile: rider },
          ],
          [],
          track,
        ),
        { surprise, musette: 'one' },
      );
    for (const other of [null, 1700, 1950, 4250, 5200]) {
      expect(fieldControls(at(AT), still, track)).toEqual(fieldControls(at(other), still, track));
    }
  });

  it('sprint for it from the bell on, as for any prime: two boosts, within 30 m, not timid', () => {
    const race = raced(
      scene(
        [
          BACK,
          { s: BELL + 1, d: 1.0, v: 20, matches: 2, profile: rider },
          { s: BELL + 0.5, d: 3.0, v: 20, matches: 2, profile: { ...rider, timid: true } },
        ],
        [],
        track,
      ),
    );
    let r = race;
    while ((r.riders[1]?.s ?? 0) < AT - GAME.prime.sprintLead) r = step(r);
    expect(aiControl(1, r, track)).toMatchObject({ action: true, opportunistic: true });
    expect(aiControl(2, r, track).action).toBe(false);
  });

  it('never let it eat a scripted attack: the sprint is not counted against the script', () => {
    const race = raced(
      scene(
        [
          BACK,
          { s: BELL + 1, d: 1.0, v: 20, matches: 3, profile: { ...rider, attacksAt: [4000] } },
        ],
        [],
        track,
      ),
    );
    let r = race;
    while ((r.riders[1]?.s ?? 0) < AT + 20) r = step(r);
    expect(r.riders[1]?.attacksUsed).toBe(0);
  });
});
