import { describe, expect, it } from 'vitest';
import { loadTrack, type Track } from '../../track';
import type { Allocation, Role } from '../allocation';
import { acceleration } from '../dynamics';
import { GAME } from '../config';
import { scene, type Spot } from '../testScene';
import type { Brain, Race, Rider } from '../types';
import { comesThrough } from './comesThrough';
import { createBlockIntent, fieldPace, freeSpeed } from './block';
import { viewOf, type BrainView } from './view';
import { think } from '.';

/*
 * Block (B4 step 5): an ally of the move takes the front of the field and holds it, using only the
 * player's controls. Approach (come through to the front as a chaser would, no slowing), hold (on the
 * front: no push, ease, never below 85% of the field's pace, in the lane the chasers use), release
 * (the allocation hands the job back). No speed ceiling is ever asked for; scripted attacks wait.
 */

const full = loadTrack('winters');
const track: Track = { ...full, samples: full.samples.map((s) => ({ ...s, curvature: 0 })) };
const ME = 4; // the Limpet, the Diesel's ally
const BLOCKER = (memory: Brain['memory'] = {}): Brain => ({
  intent: 'block',
  memory: { tac: 5, ...memory },
});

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

/** The Diesel is the move, 200 m up; the Limpet is the blocker, at `me`; the rest are the field. */
function field(
  me: Partial<Spot> = {},
  brain: Brain = BLOCKER(),
  others: Partial<Record<number, Partial<Spot>>> = {},
): Race {
  const spots: Spot[] = [
    { s: 700, d: 1.8, v: 20 },
    { s: 1200, d: 1.3, v: 20 },
    { s: 1000, d: 1.2, v: 20 },
    { s: 1000, d: 2.4, v: 20 },
    { s: 1020, d: 1.8, v: 20, ...me },
    { s: 960, d: 1.9, v: 20 },
  ];
  const race = scene(
    spots.map((spot, i) => ({ ...spot, ...others[i] })),
    [],
    track,
  );
  return {
    ...race,
    move: {
      tick: 5,
      move: { riders: ['diesel'], since: 2, gap: 8, trend: 0, streak: {} },
      ended: null,
    },
    allocation: allocation({ [ME]: 'block' }),
    riders: race.riders.map((r, i) => (i === ME ? { ...r, brain } : r)),
  };
}

describe('approach: get to the front as a chaser would, no slowing yet', () => {
  const behind = field({ s: 990 }, BLOCKER(), { 2: { s: 1000 } });

  it('pushes while it has the Legs, and does not ease or ask for a ceiling', () => {
    const { control, brain } = think(ME, behind, track);
    expect(control.push).toBe(true);
    expect(control.ease).toBeFalsy();
    expect(control.cap).toBeUndefined();
    expect(brain.memory.hold).toBeUndefined();
  });

  it('comes through every wheel at once', () => {
    expect(comesThrough(ME, { ...behind, time: 7 }, false)).toBe(true);
  });

  it('does not push on empty Legs, and keeps its job', () => {
    const tired: Race = {
      ...behind,
      riders: behind.riders.map((r, i) =>
        i === ME ? { ...r, effort: { ...r.effort, legs: 0.2 } } : r,
      ),
    };
    const { control, brain } = think(ME, tired, track);
    expect(control.push).toBeFalsy();
    expect(brain.intent).toBe('block');
  });
});

describe('hold: on the front, in the lane the chasers use', () => {
  const holding = field({}, BLOCKER(), { 3: { s: 995 } });

  it('takes the hold the first step it has the front, in the middle of the lanes behind it', () => {
    const { brain } = think(ME, holding, track);
    expect(brain.intent).toBe('block');
    expect(brain.memory.hold).toBe(1);
    // the Featherweight (1.2 m) and the Metronome (2.4 m) are within forty metres behind it
    expect(brain.memory.lane).toBeCloseTo(1.8, 6);
  });

  it('with one rider behind it, takes that rider’s lane (it comes round on the other side)', () => {
    const alone = field({}, BLOCKER(), { 3: { s: 900 } });
    expect(think(ME, alone, track).brain.memory.lane).toBeCloseTo(1.2, 6);
  });

  it('does not push, never asks for a ceiling, and eases while it is above the floor', () => {
    const { control } = think(ME, holding, track);
    expect(control.push).toBeFalsy();
    expect(control.cap).toBeUndefined();
    expect(control.ease).toBe(true);
  });

  it('stops easing once it is down to the floor: 85% of the pace the field would ride', () => {
    const view = viewOf(ME, holding, track) as BrainView;
    const ref = fieldPace(view) as number;
    const BLOCK_FLOOR = GAME.block.floor;
    expect(BLOCK_FLOOR).toBe(0.85);
    expect(ref).toBeGreaterThan(5);
    const at = (v: number): Race => ({
      ...holding,
      riders: holding.riders.map((x, i) => (i === ME ? { ...x, v } : x)),
    });
    expect(think(ME, at(BLOCK_FLOOR * ref), track).control.ease).toBeFalsy();
    expect(think(ME, at(BLOCK_FLOOR * ref + 1), track).control.ease).toBe(true);
  });

  it('reads its floor from GAME, so the balance lab can move it', () => {
    const view = viewOf(ME, holding, track) as BrainView;
    const ref = fieldPace(view) as number;
    const at: Race = {
      ...holding,
      riders: holding.riders.map((x, i) => (i === ME ? { ...x, v: 0.9 * ref } : x)),
    };
    const block = GAME.block as { floor: number };
    expect(think(ME, at, track).control.ease).toBe(true);
    block.floor = 0.95;
    try {
      expect(think(ME, at, track).control.ease).toBeFalsy();
    } finally {
      block.floor = 0.85;
    }
  });

  it('holds its lane once taken, whatever moves behind it', () => {
    const held = field({}, BLOCKER({ hold: 1, lane: 1.4 }));
    const { control } = think(ME, held, track);
    // steering toward 1.4 from 1.8: to the left
    expect(control.steer).toBeLessThan(0);
  });

  it('its attacks wait: a scripted attack that is due is not pressed, and a prime sprint never is', () => {
    const due = field({ profile: { attacksAt: [900] } as never });
    const { control } = think(ME, due, track);
    expect(control.action).toBe(false);
    const sprinting = field({}, BLOCKER({ primeAt: 5000, primeSprint: 1 }));
    expect(think(ME, sprinting, track).brain.memory.primeSprint).toBe(1);
  });

  it('after it lets go, the attack that was waiting is pressed', () => {
    const due = field(
      { profile: { attacksAt: [900] } as never },
      { intent: 'ride', memory: { tac: 5 } },
    );
    expect(think(ME, due, track).control.action).toBe(true);
  });
});

describe('the pace it will not go under', () => {
  it('is the speed where a rider of that strength stops accelerating on that road', () => {
    for (const grade of [-0.03, 0, 0.04]) {
      const v = freeSpeed(1.05, grade, 0);
      expect(Math.abs(acceleration(v, grade, 1.05, 0, GAME.dynamics, 0))).toBeLessThan(0.01);
    }
  });

  it('is slower uphill and into a headwind', () => {
    expect(freeSpeed(1, 0.05, 0)).toBeLessThan(freeSpeed(1, 0, 0));
    expect(freeSpeed(1, 0, 4)).toBeLessThan(freeSpeed(1, 0, 0));
  });
});

describe('the block, taken apart (for the lab’s controls)', () => {
  const holding = field({}, BLOCKER(), { 3: { s: 995 } });
  const behind = field({ s: 990 }, BLOCKER(), { 2: { s: 1000 } });
  const run = (options: { ease?: boolean; position?: boolean }, race: Race) => {
    const intent = createBlockIntent(options);
    const view = viewOf(ME, race, track) as BrainView;
    return intent.think(view, (race.riders[ME] as Rider).brain.memory);
  };

  it('whole, it is the intent the game ships', () => {
    const a = run({}, holding);
    const b = think(ME, holding, track);
    expect(a.control).toEqual({ ...b.control });
  });

  it('without easing: it takes the front and the lane, but never eases', () => {
    const t = run({ ease: false }, holding);
    expect(t.control.ease).toBeFalsy();
    expect(t.memory?.hold).toBe(1);
  });

  it('without position: it eases where it is, behind a rider, and never pushes through to the front', () => {
    const t = run({ position: false }, behind);
    expect(t.control.ease).toBe(true);
    expect(t.control.push).toBeFalsy();
    expect(t.memory?.hold).toBe(1);
  });
});
