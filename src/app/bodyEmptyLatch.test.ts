import { describe, expect, it } from 'vitest';
import type { Race } from '../game/types';
import { createBodyController, type BodyPaint } from './bodyController';
import { FEEL, newBody, stepBody, type BodyInput } from './bodyFeel';

const calm: BodyInput = {
  legs: 0.2,
  floor: 0.03,
  burning: false,
  stack: 0,
  pad: false,
  held: false,
};

describe('an empty entry latched between two frames', () => {
  it('the model snaps on the latch alone, though the frame sees Legs above the floor', () => {
    const settled = stepBody(newBody(), calm, 0.016).state;
    const result = stepBody(settled, { ...calm, legs: 0.045, emptyEntered: true }, 0.016);
    expect(result.snapped).toBe(true);
    expect(result.state.blown).toBe(1);
  });

  it('keeps the re-arm rule: a latch while the episode is still running does nothing', () => {
    const settled = stepBody(newBody(), calm, 0.016).state;
    const first = stepBody(settled, { ...calm, legs: 0.045, emptyEntered: true }, 0.016).state;
    const again = stepBody(first, { ...calm, legs: 0.045, emptyEntered: true }, 0.016);
    expect(again.snapped).toBe(false);
  });
});

function race(legs: number, time: number): Race {
  return {
    phase: 'racing',
    time,
    events: [],
    riders: [
      {
        s: 100,
        pushing: true,
        effort: { legs, matches: 3, attackTimeLeft: 0, stack: 0 },
        penalty: { holdTimeLeft: 0 },
      },
    ],
  } as unknown as Race;
}

describe('at 30 frames a second the snap is not lost between paints', () => {
  it('Legs dip to the floor on one sim step and are back over it on the next: the snap still shows', () => {
    const paints: BodyPaint[] = [];
    const body = createBodyController({
      paint: (p) => paints.push(p),
      floor: 0.03,
      compact: false,
      padAt: () => false,
    });
    let time = 0;
    let now = 0;
    const sim = (legs: number) => {
      const before = race(legs, time);
      time += 1 / 60;
      body.step(before, race(legs, time), true);
    };
    // Settle at 20% for a while, two sim steps per paint.
    for (let i = 0; i < 60; i++) {
      sim(0.2);
      sim(0.2);
      now += 1000 / 30;
      body.frame(now, 'racing');
    }
    // The measured case: 0.031 -> 0.02975 -> 0.030333 across two ticks, between two paints.
    sim(0.02975);
    sim(0.030333);
    now += 1000 / 30;
    body.frame(now, 'racing');
    now += 1000 / 30;
    body.frame(now, 'racing');
    expect(Math.max(...paints.slice(-2).map((p) => p.tunnel))).toBeGreaterThan(FEEL.tunnelMax);
  });
});
