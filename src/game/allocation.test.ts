import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import {
  allocate,
  LEGS_MARGIN,
  MAX_CHASERS,
  MIN_CYCLE,
  BLOCK_MAX,
  BLOCK_PASSED,
  BRIDGE_MAX,
  BRIDGE_RANGE,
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
  matches: Partial<Record<Id, number>> = {},
  at: Partial<Record<Id, number>> = {},
  holding: readonly Id[] = [],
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
      s: at[id] ?? r.s,
      effort: { ...r.effort, legs: legs[id] ?? 1, matches: matches[id] ?? 3 },
      brain: {
        ...r.brain,
        intent: intents[id] ?? 'ride',
        memory: holding.includes(id) ? { hold: 1 } : {},
      },
    };
  });
}

const moveOf = (ids: readonly Id[], gap = 5): MoveState => ({
  tick: 10,
  move: { riders: [...ids], since: 3, gap, trend: 0, streak: {} },
  ended: null,
});

const KEY = 1234;
const bridging = (a: Allocation): Id[] => IDS.filter((_, i) => a.roles[i] === 'bridge');
const blocking = (a: Allocation): Id[] => IDS.filter((_, i) => a.roles[i] === 'block');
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
    // the rookie was eligible and willing, and did not go (the Limpet, the Diesel's ally, blocks)
    expect(a.roles[5]).toBe('ride');
    expect(a.roles[4]).toBe('block');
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
    passed: [0, 0, 0, 0, 0, 0],
    sitUp: -1,
    bunchS: -1,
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

  it('lets the chaser go the moment the move is over: forced, and no six-second rest (only the ten-second spacing)', () => {
    const a = allocate(working, on, NO_MOVE, KEY, 13);
    expect(roles(a)).toEqual(['ride', 'ride', 'ride', 'ride', 'ride', 'ride']);
    expect(a.rest[2]).toBe(5 + MIN_CYCLE);
  });

  it('lets the chaser go the moment its ally is in the move: forced, no rest', () => {
    const a = allocate(working, on, moveOf(['diesel', 'rookie']), KEY, 13);
    expect(a.roles[2]).not.toBe('chase');
    expect(a.rest[2]).toBe(5 + MIN_CYCLE);
  });

  it('notices a chaser that stopped itself at its Legs floor, and makes it rest before it is sent again', () => {
    const spent = riders({ feather: { pull: 10 } }, { feather: 0.3 }, { feather: 'ride' });
    const a = allocate(working, spent, moveOf(['diesel']), KEY, 13);
    expect(a.roles[2]).toBe('ride');
    expect(a.rest[2]).toBe(13 + REST_SECONDS);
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

describe('who bridges', () => {
  const jumper = { bridges: true };

  it('a rider who bridges, with two boosts, goes across to a move between two and six seconds up', () => {
    const a = allocate(NO_ALLOCATION, riders({ feather: jumper }), moveOf(['diesel'], 4), KEY, 10);
    expect(bridging(a)).toEqual(['feather']);
    expect(BRIDGE_RANGE).toEqual([2, 6]);
    // and not also chasing: the next two by order do that
    expect(chasing(a)).toEqual(['metronome', 'rookie']);
  });

  it('not with a move that is too close, or too far', () => {
    for (const gap of [1.9, 6.1, 9]) {
      const a = allocate(
        NO_ALLOCATION,
        riders({ feather: jumper }),
        moveOf(['diesel'], gap),
        KEY,
        10,
      );
      expect(bridging(a), `gap ${gap}`).toEqual([]);
    }
  });

  it('not without two boosts, or when it does not bridge, or with an ally in the move', () => {
    const one = riders({ feather: jumper }, {}, {}, { feather: 1 });
    expect(bridging(allocate(NO_ALLOCATION, one, moveOf(['diesel'], 4), KEY, 10))).toEqual([]);
    expect(bridging(allocate(NO_ALLOCATION, riders(), moveOf(['diesel'], 4), KEY, 10))).toEqual([]);
    const ally = riders({ feather: jumper });
    expect(bridging(allocate(NO_ALLOCATION, ally, moveOf(['rookie'], 4), KEY, 10))).toEqual([]);
  });

  it('one rider at a time: the most willing, then roster order', () => {
    const many = riders({ feather: jumper, rookie: { bridges: true, willing: 0.9 } });
    const a = allocate(NO_ALLOCATION, many, moveOf(['diesel'], 4), KEY, 10);
    expect(bridging(a)).toEqual(['feather']);
  });

  it('keeps a bridger going until it has joined, then lets it go; a long failure is given up by choice', () => {
    const working: Allocation = {
      tick: 12,
      roles: ['ride', 'ride', 'bridge', 'ride', 'ride', 'ride'],
      since: [0, 0, 5, 0, 0, 0],
      rest: [0, 0, 0, 0, 0, 0],
      passed: [0, 0, 0, 0, 0, 0],
      sitUp: -1,
      bunchS: -1,
      members: [false, true, false, false, false, false],
    };
    const on = riders({ feather: jumper }, {}, { feather: 'bridge' });
    const stays = allocate(working, on, moveOf(['diesel'], 4), KEY, 13);
    expect(stays.roles[2]).toBe('bridge');
    expect(stays.since[2]).toBe(5);
    const joined = allocate(working, on, moveOf(['diesel', 'feather'], 4), KEY, 13);
    expect(joined.roles[2]).toBe('ride');
    expect(joined.rest[2]).toBe(5 + MIN_CYCLE);
    const failed = allocate(working, on, moveOf(['diesel'], 4), KEY, 5 + BRIDGE_MAX);
    expect(failed.roles[2]).toBe('ride');
    expect(failed.rest[2]).toBe(5 + BRIDGE_MAX + REST_SECONDS);
    const far = allocate(working, on, moveOf(['diesel'], 20), KEY, 13);
    expect(far.roles[2]).toBe('ride');
    expect(far.rest[2]).toBe(13 + REST_SECONDS);
  });
});

describe('who blocks', () => {
  it('only an ally of a rider in the move: the Limpet blocks for the Diesel', () => {
    const a = allocate(NO_ALLOCATION, riders(), moveOf(['diesel']), KEY, 10);
    expect(blocking(a)).toEqual(['limpet']);
    expect(chasing(a)).toEqual(['feather', 'metronome']);
  });

  it('the Metronome blocks for the player’s move', () => {
    expect(blocking(allocate(NO_ALLOCATION, riders(), moveOf(['you']), KEY, 10))).toEqual([
      'metronome',
    ]);
  });

  it('nobody blocks when there is no move, or for a move with no ally of a field rider', () => {
    expect(blocking(allocate(NO_ALLOCATION, riders(), NO_MOVE, KEY, 10))).toEqual([]);
    // the move is a rider whose ally is also in it: nobody in the field is an ally of it
    const both = moveOf(['diesel', 'limpet']);
    expect(blocking(allocate(NO_ALLOCATION, riders(), both, KEY, 10))).toEqual([]);
  });

  it('one blocker at a time: the ally nearest the front', () => {
    const near = riders({}, {}, {}, {}, { rookie: 1100, feather: 1050 });
    // the move is the Limpet and the Diesel... use the two pairs: the move holds metronome-less pairs
    const a = allocate(NO_ALLOCATION, near, moveOf(['diesel', 'metronome']), KEY, 10);
    // allies of the move: the Limpet (of the Diesel) and the player (of the Metronome); the player never works
    expect(blocking(a)).toEqual(['limpet']);
    const two = riders({}, {}, {}, {}, { rookie: 1100, feather: 1050, limpet: 900 });
    const b = allocate(NO_ALLOCATION, two, moveOf(['diesel', 'feather']), KEY, 10);
    // the Limpet (900) and the Rookie (1100) are the allies; the Rookie is nearer the front
    expect(blocking(b)).toEqual(['rookie']);
  });

  it('not inside the last stretch: the limit is where blocking stops', () => {
    const near = riders({}, {}, {}, {}, { limpet: 5500 });
    const a = allocate(NO_ALLOCATION, near, moveOf(['diesel']), KEY, 10, 5385);
    expect(blocking(a)).toEqual([]);
    expect(blocking(allocate(NO_ALLOCATION, near, moveOf(['diesel']), KEY, 10, 6000))).toEqual([
      'limpet',
    ]);
  });

  it('is sent only while someone is working to bring the move back: there is nothing to block otherwise', () => {
    const nobody = riders({
      feather: { willing: 0 },
      metronome: { willing: 0 },
      rookie: { willing: 0 },
    });
    expect(blocking(allocate(NO_ALLOCATION, nobody, moveOf(['diesel']), KEY, 10))).toEqual([]);
    // but a blocker already holding the front stays when the chasers have gone
    const holder: Allocation = {
      tick: 9,
      roles: ['ride', 'ride', 'ride', 'ride', 'block', 'ride'],
      since: [0, 0, 0, 0, 5, 0],
      rest: [0, 0, 0, 0, 0, 0],
      passed: [0, 0, 0, 0, 0, 0],
      sitUp: -1,
      bunchS: -1,
      members: [false, true, false, false, false, false],
    };
    const held = riders({}, {}, { limpet: 'block' }, {}, { limpet: 1000 }, ['limpet']);
    const quiet = { ...nobody[4]!, brain: held[4]!.brain, s: 1000 };
    const still = nobody.map((r, i) => (i === 4 ? quiet : r));
    expect(blocking(allocate(holder, still, moveOf(['diesel']), KEY, 10))).toEqual(['limpet']);
  });

  it('does not use up a chaser’s place', () => {
    const a = allocate(NO_ALLOCATION, riders(), moveOf(['diesel']), KEY, 10);
    expect(blocking(a).length + chasing(a).length).toBe(3);
  });

  const holding: Allocation = {
    tick: 12,
    roles: ['ride', 'ride', 'ride', 'ride', 'block', 'ride'],
    since: [0, 0, 0, 0, 5, 0],
    rest: [0, 0, 0, 0, 0, 0],
    passed: [0, 0, 0, 0, 0, 0],
    sitUp: -1,
    bunchS: -1,
    members: [false, true, false, false, false, false],
  };
  const on = (at: Partial<Record<Id, number>> = {}) =>
    riders({}, {}, { limpet: 'block' }, {}, { limpet: 1000, ...at }, ['limpet']);

  it('keeps its blocker through the hold, and counts the seconds it has been passed', () => {
    const front = allocate(holding, on(), moveOf(['diesel']), KEY, 13);
    expect(front.roles[4]).toBe('block');
    expect(front.passed[4]).toBe(0);
    const passed = allocate(holding, on({ feather: 1010 }), moveOf(['diesel']), KEY, 13);
    expect(passed.roles[4]).toBe('block');
    expect(passed.passed[4]).toBe(1);
    const back = allocate(
      { ...holding, passed: [0, 0, 0, 0, 1, 0] },
      on(),
      moveOf(['diesel']),
      KEY,
      14,
    );
    expect(back.passed[4]).toBe(0);
  });

  it('gives way once it has been passed for more than two seconds, and rests', () => {
    expect(BLOCK_PASSED).toBe(3);
    const was = { ...holding, passed: [0, 0, 0, 0, BLOCK_PASSED - 1, 0] };
    const a = allocate(was, on({ feather: 1010 }), moveOf(['diesel']), KEY, 13);
    expect(a.roles[4]).toBe('ride');
    expect(a.rest[4]).toBe(13 + REST_SECONDS);
  });

  it('is not passed while it is still working its way to the front: only a hold can be passed', () => {
    const approaching = riders({}, {}, { limpet: 'block' }, {}, { limpet: 990, feather: 1010 });
    const was = { ...holding, passed: [0, 0, 0, 0, BLOCK_PASSED - 1, 0] };
    const a = allocate(was, approaching, moveOf(['diesel']), KEY, 13);
    expect(a.roles[4]).toBe('block');
    expect(a.passed[4]).toBe(0);
  });

  it('lets go after its longest hold, by choice', () => {
    const a = allocate(holding, on(), moveOf(['diesel']), KEY, 5 + BLOCK_MAX);
    expect(a.roles[4]).toBe('ride');
    expect(a.rest[4]).toBe(5 + BLOCK_MAX + REST_SECONDS);
  });

  it('lets go at once (no six-second rest) when the move is caught or the ally is no longer in it', () => {
    const caught = allocate(holding, on(), NO_MOVE, KEY, 13);
    expect(caught.roles[4]).toBe('ride');
    expect(caught.rest[4]).toBe(5 + MIN_CYCLE);
    const gone = allocate(holding, on(), moveOf(['feather']), KEY, 13);
    expect(gone.roles[4]).toBe('ride');
    expect(gone.rest[4]).toBe(5 + MIN_CYCLE);
  });

  it('lets go at the limit, with no rest', () => {
    const a = allocate(holding, on({ limpet: 5400 }), moveOf(['diesel']), KEY, 13, 5385);
    expect(a.roles[4]).toBe('ride');
    expect(a.rest[4]).toBe(5 + MIN_CYCLE);
  });
});

describe('no rider enters a job more than six times in a minute', () => {
  const spentFast: Allocation = {
    tick: 12,
    roles: ['ride', 'ride', 'chase', 'ride', 'ride', 'ride'],
    since: [0, 0, 11, 0, 0, 0],
    rest: [0, 0, 0, 0, 0, 0],
    passed: [0, 0, 0, 0, 0, 0],
    sitUp: -1,
    bunchS: -1,
    members: [false, true, false, false, false, false],
  };

  it('a rider that empties itself a second after it started rests until ten seconds after it entered', () => {
    expect(MIN_CYCLE).toBe(10);
    const spent = riders({}, { feather: 0.3 }, { feather: 'ride' });
    const a = allocate(spentFast, spent, moveOf(['diesel']), KEY, 12);
    expect(a.rest[2]).toBe(11 + MIN_CYCLE);
  });

  it('a blocker passed at once gives way, and rests until ten seconds after it entered', () => {
    const fresh: Allocation = {
      ...spentFast,
      roles: ['ride', 'ride', 'ride', 'ride', 'block', 'ride'],
      since: [0, 0, 0, 0, 10, 0],
      passed: [0, 0, 0, 0, BLOCK_PASSED - 1, 0],
      sitUp: -1,
      bunchS: -1,
    };
    const passed = riders({}, {}, { limpet: 'block' }, {}, { limpet: 1000, feather: 1010 }, [
      'limpet',
    ]);
    const a = allocate(fresh, passed, moveOf(['diesel']), KEY, 12);
    expect(a.roles[4]).toBe('ride');
    expect(a.rest[4]).toBe(10 + MIN_CYCLE);
  });

  it('over a long chase and block, no rider is given a job more than six times in any minute', () => {
    let a: Allocation = NO_ALLOCATION;
    const entries: number[][] = [[], [], [], [], [], []];
    const all = riders();
    for (let tick = 1; tick < 600; tick++) {
      // riders take their jobs as the intents would, and tire at their floors now and then
      const taken = all.map((r, i) => ({
        ...r,
        brain: { ...r.brain, intent: a.roles[i] ?? 'ride' },
        effort: { ...r.effort, legs: tick % 7 === i ? 0.3 : 1 },
      }));
      const next = allocate(a, taken, moveOf(['diesel']), KEY, tick);
      next.roles.forEach((role, i) => {
        if (role !== 'ride' && (a.roles[i] ?? 'ride') === 'ride') entries[i]?.push(tick);
      });
      a = next;
    }
    for (const at of entries) {
      at.forEach((t, k) => {
        expect(at.slice(0, k + 1).filter((u) => u > t - 60).length).toBeLessThanOrEqual(6);
      });
    }
    expect(entries.flat().length).toBeGreaterThan(20);
  });
});

describe('the field that sits up (ruling 18)', () => {
  const quiet = (at: Partial<Record<Id, number>> = {}, intents: Partial<Record<Id, string>> = {}) =>
    riders(
      {
        diesel: { willing: 0 },
        feather: { willing: 0 },
        metronome: { willing: 0 },
        limpet: { willing: 0 },
        rookie: { willing: 0 },
      },
      {},
      intents,
      {},
      { feather: 1010, ...at },
    );
  const sitUp = (a: Allocation): number => a.sitUp;

  it('names the front rider of the field while a move is live and nobody is chasing or bridging', () => {
    const a = allocate(NO_ALLOCATION, quiet(), moveOf(['diesel']), KEY, 10);
    expect(chasing(a)).toEqual([]);
    expect(sitUp(a)).toBe(2);
  });

  it('is nobody when there is no move', () => {
    expect(sitUp(allocate(NO_ALLOCATION, quiet(), NO_MOVE, KEY, 10))).toBe(-1);
  });

  it('ends the tick a chaser or a bridger is sent', () => {
    const a = allocate(
      NO_ALLOCATION,
      riders({}, {}, {}, {}, { feather: 1010 }),
      moveOf(['diesel']),
      KEY,
      10,
    );
    expect(chasing(a).length).toBeGreaterThan(0);
    expect(sitUp(a)).toBe(-1);
  });

  it('is never the player, who has the controls: a player at the front means nobody eases', () => {
    expect(sitUp(allocate(NO_ALLOCATION, quiet({ you: 1020 }), moveOf(['diesel']), KEY, 10))).toBe(
      -1,
    );
  });

  it('is nobody when the front of the field is a blocker: the block does the easing', () => {
    const holder: Allocation = {
      tick: 9,
      roles: ['ride', 'ride', 'ride', 'ride', 'block', 'ride'],
      since: [0, 0, 0, 0, 5, 0],
      rest: [0, 0, 0, 0, 0, 0],
      passed: [0, 0, 0, 0, 0, 0],
      sitUp: -1,
      bunchS: -1,
      members: [false, true, false, false, false, false],
    };
    const r = riders({}, {}, { limpet: 'block' }, {}, { limpet: 1020, feather: 1010 }, ['limpet']);
    const a = allocate(holder, r, moveOf(['diesel']), KEY, 10);
    expect(a.roles[4]).toBe('block');
    expect(sitUp(a)).toBe(-1);
  });

  it('does not apply inside the last 600 m', () => {
    const a = allocate(NO_ALLOCATION, quiet({ feather: 5400 }), moveOf(['diesel']), KEY, 10, 5385);
    expect(sitUp(a)).toBe(-1);
  });

  it('skips a rider who has finished, and a member of the move', () => {
    const r = quiet({ diesel: 1500 });
    expect(sitUp(allocate(NO_ALLOCATION, r, moveOf(['diesel']), KEY, 10))).toBe(2);
  });
});

describe('a forced change of job honors the spacing (Astra review, finding 4)', () => {
  const chaser = (since: number): Allocation => ({
    tick: since + 1,
    roles: ['ride', 'ride', 'chase', 'ride', 'ride', 'ride'],
    since: [0, 0, since, 0, 0, 0],
    rest: [0, 0, 0, 0, 0, 0],
    passed: [0, 0, 0, 0, 0, 0],
    sitUp: -1,
    bunchS: -1,
    members: [false, true, false, false, false, false],
  });

  it('a chase begun at tick 10 does not become a block at tick 11 when an ally joins the move', () => {
    const r = riders({}, {}, { feather: 'chase' });
    const a = allocate(chaser(10), r, moveOf(['diesel', 'rookie']), KEY, 11);
    expect(a.roles[2]).toBe('ride');
    expect(a.rest[2]).toBe(10 + MIN_CYCLE);
    expect(a.roles[2] === 'block' && (a.rest[2] ?? 0) > 11).toBe(false);
  });

  it('a block does not become a chase in the tick its ally leaves the move', () => {
    const holder: Allocation = {
      ...chaser(10),
      roles: ['ride', 'ride', 'ride', 'ride', 'block', 'ride'],
      since: [0, 0, 0, 0, 10, 0],
    };
    const r = riders({}, {}, { limpet: 'block' }, {}, { limpet: 1000 }, ['limpet']);
    // the Diesel is no longer in the move: the Limpet is no one's ally in it and could chase
    const a = allocate(holder, r, moveOf(['feather']), KEY, 11);
    expect(a.roles[4]).toBe('ride');
    expect(a.rest[4]).toBe(10 + MIN_CYCLE);
  });

  it('over a long run no rider ever changes from one working job straight to another', () => {
    let a: Allocation = NO_ALLOCATION;
    const all = riders();
    for (let tick = 1; tick < 800; tick++) {
      const taken = all.map((r, i) => ({
        ...r,
        brain: { ...r.brain, intent: a.roles[i] ?? 'ride' },
        effort: { ...r.effort, legs: tick % 9 === i ? 0.3 : 1 },
      }));
      // the move's members change every few seconds, so allies join and leave
      const ids = tick % 14 < 5 ? ['diesel'] : tick % 14 < 9 ? ['diesel', 'rookie'] : ['feather'];
      const next = allocate(a, taken, moveOf(ids as Id[]), KEY, tick);
      next.roles.forEach((role, i) => {
        const was = a.roles[i] ?? 'ride';
        expect(role !== 'ride' && was !== 'ride' && role !== was, `tick ${tick} rider ${i}`).toBe(
          false,
        );
      });
      a = next;
    }
  });
});
