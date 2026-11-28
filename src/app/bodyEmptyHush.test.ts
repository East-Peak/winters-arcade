import { describe, expect, it } from 'vitest';
import type { Race } from '../game/types';
import { createBodyController, type BodyMode } from './bodyController';

const FRAME = 1000 / 60;

function race(legs: number, time: number): Race {
  return {
    phase: 'racing',
    time,
    events: [],
    riders: [
      {
        s: 100,
        pushing: false,
        effort: { legs, matches: 3, attackTimeLeft: 0, stack: 0 },
        penalty: { holdTimeLeft: 0 },
      },
    ],
  } as unknown as Race;
}

/** A controller that has just answered a press at empty with a sound. */
function pressed() {
  const hushes: string[] = [];
  const body = createBodyController({
    paint: () => undefined,
    floor: 0.03,
    compact: false,
    padAt: () => false,
    audio: {
      heartbeat: () => undefined,
      hush: () => void hushes.push('hush'),
      event: () => undefined,
    },
  });
  let now = 0;
  let time = 0;
  const frames = (n: number, mode: BodyMode = 'racing') => {
    for (let i = 0; i < n; i++) {
      now += FRAME;
      body.frame(now, mode);
    }
  };
  const step = (push: boolean) => {
    const before = race(0, time);
    time += 1 / 60;
    body.step(before, race(0, time), push);
  };
  step(false);
  frames(2);
  step(true);
  frames(2);
  return { body, hushes, frames };
}

describe('the empty-press sound is cancelled at the same boundaries as the heartbeat', () => {
  it('on pause', () => {
    const t = pressed();
    t.body.pause();
    expect(t.hushes).toEqual(['hush']);
  });

  it('on a new race', () => {
    const t = pressed();
    t.body.reset();
    expect(t.hushes).toEqual(['hush']);
  });

  it('at the finish', () => {
    const t = pressed();
    t.frames(1, 'over');
    expect(t.hushes).toEqual(['hush']);
  });

  it('on the title', () => {
    const t = pressed();
    t.frames(1, 'off');
    expect(t.hushes).toEqual(['hush']);
  });

  it('once only: with nothing booked there is nothing to cancel', () => {
    const t = pressed();
    t.body.pause();
    t.body.pause();
    t.body.reset();
    expect(t.hushes).toEqual(['hush']);
  });
});
