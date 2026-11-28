import { describe, expect, it } from 'vitest';
import type { Race } from '../game/types';
import { createBodyController, type BodyPaint, type BodyPorts } from './bodyController';

const FRAME = 1000 / 60;
/** The pad stands between 500 and 600 m. */
const onPad = (s: number): boolean => s >= 500 && s <= 600;

interface Slice {
  s: number;
  stack: number;
  burning?: boolean;
  attack?: boolean;
}

/** Just enough of a race for the controller: the player's place, boosts alight and events. */
function race({ s, stack, burning = stack > 0, attack = false }: Slice): Race {
  return {
    phase: 'racing',
    time: 0,
    events: attack ? [{ type: 'attack', rider: 0 }] : [],
    riders: [
      {
        s,
        pushing: false,
        effort: { legs: 1, matches: 3, attackTimeLeft: burning ? 2 : 0, stack },
        penalty: { holdTimeLeft: 0 },
      },
    ],
  } as unknown as Race;
}

function setup(over: Partial<BodyPorts> = {}) {
  const paints: BodyPaint[] = [];
  const ports: BodyPorts = {
    paint: (p) => paints.push(p),
    floor: 0.03,
    compact: false,
    padAt: onPad,
    ...over,
  };
  const body = createBodyController(ports);
  let now = 0;
  let prev = race({ s: 0, stack: 0 });
  let was: Slice = { s: 0, stack: 0 };
  /** One sim step from the last slice to `next`, then enough frames to settle the picture. */
  const go = (next: Slice, frames = 90) => {
    // A step is a sixtieth of a second: the rider was a metre or so back when the boost lit.
    if (next.attack) prev = race({ ...was, s: next.s - 1 });
    const after = race(next);
    was = next;
    body.step(prev, after, false);
    prev = after;
    for (let i = 0; i < frames; i++) {
      now += FRAME;
      body.frame(now, 'racing');
    }
  };
  return { body, go, last: () => paints[paints.length - 1]! };
}

describe('the boost glow', () => {
  it('is none until a boost is alight, stronger for two and three', () => {
    const { go, last } = setup();
    go({ s: 100, stack: 0 });
    expect(last().glow).toBe(0);
    go({ s: 110, stack: 1, attack: true });
    const one = last().glow;
    go({ s: 120, stack: 2, attack: true });
    const two = last().glow;
    go({ s: 130, stack: 3, attack: true });
    const three = last().glow;
    expect(one).toBeGreaterThan(0.3);
    expect(two).toBeGreaterThan(one);
    expect(three).toBeGreaterThan(two);
  });

  it('fades after the burn ends', () => {
    const { go, last } = setup();
    go({ s: 110, stack: 1, attack: true });
    go({ s: 200, stack: 0, burning: false }, 240);
    expect(last().glow).toBeLessThan(0.01);
  });

  it('has speed streaks on a wide screen and none on a phone', () => {
    const wide = setup();
    wide.go({ s: 110, stack: 2, attack: true });
    expect(wide.last().streaks).toBeGreaterThan(0);
    const phone = setup({ compact: true });
    phone.go({ s: 110, stack: 2, attack: true });
    expect(phone.last().glow).toBeGreaterThan(0);
    expect(phone.last().streaks).toBe(0);
  });
});

describe('the pad latch: orange when a boost was lit on a launch pad', () => {
  it('is gold off a pad', () => {
    const { go, last } = setup();
    go({ s: 100, stack: 1, attack: true });
    expect(last().padTone).toBe(false);
  });

  it('is orange when lit on a pad, and stays orange after riding off it', () => {
    const { go, last } = setup();
    go({ s: 550, stack: 1, attack: true });
    expect(last().padTone).toBe(true);
    go({ s: 700, stack: 1 });
    expect(last().padTone).toBe(true);
  });

  it('uses the place before the step: lit just short of a pad is gold', () => {
    const { body, last, go } = setup();
    go({ s: 499, stack: 0, burning: false });
    // The step carries the rider onto the pad as the boost lights: ignition was off it.
    const before = race({ s: 499, stack: 0 });
    body.step(before, race({ s: 501, stack: 1, attack: true }), false);
    body.frame(1e6, 'racing');
    expect(last().padTone).toBe(false);
  });

  it('is not turned orange by riding onto a pad while already boosting', () => {
    const { go, last } = setup();
    go({ s: 400, stack: 1, attack: true });
    go({ s: 550, stack: 1 });
    expect(last().padTone).toBe(false);
  });

  it('a stack with any ignition on a pad is orange until the shared burn ends', () => {
    const { go, last } = setup();
    go({ s: 550, stack: 1, attack: true });
    go({ s: 700, stack: 2, attack: true });
    expect(last().padTone).toBe(true);
    const other = setup();
    other.go({ s: 100, stack: 1, attack: true });
    other.go({ s: 550, stack: 2, attack: true });
    expect(other.last().padTone).toBe(true);
  });

  it('resets when the burn ends: the next boost off a pad is gold again', () => {
    const { go, last } = setup();
    go({ s: 550, stack: 1, attack: true });
    go({ s: 800, stack: 0, burning: false }, 240);
    go({ s: 900, stack: 1, attack: true });
    expect(last().padTone).toBe(false);
  });

  it('resets with a new race', () => {
    const { body, go, last } = setup();
    go({ s: 550, stack: 1, attack: true });
    body.reset();
    go({ s: 100, stack: 1, burning: true });
    expect(last().padTone).toBe(false);
  });
});

describe('the dev pin lights boosts', () => {
  it('?stack=3&pad=1 paints three boosts in the pad orange without any race', () => {
    const { go, last } = setup({ pin: { stack: 3, pad: true } });
    go({ s: 0, stack: 0 });
    expect(last().glow).toBeGreaterThan(0.9);
    expect(last().padTone).toBe(true);
  });
});
