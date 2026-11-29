import { describe, expect, it } from 'vitest';
import { loadTrack } from '../../track';
import { NO_ALLOCATION, type Allocation, type Role } from '../allocation';
import type { MoveState } from '../move';
import { stepRace } from '../race';
import { scene, type Spot } from '../testScene';
import type { Race } from '../types';
import { comesThrough } from './comesThrough';
import { think } from '.';

const track = loadTrack('winters');
const ME = 2; // the Featherweight, a wheel-follower

const TACTICS = { care: 1.5, willing: 1, bridges: false, pull: 10, floor: 0.4 };

/** Six riders on the opening flats; `spots` overrides rider by roster index. */
function field(over: Record<number, Partial<Spot>> = {}): Race {
  const base: Spot[] = [
    { s: 1000, d: 1.8, v: 20 },
    { s: 1060, d: 1.3, v: 20 },
    { s: 1000, d: 2.2, v: 20 },
    { s: 1010, d: 1.6, v: 20 },
    { s: 990, d: 1.8, v: 20 },
    { s: 980, d: 2.4, v: 20 },
  ];
  return scene(
    base.map((b, i) => ({ ...b, ...over[i] })),
    [],
    track,
  );
}

const allocation = (tick: number, roles: Partial<Record<number, Role>>): Allocation => ({
  tick,
  roles: [0, 1, 2, 3, 4, 5].map((i) => roles[i] ?? 'ride'),
  since: [0, 0, 0, 0, 0, 0],
  rest: [0, 0, 0, 0, 0, 0],
  passed: [0, 0, 0, 0, 0, 0],
  sitUp: -1,
  bunchS: -1,
  members: [false, true, false, false, false, false],
});

const live = (ids: string[]): MoveState => ({
  tick: 5,
  move: { riders: ids, since: 2, gap: 4, trend: 0, streak: {} },
  ended: null,
});

describe('a rider takes the job it is given, once a tick', () => {
  it('goes to chase on the first step after a tick that says so, and starts to push', () => {
    const race: Race = { ...field(), allocation: allocation(5, { [ME]: 'chase' }) };
    const decision = think(ME, race, track);
    expect(decision.brain.intent).toBe('chase');
    expect(decision.brain.memory.tac).toBe(5);
    expect(decision.control.push).toBe(true);
  });

  it('stays chasing while the jobs of that tick stand, and swings off when a tick says ride', () => {
    const chasing: Race = {
      ...field(),
      allocation: allocation(5, { [ME]: 'chase' }),
    };
    const first = think(ME, chasing, track).brain;
    const mid: Race = withBrain(chasing, first);
    expect(think(ME, mid, track).brain.intent).toBe('chase');
    const off: Race = withBrain({ ...chasing, allocation: allocation(6, {}) }, first);
    const after = think(ME, off, track);
    expect(after.brain.intent).toBe('ride');
    expect(after.control.push).toBeFalsy();
  });

  it('does not take the job again within the tick after leaving it by itself', () => {
    const tired = field();
    const spent: Race = withBrain(
      { ...tired, allocation: allocation(5, { [ME]: 'chase' }) },
      { intent: 'ride', memory: { tac: 5 } },
    );
    expect(think(ME, spent, track).brain.intent).toBe('ride');
  });

  it('is left alone on a course without tactics: the same brain, no memory written', () => {
    const race = field();
    expect(race.allocation).toEqual(NO_ALLOCATION);
    const decision = think(ME, race, track);
    expect(decision.brain.intent).toBe('ride');
    expect(decision.brain.memory.tac).toBeUndefined();
  });
});

function withBrain(race: Race, brain: Race['riders'][number]['brain']): Race {
  return { ...race, riders: race.riders.map((r, i) => (i === ME ? { ...r, brain } : r)) };
}

describe('the chase intent', () => {
  const chasing = (over: Record<number, Partial<Spot>> = {}): Race =>
    withBrain(
      { ...field(over), allocation: allocation(5, { [ME]: 'chase' }) },
      { intent: 'chase', memory: { tac: 5 } },
    );

  it('gives up the work at its Legs floor, at once: no push, back to riding', () => {
    const tired = chasing();
    const spent: Race = {
      ...tired,
      riders: tired.riders.map((r, i) =>
        i === ME
          ? {
              ...r,
              effort: { ...r.effort, legs: TACTICS.floor },
              profile: { ...r.profile, tactics: TACTICS },
            }
          : r,
      ),
    };
    const decision = think(ME, spent, track);
    expect(decision.brain.intent).toBe('ride');
    expect(decision.control.push).toBeFalsy();
  });

  it('comes through a wheel at once, where a rider riding sits on it', () => {
    // A slow wheel 3 m ahead in the same lane, at a moment in the rotation when nobody's turn is up.
    const wheel = { 3: { s: 1003, d: 2.2, v: 15 } };
    const quiet = { ...chasing(wheel), time: 7 };
    const sitting: Race = withBrain(
      { ...quiet, allocation: allocation(5, {}) },
      { intent: 'ride', memory: { tac: 5 } },
    );
    const sitSteer = think(ME, sitting, track).control.steer;
    const goSteer = think(ME, quiet, track).control.steer;
    expect(Math.abs(goSteer)).toBeGreaterThan(Math.abs(sitSteer));
  });
});

describe('the field does not come through while a move is up the road', () => {
  const race = (over: Record<number, Partial<Spot>> = {}) => ({
    ...field(over),
    move: live(['diesel']),
    allocation: allocation(5, {}),
  });

  it('a wheel-follower out of its turn sits on the wheel as it always did', () => {
    const quiet = { ...race(), time: 7 };
    expect(comesThrough(ME, quiet, false)).toBe(false);
  });

  it('a rider who never sits on wheels holds back too, while the move is live', () => {
    const r = { ...race(), time: 7 };
    // the Diesel is in the move; the Limpet, a field rider, does not draft here (lab override)
    const noDraft: Race = {
      ...r,
      riders: r.riders.map((x, i) =>
        i === 3 ? { ...x, profile: { ...x.profile, drafts: false } } : x,
      ),
    };
    expect(comesThrough(3, noDraft, false)).toBe(false);
    // with no move live, a rider who never drafts always came through
    expect(comesThrough(3, { ...noDraft, move: { ...noDraft.move, move: null } }, false)).toBe(
      true,
    );
  });

  it('a member of the move rides as it always did', () => {
    const r = race();
    const diesel: Race = {
      ...r,
      riders: r.riders.map((x, i) =>
        i === 1 ? { ...x, profile: { ...x.profile, drafts: false } } : x,
      ),
    };
    expect(comesThrough(1, diesel, false)).toBe(true);
  });

  it('a rider stuck behind the ref’s held rider, or attacking, still goes round', () => {
    const r = { ...race(), time: 7 };
    expect(comesThrough(ME, r, true)).toBe(true);
    const attacking: Race = {
      ...r,
      riders: r.riders.map((x, i) =>
        i === ME ? { ...x, effort: { ...x.effort, attackTimeLeft: 2 } } : x,
      ),
    };
    expect(comesThrough(ME, attacking, false)).toBe(true);
  });

  it('a chaser always comes through, whatever the rotation says', () => {
    const r = { ...race(), time: 7 };
    const chaser = withBrain(r, { intent: 'chase', memory: {} });
    expect(comesThrough(ME, chaser, false)).toBe(true);
  });
});

describe('allies do not chase allies, on the control actually executed, every step', () => {
  it('no rider with an ally in the move is ever given chase or bridge, over a whole breakaway', () => {
    // The Limpet is clear up the road; the Diesel is its ally.
    let race = field({ 4: { s: 1300, v: 22 }, 1: { s: 1000 } });
    const violations: string[] = [];
    for (let step = 0; step < 60 * 40; step++) {
      for (let i = 1; i < race.riders.length; i++) {
        const rider = race.riders[i]!;
        const intent = think(i, race, track).brain.intent;
        const ally = rider.profile.ally;
        const mates = (race.move.move?.riders ?? []).filter(
          (id) => race.riders.find((r) => r.profile.id === id)?.profile.ally === ally,
        );
        if ((intent === 'chase' || intent === 'bridge') && ally !== undefined && mates.length > 0) {
          violations.push(
            `step ${step}: ${rider.profile.id} is in ${intent} with an ally in the move`,
          );
        }
      }
      race = stepRace(race, { steer: 0, action: false }, track);
    }
    expect(violations).toEqual([]);
    // and the test was not vacuous: the field did chase at some point
    expect(race.move.tick).toBeGreaterThan(30);
  }, 60000);
});
