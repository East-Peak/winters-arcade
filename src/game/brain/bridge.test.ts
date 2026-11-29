import { describe, expect, it } from 'vitest';
import { firstOccurrence, loadTrack, type Track } from '../../track';
import type { Allocation, Role } from '../allocation';
import { GAME } from '../config';
import { scene, type Spot } from '../testScene';
import type { Brain, Race } from '../types';
import { think } from '.';

/*
 * Bridge (B4 step 4): one opportunistic boost, then push until on the move's wheel or out of Legs.
 * A scripted attack due on the same step fires and serves as the boost; a prime sprint is not
 * allowed in a bridge, but what the rider remembers about primes is carried through.
 */

const full = loadTrack('winters');
const track: Track = { ...full, samples: full.samples.map((s) => ({ ...s, curvature: 0 })) };
const ME = 2;
const BRIDGE: Brain = { intent: 'bridge', memory: { tac: 5 } };

const allocation = (roles: Partial<Record<number, Role>>): Allocation => ({
  tick: 5,
  roles: [0, 1, 2, 3, 4, 5].map((i) => roles[i] ?? 'ride'),
  since: [0, 0, 0, 0, 0, 0],
  rest: [0, 0, 0, 0, 0, 0],
  passed: [0, 0, 0, 0, 0, 0],
  sitUp: -1,
  bunchS: -1,
  members: [false, true, false, false, false, false],
});

function field(me: Partial<Spot> = {}, brain: Brain = BRIDGE): Race {
  const spots: Spot[] = [
    { s: 1000, d: 1.8, v: 20 },
    { s: 1100, d: 1.3, v: 20 },
    { s: 1000, d: 2.2, v: 20, matches: 3, ...me },
    { s: 1010, d: 1.6, v: 20 },
    { s: 990, d: 1.8, v: 20 },
    { s: 980, d: 2.4, v: 20 },
  ];
  const race = scene(spots, [], track);
  return {
    ...race,
    allocation: allocation({ [ME]: 'bridge' }),
    riders: race.riders.map((r, i) => (i === ME ? { ...r, brain } : r)),
  };
}

describe('the bridge', () => {
  it('lights one boost on its first step, as the rider’s own move, and pushes', () => {
    const decision = think(ME, field(), track);
    expect(decision.control).toMatchObject({ action: true, opportunistic: true, push: true });
    expect(decision.brain.intent).toBe('bridge');
    expect(decision.brain.memory.bridged).toBe(1);
  });

  it('does not light a second: after the one boost it only pushes', () => {
    const lit = field({}, { intent: 'bridge', memory: { tac: 5, bridged: 1 } });
    const decision = think(ME, lit, track);
    expect(decision.control.action).toBe(false);
    expect(decision.control.push).toBe(true);
  });

  it('a scripted attack due on the same step is the one that fires, and it is the bridge’s boost', () => {
    const due = field({ s: 1000, profile: { attacksAt: [900] } });
    const decision = think(ME, due, track);
    expect(decision.control.action).toBe(true);
    expect(decision.control.opportunistic).toBeFalsy();
    expect(decision.brain.memory.bridged).toBe(1);
  });

  it('with no boost to light it just pushes', () => {
    const decision = think(ME, field({ matches: 0 }), track);
    expect(decision.control.action).toBe(false);
    expect(decision.control.push).toBe(true);
  });

  it('gives up at its Legs floor, at once', () => {
    const tired = field();
    const spent: Race = {
      ...tired,
      riders: tired.riders.map((r, i) =>
        i === ME
          ? {
              ...r,
              effort: { ...r.effort, legs: 0.3 },
              profile: {
                ...r.profile,
                tactics: { care: 3, willing: 1, bridges: true, pull: 8, floor: 0.5 },
              },
            }
          : r,
      ),
    };
    const decision = think(ME, spent, track);
    expect(decision.brain.intent).toBe('ride');
    expect(decision.control.push).toBeFalsy();
    expect(decision.control.opportunistic).toBeFalsy();
  });

  it('is not given a prime sprint, and the prime memory it carries is left as it was', () => {
    const line = firstOccurrence(track.course, 'prime').at;
    const bellRung = line - GAME.prime.announce + 5;
    const sprinter = field(
      { s: line - GAME.prime.sprintLead + 2, v: 20, matches: 3 },
      { intent: 'bridge', memory: { tac: 5, bridged: 1, primeAt: line, primeSprint: 1 } },
    );
    // someone ahead has passed the bell, so the prime is announced
    const raced: Race = {
      ...sprinter,
      riders: sprinter.riders.map((r, i) => (i === 1 ? { ...r, s: bellRung + 400 } : r)),
    };
    const decision = think(ME, raced, track);
    expect(decision.control.action).toBe(false);
    expect(decision.brain.memory.primeSprint).toBe(1);
    expect(decision.brain.memory.primeAt).toBe(line);
  });
});
