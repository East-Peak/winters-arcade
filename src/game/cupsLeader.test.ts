import { afterEach, describe, expect, it } from 'vitest';
import { loadTrack } from '../track/courses';
import { TUNING } from '../sim';
import { GAME } from './config';
import { cupShown, cupsKeptFrom } from './cups';
import { createRace, stepRace } from './race';
import type { Race } from './types';

const track = loadTrack('slice');
const pickups = GAME.pickups as {
  leaderTakes: number;
  leaderClear: number;
  leaderBelow: number;
  respawn: number;
};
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
/** Who took cup `index` (the first when not named) within a second, or -1. */
function taker(race: Race, index?: number): number {
  let r = race;
  for (let i = 0; i < 60; i++) {
    r = stepRace(r, { steer: 0, action: false }, track);
    const pickup = r.events.find(
      (e) => e.type === 'pickup' && (index === undefined || e.index === index),
    );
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
  it('as shipped, a leader clear of the field rides over a cup without taking it', () => {
    // The player leads; rider 1 is two hundred metres behind on the same line, the rest far back.
    const race = atCup(-200);
    const led: Race = {
      ...race,
      riders: race.riders.map((r, i) => (i === 1 ? { ...r, d: 2.6 } : r)),
    };
    const before = led.riders.map((r) => r.effort.matches);
    let after = led;
    for (let i = 0; i < 120; i++) after = stepRace(after, { steer: 0, action: false }, track);
    expect(takers(led)).toEqual([]);
    expect(after.riders[0]!.s).toBeGreaterThan(430 + GAME.pickups.reach.along);
    expect(after.riders[0]!.effort.matches).toBe(before[0]);
    expect(taker(atCup(-200))).toBe(-1);
  });

  it('as shipped, cups are open in groups: the rider on the front with the field on its wheel takes one', () => {
    // Three metres behind at 15 m/s is 0.2 s, inside the 0.3 s the rule needs: together, not clear.
    expect(taker(atCup(-3))).toBe(0);
    expect(taker(atCup(-1))).toBe(0);
  });

  it('as shipped (open in groups, adopted for the release): the leader leaves the cups only when 0.3 s clear, a cup is back in 2 s', () => {
    expect(GAME.pickups).toMatchObject({ leaderTakes: 2, leaderClear: 0.3, respawn: 2 });
    // 0.3 s at 15 m/s (the speed atCup sets) is 4.5 m: a wheel 5 m back is clear, one 4 m back is on the
    // leader's wheel, and 200 m back is far clear. The leader leaves the cup in both clear cases; at 5 m the
    // rider behind reaches it inside the second and takes it (rider 1), at 200 m nobody does.
    const metres = GAME.pickups.leaderClear * 15;
    expect(taker(atCup(-Math.floor(metres)))).toBe(0);
    expect(taker(atCup(-Math.ceil(metres)))).toBe(1);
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
    // The slice's KOM is at 1,100 m: three cups before it, three after.
    expect(track.course.pieces.find((p) => p.kind === 'kom')).toMatchObject({ at: 1100 });
    expect(taker(leadsOnto(0), 0)).toBe(-1);
    expect(taker(leadsOnto(2), 2)).toBe(-1);
    expect(taker(leadsOnto(3), 3)).toBe(0);
    expect(taker(leadsOnto(5), 5)).toBe(0);
    // A rider who is not leading takes one anywhere, as under every leader rule.
    expect(taker(atCup(40))).toBe(0);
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
    expect(taker(leadsBy(0, 100), 0)).not.toBe(0);
    // Past it: 100 m at 15 m/s is over six seconds clear, a breakaway, and it may refuel.
    expect(taker(leadsBy(3, 100), 3)).toBe(0);
    // Past it with a wheel ten metres behind (0.7 s): the front of a bunch, and the cup stays.
    expect(taker(leadsBy(3, 10), 3)).not.toBe(0);
  });
});

describe('whether the rule in force keeps the cups from a rider right now (what the picture shows)', () => {
  it('keeps them from the rider leading the race while it is clear of the field, and from nobody else', () => {
    expect(cupsKeptFrom(atCup(-200), track, 0)).toBe(true);
    // On the front with the field on its wheel, the cups are open to it.
    expect(cupsKeptFrom(atCup(-3), track, 0)).toBe(false);
    expect(cupsKeptFrom(atCup(-200), track, 1)).toBe(false);
    expect(cupsKeptFrom(atCup(40), track, 0)).toBe(false);
    expect(cupsKeptFrom(atCup(40), track, 1)).toBe(true);
  });

  it('is about the rule only: a full rack, a finished rider and a finished race are not kept from anything', () => {
    expect(cupsKeptFrom(atCup(-200, TUNING.effort.maxMatches), track, 0)).toBe(false);
    const race = atCup(-200);
    const home = {
      ...race,
      riders: race.riders.map((r, i) => (i === 0 ? { ...r, finishTime: 80 } : r)),
    };
    expect(cupsKeptFrom(home, track, 0)).toBe(false);
    expect(cupsKeptFrom({ ...race, phase: 'finished' }, track, 0)).toBe(false);
    expect(cupsKeptFrom(race, track, 99)).toBe(false);
  });

  it('follows the rule in force', () => {
    pickups.leaderTakes = 1;
    expect(cupsKeptFrom(atCup(-200), track, 0)).toBe(false);
    Object.assign(pickups, { leaderTakes: 2, leaderClear: 0.5 });
    expect(cupsKeptFrom(atCup(-200), track, 0)).toBe(true);
    expect(cupsKeptFrom(atCup(-3), track, 0)).toBe(false);
    Object.assign(pickups, { leaderTakes: 3, leaderBelow: 2 });
    expect(cupsKeptFrom(atCup(-200, 1), track, 0)).toBe(false);
    expect(cupsKeptFrom(atCup(-200, 2), track, 0)).toBe(true);
    Object.assign(pickups, { leaderTakes: 5, leaderBelow: 2 });
    expect(cupsKeptFrom(atCup(-200, 1), track, 0)).toBe(true);
    expect(cupsKeptFrom(atCup(-200, 2), track, 0)).toBe(false);
    // Mode 4 bars a rider for a boost alight, leading or not: that is not the leader's rule.
    pickups.leaderTakes = 4;
    expect(cupsKeptFrom(atCup(40, 1, 3), track, 0)).toBe(false);
    expect(cupsKeptFrom(atCup(-200, 1, 3), track, 0)).toBe(false);
  });

  it('modes 6 and 7: kept before the last KOM; past it, never (6) or only on the front of a bunch (7)', () => {
    /** The player leads at `s` with rider 1 `gap` metres behind and the rest far back. */
    const leads = (s: number, gap: number): Race => {
      const race = createRace(track);
      return {
        ...race,
        riders: race.riders.map((r, i) =>
          i === 0 ? { ...r, s, v: 15 } : { ...r, s: i === 1 ? s - gap : s - 300 - i * 5, v: 15 },
        ),
      };
    };
    pickups.leaderTakes = 6;
    expect(cupsKeptFrom(leads(900, 100), track, 0)).toBe(true);
    expect(cupsKeptFrom(leads(1300, 100), track, 0)).toBe(false);
    Object.assign(pickups, { leaderTakes: 7, leaderClear: 1 });
    expect(cupsKeptFrom(leads(900, 100), track, 0)).toBe(true);
    expect(cupsKeptFrom(leads(1300, 100), track, 0)).toBe(false);
    expect(cupsKeptFrom(leads(1300, 6), track, 0)).toBe(true);
  });
});

describe('how a cup is shown: never hidden', () => {
  const cup = createRace(track).pickups[0]!;
  const respawn = GAME.pickups.respawn;

  it('on the road it is solid, or a ghost when the rule keeps it from the player', () => {
    expect(cupShown(cup, 30, false)).toEqual({ kind: 'solid', back: 30 });
    expect(cupShown(cup, 30, true)).toEqual({ kind: 'ghost', back: 30 });
  });

  it('taken, it is an outline that fills over the respawn time, whoever it will be for', () => {
    const taken = { ...cup, taken: true, readyAt: 50 + respawn };
    expect(cupShown(taken, 50, false)).toEqual({ kind: 'respawning', progress: 0 });
    expect(cupShown(taken, 50 + respawn / 2, true)).toEqual({ kind: 'respawning', progress: 0.5 });
    expect(cupShown(taken, 50 + respawn, false)).toEqual({ kind: 'respawning', progress: 1 });
    // Never outside 0 to 1, whatever the clock says.
    expect(cupShown(taken, 40, false)).toEqual({ kind: 'respawning', progress: 0 });
    expect(cupShown(taken, 99, false)).toEqual({ kind: 'respawning', progress: 1 });
  });

  it('follows the respawn time in force', () => {
    pickups.respawn = 2;
    expect(cupShown({ ...cup, taken: true, readyAt: 52 }, 51, false)).toEqual({
      kind: 'respawning',
      progress: 0.5,
    });
  });

  it('back on the road it says how long ago, so the picture can ease it in: outline, then ghost or solid', () => {
    const back = { ...cup, taken: false, readyAt: 54 };
    expect(cupShown(back, 54.1, true)).toEqual({ kind: 'ghost', back: expect.closeTo(0.1, 9) });
    expect(cupShown(back, 54.1, false)).toEqual({ kind: 'solid', back: expect.closeTo(0.1, 9) });
  });

  it('is what a real race shows: the step a cup is taken it turns to an outline, and it is back on time', () => {
    let race = atCup(40);
    const kinds: string[] = [];
    for (let i = 0; i < 60 * (respawn + 1); i++) {
      race = stepRace(race, { steer: 0, action: false }, track);
      const kind = cupShown(race.pickups[0]!, race.time, false).kind;
      if (kinds.at(-1) !== kind) kinds.push(kind);
    }
    expect(kinds).toEqual(['solid', 'respawning', 'solid']);
  });
});
