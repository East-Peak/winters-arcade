import { afterEach, describe, expect, it } from 'vitest';
import { loadTrack } from '../track/courses';
import { TUNING } from '../sim';
import { GAME } from './config';
import { cupLeftBy } from './cups';
import { createRace, stepRace } from './race';
import type { Race } from './types';

const track = loadTrack('slice');
const pickups = GAME.pickups as { leaderTakes: number; leaderClear: number; leaderBelow: number };
const shipped = { ...pickups };
afterEach(() => Object.assign(pickups, shipped));

/** The player rides onto the first cup (430 m, 2.6 m right); rider 1 is `ahead` metres up the road, off its line. */
function atCup(ahead: number, matches = 1, burning = 0): Race {
  const race = createRace(track);
  return {
    ...race,
    riders: race.riders.map((r, i) =>
      i === 0
        ? {
            ...r,
            s: 425,
            d: 2.6,
            v: 15,
            effort: { ...r.effort, matches, attackTimeLeft: burning, stack: burning > 0 ? 1 : 0 },
          }
        : i === 1
          ? { ...r, s: 425 + ahead, d: 0.9, v: 15 }
          : { ...r, s: 100 - i * 5 },
    ),
  };
}
/** Who took the first cup within a second, or -1. */
function taker(race: Race): number {
  let r = race;
  for (let i = 0; i < 60; i++) {
    r = stepRace(r, { steer: 0, action: false }, track);
    const pickup = r.events.find((e) => e.type === 'pickup');
    if (pickup && pickup.type === 'pickup') return pickup.rider;
  }
  return -1;
}

/** Every rider who took the first cup in the next two seconds, in the order they took it. */
function takers(race: Race): number[] {
  const took: number[] = [];
  let r = race;
  for (let i = 0; i < 120; i++) {
    r = stepRace(r, { steer: 0, action: false }, track);
    for (const e of r.events) if (e.type === 'pickup' && e.index === 0) took.push(e.rider);
  }
  return took;
}

describe('cups and the rider leading the race', () => {
  it('as shipped, the leader rides over a cup without taking it and the next rider takes it', () => {
    // The player leads; rider 1 is ten metres behind on the same line, the rest far back.
    const race = atCup(-10);
    const led: Race = {
      ...race,
      riders: race.riders.map((r, i) => (i === 1 ? { ...r, d: 2.6 } : r)),
    };
    const before = led.riders.map((r) => r.effort.matches);
    let after = led;
    for (let i = 0; i < 120; i++) after = stepRace(after, { steer: 0, action: false }, track);
    expect(takers(led)).toEqual([1]);
    expect(after.riders[0]!.s).toBeGreaterThan(430 + GAME.pickups.reach.along);
    expect(after.riders[0]!.effort.matches).toBe(before[0]);
  });

  it('as shipped, the rider leading the race leaves the cup on the road', () => {
    expect(GAME.pickups.leaderTakes).toBe(0);
    expect(taker(atCup(-200))).toBe(-1);
  });

  it('and any rider who is not leading still takes it', () => {
    expect(taker(atCup(40))).toBe(0);
  });

  it('mode 1 (the game before the cup rule): the first rider through takes it, leading or not', () => {
    pickups.leaderTakes = 1;
    expect(taker(atCup(-200))).toBe(0);
    expect(taker(atCup(40))).toBe(0);
  });

  it('mode 2: only a leader who is clear of the next rider leaves it', () => {
    Object.assign(pickups, { leaderTakes: 2, leaderClear: 0.5 });
    expect(taker(atCup(-200))).toBe(-1);
    // Three metres in front at 15 m/s is 0.2 s: on the front of a bunch, not clear of it.
    expect(taker(atCup(-3))).toBe(0);
    expect(taker(atCup(40))).toBe(0);
  });

  it('mode 3: a leader takes a cup only when holding fewer boosts than `leaderBelow`', () => {
    Object.assign(pickups, { leaderTakes: 3, leaderBelow: 2 });
    expect(taker(atCup(-200, 1))).toBe(0);
    expect(taker(atCup(-200, 3))).toBe(-1);
    expect(taker(atCup(40, 3))).toBe(0);
  });

  it('mode 5: a leader takes a cup only while it still holds `leaderBelow` boosts or more', () => {
    Object.assign(pickups, { leaderTakes: 5, leaderBelow: 2 });
    expect(taker(atCup(-200, 3))).toBe(0);
    expect(taker(atCup(-200, 1))).toBe(-1);
    expect(taker(atCup(40, 1))).toBe(0);
  });

  it('mode 4: no rider takes a cup with a boost alight, leading or not', () => {
    pickups.leaderTakes = 4;
    expect(taker(atCup(40, 1, 3))).toBe(-1);
    expect(taker(atCup(-200, 1, 3))).toBe(-1);
    expect(taker(atCup(-200, 1))).toBe(0);
  });
});

describe('mode 6: the leader leaves the cups only until the last KOM of the race', () => {
  /** The player leads onto cup `index` of the slice, the field 100 m behind, clear of every other cup. */
  const leadsOnto = (index: number): Race => {
    const race = createRace(track);
    const cup = race.pickups[index]!;
    return {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 0 ? { ...r, s: cup.s - 5, d: cup.d, v: 15 } : { ...r, s: cup.s - 100 - i * 5 },
      ),
    };
  };

  it('bars the leader on the way up and lets it take a cup once over the top', () => {
    pickups.leaderTakes = 6;
    // The slice's KOM is at 1,100 m: three cups before it, two after.
    expect(track.course.pieces.find((p) => p.kind === 'kom')).toMatchObject({ at: 1100 });
    expect(taker(leadsOnto(0))).toBe(-1);
    expect(taker(leadsOnto(2))).toBe(-1);
    expect(taker(leadsOnto(3))).toBe(0);
    expect(taker(leadsOnto(4))).toBe(0);
    // A rider who is not leading takes one anywhere, as under every leader rule.
    expect(taker(atCup(40))).toBe(0);
  });

  it('is why the leading player was kept from a cup before the top, and says nothing after it', () => {
    pickups.leaderTakes = 6;
    const on = (index: number): Race => {
      let race = leadsOnto(index);
      for (let i = 0; i < 20; i++) race = stepRace(race, { steer: 0, action: false }, track);
      return race;
    };
    expect(cupLeftBy(on(0), track, 0)).toEqual({ index: 0, why: 'leader' });
    pickups.leaderTakes = 0;
    expect(cupLeftBy(on(3), track, 0)).toEqual({ index: 3, why: 'leader' });
    pickups.leaderTakes = 6;
    const over = leadsOnto(3);
    expect(
      cupLeftBy(
        { ...over, riders: over.riders.map((r, i) => (i === 0 ? { ...r, s: 1560 } : r)) },
        track,
        0,
      ),
    ).toBeNull();
  });
});

describe('mode 7: past the last KOM only a leader who is clear takes a cup', () => {
  /** The player leads onto cup `index` of the slice with rider 1 `gap` metres behind, off its line. */
  const leadsBy = (index: number, gap: number): Race => {
    const race = createRace(track);
    const cup = race.pickups[index]!;
    return {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 0
          ? { ...r, s: cup.s - 5, d: cup.d, v: 15 }
          : i === 1
            ? { ...r, s: cup.s - 5 - gap, d: 3.0, v: 15 }
            : { ...r, s: cup.s - 150 - i * 5 },
      ),
    };
  };

  it('bars every leader before the top, and after it the leader on the front of a bunch', () => {
    Object.assign(pickups, { leaderTakes: 7, leaderClear: 2 });
    // Before the 1,100 m KOM: a leader 100 m clear still leaves the cup.
    expect(taker(leadsBy(0, 100))).not.toBe(0);
    // Past it: 100 m at 15 m/s is over six seconds clear, a breakaway, and it may refuel.
    expect(taker(leadsBy(3, 100))).toBe(0);
    // Past it with a wheel ten metres behind (0.7 s): the front of a bunch, and the cup stays.
    expect(taker(leadsBy(3, 10))).not.toBe(0);
  });
});

describe('saying which rider a rule kept from a cup', () => {
  /** A third of a second on: the player is on the cup, as the rules just judged it. */
  const onCup = (ahead: number, matches = 1, burning = 0): Race => {
    let race = atCup(ahead, matches, burning);
    for (let i = 0; i < 20; i++) race = stepRace(race, { steer: 0, action: false }, track);
    return race;
  };

  it('names the cup the leading player rode over and why', () => {
    expect(cupLeftBy(onCup(-200), track, 0)).toEqual({ index: 0, why: 'leader' });
  });

  it('says nothing of a rider who is not leading, or who is nowhere near a cup', () => {
    expect(cupLeftBy(onCup(40), track, 0)).toBeNull();
    expect(cupLeftBy(onCup(-200), track, 1)).toBeNull();
  });

  it('says nothing when it was the carry limit, not the rule, that left the cup', () => {
    expect(cupLeftBy(onCup(-200, TUNING.effort.maxMatches), track, 0)).toBeNull();
  });

  it('says nothing of a cup that is not on the road', () => {
    const race = onCup(-200);
    const gone = { ...race, pickups: race.pickups.map((p) => ({ ...p, taken: true })) };
    expect(cupLeftBy(gone, track, 0)).toBeNull();
  });

  it('follows the rule in force: nothing in mode 1, the boost count in mode 3, the flame in mode 4', () => {
    pickups.leaderTakes = 1;
    expect(cupLeftBy(onCup(-200), track, 0)).toBeNull();
    Object.assign(pickups, { leaderTakes: 3, leaderBelow: 2 });
    expect(cupLeftBy(onCup(-200, 1), track, 0)).toBeNull();
    expect(cupLeftBy(onCup(-200, 2), track, 0)).toEqual({ index: 0, why: 'leader' });
    pickups.leaderTakes = 4;
    expect(cupLeftBy(onCup(40, 1, 3), track, 0)).toEqual({ index: 0, why: 'alight' });
  });
});
