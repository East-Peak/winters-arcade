import { describe, expect, it } from 'vitest';
import { loadTrack, type Track } from '../../track';
import type { Allocation, Role } from '../allocation';
import { scene, type Spot } from '../testScene';
import type { Brain, Race } from '../types';
import { think } from '.';

/*
 * Astra code review, finding 1: what a job remembers (a bridge's one boost, a block's hold and lane) is the
 * job's, and is forgotten when the rider is given a new one. What is shared (the wheel it sits behind, what it
 * knows about a prime) is kept.
 */

const full = loadTrack('winters');
const track: Track = { ...full, samples: full.samples.map((s) => ({ ...s, curvature: 0 })) };
const ME = 4;

const allocation = (tick: number, role: Role): Allocation => ({
  tick,
  roles: [0, 1, 2, 3, 4, 5].map((i) => (i === ME ? role : 'ride')),
  since: [0, 0, 0, 0, 0, 0],
  rest: [0, 0, 0, 0, 0, 0],
  passed: [0, 0, 0, 0, 0, 0],
  sitUp: -1,
  bunchS: -1,
  members: [false, true, false, false, false, false],
});

function race(brain: Brain, tick: number, role: Role, me: Partial<Spot> = {}): Race {
  const spots: Spot[] = [
    { s: 900, d: 1.8, v: 20 },
    { s: 1200, d: 1.3, v: 20 },
    { s: 1000, d: 1.2, v: 20 },
    { s: 1000, d: 2.4, v: 20 },
    { s: 1020, d: 1.8, v: 20, matches: 3, ...me },
    { s: 960, d: 1.9, v: 20 },
  ];
  const r = scene(spots, [], track);
  return {
    ...r,
    move: {
      tick,
      move: { riders: ['diesel'], since: 2, gap: 4, trend: 0, streak: {} },
      ended: null,
    },
    allocation: allocation(tick, role),
    riders: r.riders.map((x, i) => (i === ME ? { ...x, brain } : x)),
  };
}

describe('a new job starts with nothing remembered of the last', () => {
  it('a second bridge lights its opening boost again', () => {
    const afterOne: Brain = { intent: 'ride', memory: { tac: 5, bridged: 1 } };
    const { control, brain } = think(ME, race(afterOne, 20, 'bridge'), track);
    expect(brain.intent).toBe('bridge');
    expect(control).toMatchObject({ action: true, opportunistic: true, push: true });
    expect(brain.memory.bridged).toBe(1);
  });

  it('a returning blocker comes through to the front and does not ease behind the field', () => {
    const afterOne: Brain = { intent: 'ride', memory: { tac: 5, hold: 1, lane: 1.4 } };
    const behind = race(afterOne, 20, 'block', { s: 990 });
    const { control, brain } = think(ME, behind, track);
    expect(brain.intent).toBe('block');
    expect(control.push).toBe(true);
    expect(control.ease).toBeFalsy();
    expect(brain.memory.hold).toBeUndefined();
    expect(brain.memory.lane).toBeUndefined();
  });

  it('keeps what is shared: the wheel it sits behind, and what it knows about a prime', () => {
    const shared: Brain = {
      intent: 'ride',
      memory: {
        tac: 5,
        bridged: 1,
        hold: 1,
        lane: 1.4,
        wheel: 2,
        since: 7,
        primeAt: 1200,
        primeSprint: 1,
      },
    };
    const { brain } = think(ME, race(shared, 20, 'chase'), track);
    expect(brain.memory).toMatchObject({ wheel: 2, since: 7, primeAt: 1200, primeSprint: 1 });
    expect(brain.memory.bridged).toBeUndefined();
    expect(brain.memory.hold).toBeUndefined();
    expect(brain.memory.lane).toBeUndefined();
  });

  it('a job that goes on from tick to tick keeps its own memory (the hold and the lane stay)', () => {
    const holding: Brain = { intent: 'block', memory: { tac: 5, hold: 1, lane: 1.4 } };
    const { brain } = think(ME, race(holding, 20, 'block'), track);
    expect(brain.memory.hold).toBe(1);
    expect(brain.memory.lane).toBe(1.4);
  });

  it('a rider that hands itself back to riding (Legs at the floor) forgets the job too', () => {
    const spent: Brain = { intent: 'chase', memory: { tac: 5, bridged: 1 } };
    const r = race(spent, 5, 'chase');
    const tired = {
      ...r,
      riders: r.riders.map((x, i) =>
        i === ME
          ? {
              ...x,
              effort: { ...x.effort, legs: 0.1 },
              profile: {
                ...x.profile,
                tactics: { care: 3, willing: 1, bridges: false, pull: 8, floor: 0.5 },
              },
            }
          : x,
      ),
    };
    const { brain } = think(ME, tired, track);
    expect(brain.intent).toBe('ride');
    expect(brain.memory.bridged).toBeUndefined();
  });
});
