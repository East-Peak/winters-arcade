import { describe, expect, it } from 'vitest';
import type { Race } from '../game/types';
import {
  createBodyController,
  type BodyMode,
  type BodyPaint,
  type BodyPorts,
} from './bodyController';
import { FEEL } from './bodyFeel';

const FRAME = 1000 / 60;

function race(legs: number, time: number, over: { held?: boolean } = {}): Race {
  return {
    phase: 'racing',
    time,
    events: [],
    riders: [
      {
        s: 100,
        pushing: false,
        effort: { legs, matches: 3, attackTimeLeft: 0, stack: 0 },
        penalty: { holdTimeLeft: over.held ? 5 : 0 },
      },
    ],
  } as unknown as Race;
}

function setup(extra: Partial<BodyPorts> = {}) {
  const paints: BodyPaint[] = [];
  const sounds: string[] = [];
  let now = 0;
  let time = 0;
  const ports: BodyPorts = {
    paint: (p) => paints.push(p),
    floor: 0.03,
    compact: false,
    padAt: () => false,
    emptySound: 'engine',
    audio: { heartbeat: () => undefined, hush: () => undefined, event: (n) => void sounds.push(n) },
    ...extra,
  };
  const body = createBodyController(ports);
  /** One sim step at these Legs with push held or not. */
  const step = (legs: number, push: boolean, over: { held?: boolean } = {}) => {
    const before = race(legs, time, over);
    time += 1 / 60;
    body.step(before, race(legs, time, over), push);
  };
  const frames = (n: number, mode: BodyMode = 'racing') => {
    for (let i = 0; i < n; i++) {
      now += FRAME;
      body.frame(now, mode);
    }
  };
  /** Sim steps and frames together for `s` seconds at fixed Legs and push. */
  const run = (s: number, legs: number, push: boolean) => {
    for (let i = 0; i < s * 60; i++) {
      step(legs, push);
      if (i % 1 === 0) frames(1);
    }
  };
  return { body, step, frames, run, sounds, paints, last: () => paints[paints.length - 1]! };
}

describe('the press at empty', () => {
  it('answers a fresh press with the chosen sound, once', () => {
    const t = setup();
    t.run(1, 0, false);
    t.step(0, true);
    expect(t.sounds).toEqual(['engine']);
    t.step(0, true);
    t.step(0, true);
    expect(t.sounds).toEqual(['engine']);
  });

  it('answers a press on the dregs too: Legs climb off the floor the moment you let go', () => {
    // In play Legs never sit at the floor: a tenth of a second of coasting lifts them over it,
    // so a press "at empty" always found a sliver to push with and the answer never came.
    const t = setup();
    t.run(1, 0.05, false);
    t.step(0.05, true);
    expect(t.sounds).toEqual(['engine']);
  });

  it('says nothing when there are Legs worth pushing with', () => {
    const t = setup();
    t.run(1, FEEL.emptyPressBelow + 0.02, false);
    t.step(FEEL.emptyPressBelow + 0.02, true);
    expect(t.sounds).toEqual([]);
  });

  it('plays the quack when the quack is chosen', () => {
    const t = setup({ emptySound: 'quack' });
    t.run(1, 0, false);
    t.step(0, true);
    expect(t.sounds).toEqual(['quack']);
  });

  it('sputters once when push is held through the moment Legs run out (with the snap)', () => {
    // Stuart, 2026-11-28: holding push all the way down got the red snap but no sound.
    const t = setup();
    t.step(0.5, true);
    for (const legs of [0.2, 0.1, 0.05, 0.02, 0, 0]) {
      t.step(legs, true);
      t.frames(1);
    }
    expect(t.sounds).toEqual(['engine']);
    // A press straight after is the same moment, not a second answer.
    t.step(0, false);
    t.step(0, true);
    expect(t.sounds).toEqual(['engine']);
  });

  it('sputters once, not on every flicker at the floor, while push stays held', () => {
    const t = setup();
    t.step(0.5, true);
    for (let i = 0; i < 300; i++) {
      t.step(i % 6 < 3 ? 0.02 : 0.045, true);
      t.frames(1);
    }
    expect(t.sounds).toEqual(['engine']);
  });

  it('is silent while Legs can push, and while the ref has the rider', () => {
    const t = setup();
    t.run(1, 0.5, false);
    t.step(0.5, true);
    expect(t.sounds).toEqual([]);
    t.run(1, 0, false);
    t.step(0, true, { held: true });
    expect(t.sounds).toEqual([]);
  });

  it('is at most once a second even with a mashing thumb', () => {
    const t = setup();
    for (let i = 0; i < 180; i++) t.step(0, i % 2 === 0);
    // Three seconds of mashing: one a second at most.
    expect(t.sounds.length).toBeLessThanOrEqual(3);
    expect(t.sounds.length).toBeGreaterThanOrEqual(2);
  });

  it('works with no audio at all', () => {
    const t = setup({ audio: undefined });
    t.run(1, 0, false);
    expect(() => t.step(0, true)).not.toThrow();
  });
});

describe('the press at empty is seen: one cold swell, in no other color', () => {
  it('rises once and falls, at most the swell bound, and is gone after half a second or so', () => {
    const t = setup();
    t.run(1, 0, false);
    expect(t.last().cold).toBe(0);
    t.paints.length = 0;
    t.step(0, true);
    t.frames(90);
    const cold = t.paints.map((p) => p.cold);
    expect(Math.max(...cold)).toBeGreaterThan(0.05);
    expect(Math.max(...cold)).toBeLessThanOrEqual(FEEL.swellMax + 1e-9);
    // One bump: rises then falls, never twice.
    let peaks = 0;
    for (let i = 1; i < cold.length - 1; i++)
      if (cold[i]! > cold[i - 1]! && cold[i]! >= cold[i + 1]!) peaks += 1;
    expect(peaks).toBe(1);
    expect(cold[cold.length - 1]).toBe(0);
  });

  it('does not touch the red swell or the glow', () => {
    const t = setup();
    t.run(1, 0, false);
    t.paints.length = 0;
    t.step(0, true);
    t.frames(60);
    expect(Math.max(...t.paints.map((p) => p.swell))).toBe(0);
    expect(Math.max(...t.paints.map((p) => p.glow))).toBe(0);
  });

  it('a second press within the second makes no second swell', () => {
    const t = setup();
    t.run(1, 0, false);
    t.step(0, true);
    t.frames(5);
    t.step(0, false);
    t.step(0, true);
    t.frames(60);
    let rises = 0;
    const cold = t.paints.map((p) => p.cold);
    for (let i = 1; i < cold.length; i++) if (cold[i - 1] === 0 && cold[i]! > 0) rises += 1;
    expect(rises).toBe(1);
  });
});
