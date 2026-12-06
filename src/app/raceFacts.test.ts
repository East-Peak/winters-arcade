import { describe, expect, it } from 'vitest';
import { createRace } from '../game/race';
import { raceSituation } from '../game/situation';
import type { Race, Rider } from '../game/types';
import { loadTrack } from '../track';
import { raceFacts } from './raceFacts';

const track = loadTrack('slice');
const base = createRace(track);
const DT = 1 / 60;

/** The race with each rider put at the given distance and speed (the player first). */
function placed(spots: [number, number][], busts = 0): Race {
  const riders = base.riders.slice(0, spots.length).map((r, i): Rider => {
    const [s, v] = spots[i] as [number, number];
    return i === 0 ? { ...r, s, v, penalty: { ...r.penalty, busts } } : { ...r, s, v };
  });
  return { ...base, riders, time: 10 };
}

const facts = (race: Race) => raceFacts(race, track, 'slice', 42, DT);

/** Four riders strung out so that the player has groups both ahead and behind. */
const strung = placed([
  [500, 10],
  [560, 10],
  [440, 10],
  [700, 10],
]);

describe('raceFacts', () => {
  it('reads the player distance, field size, busts, seed and tick', () => {
    expect(
      facts(
        placed(
          [
            [500, 10],
            [400, 10],
          ],
          2,
        ),
      ),
    ).toMatchObject({
      course: 'slice',
      seed: 42,
      tick: 600,
      distanceM: 500,
      fieldSize: 2,
      busts: 2,
    });
  });

  it('counts the riders ahead for the place', () => {
    const third = placed([
      [500, 10],
      [600, 10],
      [700, 10],
    ]);
    expect(facts(third)?.position).toBe(3);
    const first = placed([
      [800, 10],
      [600, 10],
    ]);
    expect(facts(first)?.position).toBe(1);
  });

  it('takes the gaps from the HUD situation, the very same numbers', () => {
    const situation = raceSituation(strung, track);
    const got = facts(strung);
    // Not vacuous: this race really has a group each way.
    expect(situation.ahead).not.toBeNull();
    expect(situation.behind).not.toBeNull();
    expect(got?.gapAheadS).toBe(situation.ahead?.seconds);
    expect(got?.gapBehindS).toBe(situation.behind?.seconds);
    expect(got?.aheadSize).toBe(situation.ahead?.size);
    expect(got?.behindSize).toBe(situation.behind?.size);
  });

  it('counts the groups and the player group like the situation does', () => {
    const situation = raceSituation(strung, track);
    const mine = situation.groups.findIndex((g) => g.hasPlayer);
    const got = facts(strung);
    expect(got?.groupSize).toBe(situation.groups[mine]?.size);
    expect(got?.groupsAhead).toBe(mine);
    expect(got?.groupsBehind).toBe(situation.groups.length - 1 - mine);
  });

  it('gives the ref gap, signed, and whether the ref is watching', () => {
    const race = { ...strung, moto: { ...strung.moto, s: 530, watching: true } };
    const situation = raceSituation(race, track);
    const got = facts(race);
    expect(got?.refGapS).toBe(situation.moto.gap);
    expect(got?.refWatching).toBe(true);
    const behindRef = { ...strung, moto: { ...strung.moto, s: 480, watching: false } };
    expect(facts(behindRef)?.refGapS).toBeLessThan(0);
    expect(facts(behindRef)?.refWatching).toBe(false);
  });

  it('leaves out a gap and a size with no group on that side', () => {
    const lone = placed([
      [800, 10],
      [300, 10],
    ]);
    const situation = raceSituation(lone, track);
    expect(situation.ahead).toBeNull();
    const got = facts(lone);
    expect(got && 'gapAheadS' in got).toBe(false);
    expect(got && 'aheadSize' in got).toBe(false);
    expect(got?.groupsAhead).toBe(0);
  });

  it('is nothing without a player rider', () => {
    expect(facts({ ...base, riders: [] })).toBeUndefined();
  });
});
