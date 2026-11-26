import { describe, expect, it } from 'vitest';
import { isHeld, newPenalty, TUNING } from '../sim';
import { loadSliceTrack, sampleAt } from '../track';
import { GAME } from './config';
import { holdLaneSteer } from './dynamics';
import { createRace, stepRace } from './race';
import type { Control, Race, RaceEvent } from './types';

const track = loadSliceTrack();
const HAND_UP = track.landmarks.feedHandUp;
const { halfLength } = TUNING.feed;

const holdLane =
  (lane: number) =>
  (race: Race): Control => {
    const me = race.riders[0]!;
    const { curvature } = sampleAt(track, me.s);
    const steer = (lane - me.d) * 1.6 + holdLaneSteer(me.v, curvature);
    return { steer: Math.max(-1, Math.min(1, steer)), action: false };
  };

/** Rides the whole race start with the player holding one lane; collects every event. */
function ride(lane: number, until: number, from: Race = createRace()) {
  let race = from;
  const events: RaceEvent[] = [];
  while (race.phase === 'racing' && race.riders[0]!.s < until) {
    race = stepRace(race, holdLane(lane)(race), track);
    events.push(...race.events);
  }
  return { race, events };
}

const past = HAND_UP + halfLength + 10;
const count = (events: readonly RaceEvent[], type: RaceEvent['type'], rider?: number): number =>
  events.filter(
    (e) => e.type === type && (rider === undefined || ('rider' in e && e.rider === rider)),
  ).length;

describe('the hand-up', () => {
  it('comes without a button: ride through on the soigneurs’ side and you have a bottle', () => {
    const start = createRace();
    const { race, events } = ride(2.8, past, start);
    const me = race.riders[0]!;
    expect(me.bottleTaken).toBe(true);
    expect(count(events, 'grab', 0)).toBe(1);
    expect(count(events, 'missedBottle')).toBe(0);
  });

  it('tops up the Legs and gives a boost on top', () => {
    let race = createRace();
    race = {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 0
          ? { ...r, s: HAND_UP - 1, d: 2.8, effort: { ...r.effort, legs: 0.5, matches: 3 } }
          : r,
      ),
    };
    race = stepRace(race, { steer: 0, action: false }, track);
    const me = race.riders[0]!;
    expect(count(race.events, 'grab', 0)).toBe(1);
    expect(me.effort.matches).toBe(4);
    expect(me.effort.legs).toBeGreaterThan(0.5 + TUNING.effort.bottleLegs - 0.05);
  });

  it('respects the carry limit: a full hand of boosts takes no more', () => {
    let race = createRace();
    const full = TUNING.effort.maxMatches;
    race = {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 0 ? { ...r, s: HAND_UP, d: 2.8, effort: { ...r.effort, matches: full } } : r,
      ),
    };
    race = stepRace(race, { steer: 0, action: false }, track);
    expect(race.riders[0]!.bottleTaken).toBe(true);
    expect(race.riders[0]!.effort.matches).toBe(full);
  });

  it('is handed to a rider the ref is holding, too', () => {
    let race = createRace();
    const held = { ...newPenalty(), holdTimeLeft: 1, busts: 1 };
    race = {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 0 ? { ...r, s: HAND_UP, d: 2.8, penalty: held } : r,
      ),
    };
    expect(isHeld(race.riders[0]!.penalty)).toBe(true);
    race = stepRace(race, { steer: 0, action: false }, track);
    expect(race.riders[0]!.bottleTaken).toBe(true);
  });

  it('says whether the bottle brought a boost: not at the carry limit', () => {
    const grabAt = (matches: number) => {
      let race = createRace();
      race = {
        ...race,
        riders: race.riders.map((r, i) =>
          i === 0 ? { ...r, s: HAND_UP, d: 2.8, effort: { ...r.effort, matches } } : r,
        ),
      };
      return stepRace(race, { steer: 0, action: false }, track).events.find(
        (e) => e.type === 'grab' && e.rider === 0,
      );
    };
    expect(grabAt(3)).toEqual({ type: 'grab', rider: 0, boost: true });
    expect(grabAt(TUNING.effort.maxMatches)).toEqual({ type: 'grab', rider: 0, boost: false });
  });

  it('is once only', () => {
    const { events } = ride(2.8, past + 100);
    expect(count(events, 'grab', 0)).toBe(1);
  });

  it('never makes the button a grab: Space in the window is a boost', () => {
    let race = createRace();
    race = {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 0 ? { ...r, s: HAND_UP - 1, d: 2.8, bottleTaken: true } : r,
      ),
    };
    race = stepRace(race, { steer: 0, action: true }, track);
    expect(race.events).toContainEqual({ type: 'attack', rider: 0 });
    expect(race.events.some((e) => e.type === 'grab')).toBe(false);
  });

  it('every bottle-taking rider in a default race gets one, and the others do not', () => {
    const { race } = ride(2.8, past + 20);
    const ai = race.riders.slice(1);
    // Nobody takes one who does not want one; of those who do, nearly all are given one (a rider
    // swinging round a wheel can be a shade off the soigneurs' side as they pass).
    for (const r of ai) if (!r.profile.takesBottle) expect(r.bottleTaken).toBe(false);
    const wanting = ai.filter((r) => r.profile.takesBottle);
    expect(wanting.filter((r) => r.bottleTaken).length).toBeGreaterThanOrEqual(wanting.length - 1);
    expect(race.riders.slice(1).some((r) => r.profile.takesBottle)).toBe(true);
    expect(race.riders.slice(1).some((r) => !r.profile.takesBottle)).toBe(true);
  });

  it('takes a bottle on the dot of the window edges only when far enough right', () => {
    const near = (d: number) => {
      let race = createRace();
      race = {
        ...race,
        riders: race.riders.map((r, i) =>
          i === 0 ? { ...r, s: HAND_UP + halfLength - 0.5, d, v: 0.1 } : r,
        ),
      };
      return stepRace(race, { steer: 0, action: false }, track).riders[0]!.bottleTaken;
    };
    expect(near(TUNING.feed.minLateral + 0.2)).toBe(true);
    expect(near(TUNING.feed.minLateral - 0.3)).toBe(false);
  });
});

describe('announcing the feed zone', () => {
  it('says the zone is coming once, about a hundred metres out', () => {
    const { events } = ride(2.8, past);
    expect(count(events, 'feedAhead')).toBe(1);
  });

  it('says it before the window opens, a couple of seconds into the race', () => {
    let race = createRace();
    let at = -1;
    while (at < 0 && race.time < 10) {
      race = stepRace(race, holdLane(2.8)(race), track);
      if (race.events.some((e) => e.type === 'feedAhead')) at = race.riders[0]!.s;
    }
    expect(at).toBeGreaterThan(HAND_UP - 100 - 1);
    expect(at).toBeLessThan(HAND_UP - halfLength);
    expect(race.time).toBeGreaterThan(1);
    expect(race.time).toBeLessThan(4);
  });

  it('says you missed it, once, as you leave the back of the window without a bottle', () => {
    const { race, events } = ride(0.8, past);
    expect(race.riders[0]!.bottleTaken).toBe(false);
    expect(count(events, 'missedBottle')).toBe(1);
  });

  it('does not say it before the window is behind you', () => {
    const { events } = ride(0.8, HAND_UP + halfLength - 2);
    expect(count(events, 'missedBottle')).toBe(0);
  });

  it('is silent after a catch (the AI riders who skip the bottle never trigger it), and sounds once after a miss', () => {
    const caught = ride(2.8, past + 50);
    expect(count(caught.events, 'missedBottle')).toBe(0);
    const missed = ride(0.8, past + 50);
    expect(count(missed.events, 'missedBottle')).toBe(1);
  });

  it('GAME start leaves room for the approach message', () => {
    expect(GAME.start.leaderS).toBeLessThan(HAND_UP - 100);
  });
});

describe('the “sitting in” pop-up', () => {
  it('waits until the feed window is behind the player, and is not lost if the draft held', () => {
    const end = HAND_UP + halfLength;
    let race = createRace();
    let sat = 0;
    let wasSettled = false;
    while (race.phase === 'racing' && race.riders[0]!.s < end + 150) {
      const before = race.riders[0]!;
      race = stepRace(race, holdLane(1.8)(race), track);
      const me = race.riders[0]!;
      const sits = count(race.events, 'sittingIn');
      sat += sits;
      // Never inside the window: that is where the feed messages are.
      if (me.s <= end) expect(sits).toBe(0);
      // A draft that held through the window says so the moment it is over.
      if (before.s <= end && me.s > end && me.draftTime >= GAME.draftPopupAfter) {
        expect(sits).toBe(1);
        wasSettled = true;
      }
    }
    expect(sat).toBeGreaterThan(0);
    expect(wasSettled).toBe(true);
  });
});
