import { describe, expect, it } from 'vitest';
import { drinkBottle, gainMatch, TUNING } from '../sim';
import { loadTrack, firstOccurrence } from '../track';
import type { Musette } from '../track/wild';
import { createRace, stepRace } from './race';
import { openMusette } from './musette';
import type { Race, RaceEvent } from './types';

/*
 * The mystery musette (spec B3, item 8): what the feed hand-up holds is drawn per race and is the
 * same for every rider who takes one. One boost is today's hand-up exactly; nothing random takes
 * anything away (a bag is never less than today's).
 */

const track = loadTrack('winters');
const HAND_UP = firstOccurrence(track.course, 'feed').handUp;
const MAX = TUNING.effort.maxMatches;
const still = { steer: 0, action: false };

/** A race at the hand-up with the player (and rider 2, who takes bottles) in the window. */
function atFeed(musette: Musette, matches: number, legs = 0.5): Race {
  const race = createRace(track, undefined, undefined, { surprise: null, musette });
  return {
    ...race,
    riders: race.riders.map((r, i) =>
      i === 0 || i === 2
        ? { ...r, s: HAND_UP, d: 2.8, effort: { ...r.effort, matches, legs } }
        : { ...r, s: HAND_UP - 400 },
    ),
  };
}
const grabs = (race: Race): RaceEvent[] => race.events.filter((e) => e.type === 'grab');

describe('openMusette', () => {
  const effort = { ...createRace(track).riders[0]!.effort, legs: 0.4, matches: 2 };

  it('one boost is exactly today’s hand-up: the bottle’s Legs and one boost', () => {
    expect(openMusette(effort, 'one')).toEqual(gainMatch(drinkBottle(effort)));
  });

  it('a full Legs refill fills the Legs, and keeps the boost the hand-up always brought', () => {
    const bag = openMusette(effort, 'legs');
    expect(bag.legs).toBe(1);
    expect(bag.matches).toBe(3);
  });

  it('two boosts brings the bottle’s Legs and two boosts', () => {
    const bag = openMusette(effort, 'two');
    expect(bag.matches).toBe(4);
    expect(bag.legs).toBeCloseTo(0.4 + TUNING.effort.bottleLegs, 12);
  });

  it('never carries more than the limit', () => {
    expect(openMusette({ ...effort, matches: MAX - 1 }, 'two').matches).toBe(MAX);
    expect(openMusette({ ...effort, matches: MAX }, 'two').matches).toBe(MAX);
  });

  it('is never less than today’s hand-up, whatever is in the bag', () => {
    for (const bag of ['one', 'legs', 'two'] as const) {
      const today = gainMatch(drinkBottle(effort));
      const got = openMusette(effort, bag);
      expect(got.matches).toBeGreaterThanOrEqual(today.matches);
      expect(got.legs).toBeGreaterThanOrEqual(today.legs);
    }
  });
});

describe('the hand-up in a race', () => {
  it('gives every rider who takes one the same bag', () => {
    for (const bag of ['one', 'legs', 'two'] as const) {
      const after = stepRace(atFeed(bag, 1), still, track);
      const [me, taker] = [after.riders[0]!, after.riders[2]!];
      expect(me.bottlesTaken, bag).toEqual(['feed#0']);
      expect(taker.bottlesTaken, bag).toEqual(['feed#0']);
      expect(taker.effort.matches, bag).toBe(me.effort.matches);
      expect(taker.effort.legs, bag).toBe(me.effort.legs);
    }
  });

  it('names the bag in the event, and says whether a boost came', () => {
    expect(grabs(stepRace(atFeed('legs', 1), still, track))[0]).toEqual({
      type: 'grab',
      rider: 0,
      boost: true,
      occurrence: 'feed#0',
      bag: 'legs',
    });
    expect(grabs(stepRace(atFeed('two', MAX), still, track))[0]).toMatchObject({
      boost: false,
      bag: 'two',
    });
  });

  it('on a course with no wild cards the hand-up is what it always was, with no bag in the event', () => {
    const slice = loadTrack('slice');
    const feed = firstOccurrence(slice.course, 'feed').handUp;
    const race = createRace(slice);
    const set = {
      ...race,
      riders: race.riders.map((r, i) => (i === 0 ? { ...r, s: feed, d: 2.8 } : r)),
    };
    const after = stepRace(set, still, slice);
    const event = grabs(after)[0]!;
    expect(event).not.toHaveProperty('bag');
    expect(after.riders[0]!.effort.matches).toBe(set.riders[0]!.effort.matches + 1);
  });
});
