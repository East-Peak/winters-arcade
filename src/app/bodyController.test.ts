import { describe, expect, it } from 'vitest';
import type { Race } from '../game/types';
import { FEEL, steadyTunnel } from './bodyFeel';
import {
  bodyModeFor,
  createBodyController,
  parseBodyPin,
  type BodyController,
  type BodyPaint,
  type BodyPorts,
} from './bodyController';

const FRAME = 1000 / 60;

/** Just enough of a race for the controller: the player's effort, place and phase. */
function raceAt(
  legs: number,
  over: Partial<{ phase: string; s: number; time: number }> = {},
): Race {
  return {
    phase: over.phase ?? 'racing',
    time: over.time ?? 0,
    events: [],
    riders: [
      {
        s: over.s ?? 100,
        pushing: false,
        effort: { legs, matches: 3, attackTimeLeft: 0, stack: 0 },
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
    padAt: () => false,
    ...over,
  };
  const body = createBodyController(ports);
  let now = 0;
  const frames = (n: number, mode: 'racing' | 'over' | 'off' = 'racing') => {
    for (let i = 0; i < n; i++) {
      now += FRAME;
      body.frame(now, mode);
    }
  };
  const last = () => paints[paints.length - 1]!;
  return { body, paints, frames, last, ports };
}

function feed(body: BodyController, legs: number) {
  const r = raceAt(legs);
  body.step(r, r, false);
}

describe('the controller paints the tunnel from the player', () => {
  it('shows nothing at full Legs', () => {
    const { body, frames, last } = setup();
    feed(body, 1);
    frames(30);
    expect(last().tunnel).toBe(0);
    expect(last().visible).toBe(true);
  });

  it('closes toward the level the Legs give', () => {
    const { body, frames, last } = setup();
    feed(body, 0.1);
    frames(180);
    expect(last().tunnel).toBeCloseTo(steadyTunnel(0.1), 2);
  });

  it('is lighter on a phone', () => {
    const wide = setup();
    const phone = setup({ compact: true });
    for (const t of [wide, phone]) {
      feed(t.body, 0.1);
      t.frames(180);
    }
    expect(phone.last().tunnel).toBeCloseTo(wide.last().tunnel * FEEL.phoneScale, 3);
    expect(phone.last().tunnel).toBeLessThan(wide.last().tunnel);
  });

  it('snaps at empty past the steady cap, then settles', () => {
    const { body, frames, last, paints } = setup();
    feed(body, 0.2);
    frames(120);
    feed(body, 0);
    frames(6);
    expect(Math.max(...paints.map((p) => p.tunnel))).toBeGreaterThan(FEEL.tunnelMax);
    frames(240);
    expect(last().tunnel).toBeCloseTo(FEEL.tunnelMax, 2);
  });

  it('a stall does not jump: one long frame moves by at most a quarter second', () => {
    const { body, last } = setup();
    feed(body, 0);
    body.frame(0, 'racing');
    body.frame(60_000, 'racing');
    expect(last().tunnel).toBeLessThanOrEqual(FEEL.snapCap);
  });
});

describe('the finish, the title and the pause', () => {
  it('fades out over the finish on presentation time, though race time has stopped', () => {
    const { body, frames, last } = setup();
    feed(body, 0.05);
    frames(120);
    const before = last().tunnel;
    expect(before).toBeGreaterThan(0.4);
    frames(20, 'over');
    expect(last().tunnel).toBeLessThan(before);
    frames(Math.ceil((FEEL.finishFadeSeconds * 1000) / FRAME) + 2, 'over');
    expect(last().tunnel).toBe(0);
  });

  it('is hidden on the title', () => {
    const { body, frames, last } = setup();
    feed(body, 0.05);
    frames(60);
    frames(1, 'off');
    expect(last().visible).toBe(false);
  });

  it('a new race starts clean', () => {
    const { body, frames, last } = setup();
    feed(body, 0.05);
    frames(120);
    body.reset();
    feed(body, 1);
    frames(1);
    expect(last().tunnel).toBe(0);
  });

  it('after a pause no time is owed: the first frame back moves almost nothing', () => {
    const { body, frames, last, ports } = setup();
    feed(body, 0.05);
    frames(120);
    const level = last().tunnel;
    body.pause();
    body.resume();
    body.frame(10_000_000, 'racing');
    expect(Math.abs(last().tunnel - level)).toBeLessThan(0.02);
    expect(ports).toBeDefined();
  });
});

describe('which screens show the layer', () => {
  it('shows it racing, fades it at the line, hides it on every other screen', () => {
    expect(bodyModeFor('racing')).toBe('racing');
    expect(bodyModeFor('paused')).toBe('racing');
    expect(bodyModeFor('finishing')).toBe('over');
    expect(bodyModeFor('disqualified')).toBe('over');
    for (const s of ['title', 'podium', 'results'] as const) expect(bodyModeFor(s)).toBe('off');
  });
});

describe('the dev pin', () => {
  it('?legs and ?stack pin the display, only with ?probe', () => {
    expect(parseBodyPin(new URLSearchParams('legs=0.1&stack=2'), false)).toBeNull();
    expect(parseBodyPin(new URLSearchParams('probe&legs=0.1&stack=2&pad=1'), true)).toEqual({
      legs: 0.1,
      stack: 2,
      pad: true,
      burn: false,
    });
    expect(parseBodyPin(new URLSearchParams('probe&play'), true)).toBeNull();
    expect(parseBodyPin(new URLSearchParams('probe&legs=banana'), true)).toBeNull();
  });

  it('a pinned controller paints from the pin whatever the race says', () => {
    const { body, frames, last } = setup({ pin: { legs: 0, stack: 0, pad: false } });
    feed(body, 1);
    frames(240);
    expect(last().tunnel).toBeCloseTo(FEEL.tunnelMax, 2);
  });
});
