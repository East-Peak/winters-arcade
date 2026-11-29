import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import {
  allocate,
  LEGS_MARGIN,
  MAX_CHASERS,
  NO_ALLOCATION,
  REST_SECONDS,
  type Allocation,
} from './allocation';
import { drawAt } from './chance';
import type { MoveState } from './move';
import { NO_MOVE } from './move';
import type { Tactics } from './roster';
import { scene } from './testScene';
import type { Rider } from './types';

const track = loadTrack('winters');
const IDS = ['you', 'diesel', 'feather', 'metronome', 'limpet', 'rookie'] as const;
type Id = (typeof IDS)[number];

const WILLING: Tactics = { care: 1.5, willing: 1, bridges: false, pull: 10, floor: 0.4 };

/** Six riders (positions do not matter to the allocation); `tactics` and `legs` per rider id. */
function riders(
  tactics: Partial<Record<Id, Partial<Tactics>>> = {},
  legs: Partial<Record<Id, number>> = {},
  intents: Partial<Record<Id, string>> = {},
): Rider[] {
  const race = scene(
    IDS.map((id, i) => ({
      s: 1000 - i * 5,
      d: 1.8,
      v: 20,
      ...(id === 'you' ? {} : { profile: { tactics: { ...WILLING, ...tactics[id] } } }),
    })),
    [],
    track,
  );
  return race.riders.map((r, i) => {
    const id = IDS[i] as Id;
    return {
      ...r,
      effort: { ...r.effort, legs: legs[id] ?? 1 },
      brain: { ...r.brain, intent: intents[id] ?? 'ride' },
    };
  });
}

const moveOf = (ids: readonly Id[], gap = 5): MoveState => ({
  tick: 10,
  move: { riders: [...ids], since: 3, gap, trend: 0, streak: {} },
  ended: null,
});

const KEY = 1234;
const roles = (a: Allocation): string[] => [...a.roles];
const chasing = (a: Allocation): Id[] => IDS.filter((_, i) => a.roles[i] === 'chase');

describe('the allocation, once a tick', () => {
  it('has nobody working while there is no move', () => {
    const a = allocate(NO_ALLOCATION, riders(), NO_MOVE, KEY, 10);
    expect(roles(a)).toEqual(['ride', 'ride', 'ride', 'ride', 'ride', 'ride']);
    expect(a.members).toEqual([false, false, false, false, false, false]);
    expect(a.tick).toBe(10);
  });

  it('puts the field to work when a move is up the road: the first two by roster order', () => {
    const a = allocate(NO_ALLOCATION, riders(), moveOf(['diesel']), KEY, 10);
    expect(a.members).toEqual([false, true, false, false, false, false]);
    expect(chasing(a)).toEqual(['feather', 'metronome']);
    expect(MAX_CHASERS).toBe(2);
  });

  it('never gives the player a job, and never works a rider who is in the move', () => {
    const a = allocate(NO_ALLOCATION, riders(), moveOf(['diesel', 'rookie']), KEY, 10);
    expect(a.roles[0]).toBe('ride');
    expect(a.roles[1]).toBe('ride');
    expect(a.roles[5]).toBe('ride');
  });

  it('has a third eligible rider hesitate: at most two work at once', () => {
    const a = allocate(NO_ALLOCATION, riders(), moveOf(['diesel']), KEY, 10);
    expect(chasing(a)).toHaveLength(2);
    // limpet and rookie were eligible and willing, and did not go
    expect(a.roles[4]).toBe('ride');
    expect(a.roles[5]).toBe('ride');
  });

  it('breaks ties by roster order, and lets the more willing go first', () => {
    const a = allocate(
      NO_ALLOCATION,
      riders({ diesel: { willing: 0.99 }, feather: { willing: 0.99 } }),
      moveOf(['you']),
      KEY,
      10,
    );
    // limpet and rookie are the willingest (1); then roster order: limpet (4) before rookie (5)
    expect(chasing(a)).toEqual(['limpet', 'rookie']);
  });
});

describe('who will not work', () => {
  it('allies do not chase allies: the Diesel stays out of a move the Limpet is in', () => {
    const a = allocate(NO_ALLOCATION, riders(), moveOf(['limpet']), KEY, 10);
    expect(chasing(a)).not.toContain('diesel');
    expect(chasing(a)).toEqual(['feather', 'metronome']);
  });

  it('the player’s move is the Metronome’s ally: it does not chase the player', () => {
    const a = allocate(NO_ALLOCATION, riders(), moveOf(['you']), KEY, 10);
    expect(chasing(a)).not.toContain('metronome');
  });

  it('when every pair has a rider in the move, nobody chases: that move has gone', () => {
    const a = allocate(NO_ALLOCATION, riders(), moveOf(['you', 'diesel', 'feather']), KEY, 10);
    expect(chasing(a)).toEqual([]);
  });

  it('a rider whose gap is under its own care does not work', () => {
    const picky = riders({ diesel: { care: 6 }, feather: { care: 6 }, metronome: { care: 6 } });
    const a = allocate(NO_ALLOCATION, picky, moveOf(['limpet'], 4), KEY, 10);
    expect(chasing(a)).toEqual(['rookie']);
  });

  it('a rider short of Legs does not work, by a margin', () => {
    const tired = riders({}, { feather: 0.4 + LEGS_MARGIN - 0.01, metronome: 0.4 + LEGS_MARGIN });
    const a = allocate(NO_ALLOCATION, tired, moveOf(['diesel']), KEY, 10);
    expect(chasing(a)).toEqual(['metronome', 'rookie']);
  });

  it('a rider with no willingness never works; the move stays away', () => {
    const nobody = riders({
      feather: { willing: 0 },
      metronome: { willing: 0 },
      limpet: { willing: 0 },
      rookie: { willing: 0 },
    });
    for (let tick = 10; tick < 200; tick++) {
      expect(chasing(allocate(NO_ALLOCATION, nobody, moveOf(['diesel']), KEY, tick))).toEqual([]);
    }
  });

  it('a rider who has just swung off rests for six seconds', () => {
    const resting: Allocation = { ...NO_ALLOCATION, tick: 9, rest: [0, 0, 16, 0, 0, 0] };
    const rest = (tick: number) =>
      chasing(allocate(resting, riders(), moveOf(['diesel']), KEY, tick));
    expect(rest(10)).toEqual(['metronome', 'rookie']);
    expect(rest(16)).toEqual(['feather', 'metronome']);
    expect(REST_SECONDS).toBe(6);
  });
});

describe('a chase, second by second', () => {
  const working: Allocation = {
    tick: 12,
    roles: ['ride', 'ride', 'chase', 'ride', 'ride', 'ride'],
    since: [0, 0, 5, 0, 0, 0],
    rest: [0, 0, 0, 0, 0, 0],
    members: [false, true, false, false, false, false],
  };
  const on = riders({ feather: { pull: 10 } }, {}, { feather: 'chase' });

  it('keeps a chaser on its pull whatever the draw would say now', () => {
    const shy = riders({ feather: { pull: 10, willing: 0 } }, {}, { feather: 'chase' });
    const a = allocate(working, shy, moveOf(['diesel']), KEY, 13);
    expect(a.roles[2]).toBe('chase');
    expect(a.since[2]).toBe(5);
  });

  it('counts a chaser already working against the two', () => {
    const a = allocate(working, on, moveOf(['diesel']), KEY, 13);
    expect(chasing(a)).toEqual(['feather', 'metronome']);
  });

  it('swings the chaser off at the end of its pull, by choice: six seconds’ rest', () => {
    const a = allocate(working, on, moveOf(['diesel']), KEY, 15);
    expect(a.roles[2]).toBe('ride');
    expect(a.rest[2]).toBe(15 + REST_SECONDS);
    expect(a.since[2]).toBe(15);
  });

  it('lets the chaser go the moment the move is over: forced, no rest', () => {
    const a = allocate(working, on, NO_MOVE, KEY, 13);
    expect(roles(a)).toEqual(['ride', 'ride', 'ride', 'ride', 'ride', 'ride']);
    expect(a.rest[2]).toBe(0);
  });

  it('lets the chaser go the moment its ally is in the move: forced, no rest', () => {
    const a = allocate(working, on, moveOf(['diesel', 'rookie']), KEY, 13);
    expect(a.roles[2]).toBe('ride');
    expect(a.rest[2]).toBe(0);
  });

  it('notices a chaser that stopped itself at its Legs floor, and does not send it straight back', () => {
    const spent = riders({ feather: { pull: 10 } }, { feather: 0.3 }, { feather: 'ride' });
    const a = allocate(working, spent, moveOf(['diesel']), KEY, 13);
    expect(a.roles[2]).toBe('ride');
    expect(a.rest[2]).toBe(0);
    expect(a.since[2]).toBe(13);
  });
});

describe('the chance is a stateless draw', () => {
  const hesitant = riders({
    feather: { willing: 0.5 },
    metronome: { willing: 0 },
    limpet: { willing: 0 },
    rookie: { willing: 0 },
  });

  it('is the same for the same race and tick, and leaves its inputs alone', () => {
    const move = moveOf(['diesel']);
    const frozen = JSON.stringify([hesitant, move]);
    const a = allocate(NO_ALLOCATION, hesitant, move, KEY, 20);
    expect(allocate(NO_ALLOCATION, hesitant, move, KEY, 20)).toEqual(a);
    expect(JSON.stringify([hesitant, move])).toBe(frozen);
  });

  it('is exactly the draw from the race key, the tick and the rider', () => {
    for (let tick = 10; tick < 120; tick++) {
      const a = allocate(NO_ALLOCATION, hesitant, moveOf(['diesel']), KEY, tick);
      expect(a.roles[2] === 'chase', `tick ${tick}`).toBe(drawAt(KEY, tick, 2) < 0.5);
    }
  });

  it('lets a half-willing rider step up in some seconds and hesitate in others', () => {
    let up = 0;
    for (let tick = 10; tick < 210; tick++) {
      if (allocate(NO_ALLOCATION, hesitant, moveOf(['diesel']), KEY, tick).roles[2] === 'chase')
        up++;
    }
    expect(up).toBeGreaterThan(60);
    expect(up).toBeLessThan(140);
  });
});

describe('plain data', () => {
  it('survives JSON unchanged', () => {
    const a = allocate(NO_ALLOCATION, riders(), moveOf(['diesel']), KEY, 10);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
  });
});
