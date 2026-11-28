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

function race(legs: number, time: number, over: { pushing?: boolean; stack?: number } = {}): Race {
  return {
    phase: 'racing',
    time,
    events: [],
    riders: [
      {
        s: 100,
        pushing: over.pushing ?? false,
        effort: {
          legs,
          matches: 3,
          attackTimeLeft: over.stack ? 3 : 0,
          stack: over.stack ?? 0,
        },
        penalty: { holdTimeLeft: 0 },
      },
    ],
  } as unknown as Race;
}

function setup(extra: Partial<BodyPorts> = {}) {
  const paints: BodyPaint[] = [];
  const beats: number[] = [];
  let reduced = true;
  let now = 0;
  let time = 0;
  const ports: BodyPorts = {
    paint: (p) => paints.push(p),
    floor: 0.03,
    compact: false,
    padAt: () => false,
    audio: {
      heartbeat: (delay) => void beats.push(delay),
      hush: () => undefined,
      event: () => undefined,
    },
    reducedMotion: () => reduced,
    ...extra,
  };
  const body = createBodyController(ports);
  const step = (legs: number, push = false, over: { pushing?: boolean; stack?: number } = {}) => {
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
  return {
    step,
    frames,
    paints,
    beats,
    setReduced: (v: boolean) => void (reduced = v),
    last: () => paints[paints.length - 1]!,
  };
}

describe('reduced motion: the moving parts are off, the static ones stay', () => {
  it('no swell, though the heart still beats in the ear', () => {
    const t = setup();
    t.step(0.05, false, { pushing: true });
    t.frames(300);
    expect(Math.max(...t.paints.map((p) => p.swell))).toBe(0);
    expect(t.beats.length).toBeGreaterThan(5);
  });

  it('no streaks, but the glow stays', () => {
    const t = setup();
    t.step(0.9, false, { stack: 3 });
    t.frames(120);
    expect(t.last().streaks).toBe(0);
    expect(t.last().glow).toBeGreaterThan(0.9);
  });

  it('no snap: the tunnel never passes its steady level', () => {
    const t = setup();
    t.step(0.2);
    t.frames(120);
    t.step(0);
    t.frames(120);
    expect(Math.max(...t.paints.map((p) => p.tunnel))).toBeLessThanOrEqual(FEEL.tunnelMax + 1e-9);
    expect(t.last().tunnel).toBeGreaterThan(0.7);
  });

  it('the cold swell is replaced by a brief, non-moving cue on the Legs bar', () => {
    const t = setup();
    t.step(0);
    t.frames(30);
    t.paints.length = 0;
    t.step(0, true);
    t.frames(60);
    expect(Math.max(...t.paints.map((p) => p.cold))).toBe(0);
    const cue = t.paints.map((p) => p.legsCue);
    // Only ever fully on or fully off (it does not move), on for about the swell's time, then gone.
    expect(cue.every((c) => c === 0 || c === 1)).toBe(true);
    const onFor = (cue.filter((c) => c === 1).length * FRAME) / 1000;
    expect(onFor).toBeGreaterThan(FEEL.coldSeconds * 0.8);
    expect(onFor).toBeLessThan(FEEL.coldSeconds * 1.3);
    expect(cue[cue.length - 1]).toBe(0);
  });

  it('is re-read in play: switching it off brings the moving parts back on the next frame', () => {
    const t = setup();
    t.step(0.05, false, { pushing: true });
    t.frames(120);
    expect(Math.max(...t.paints.map((p) => p.swell))).toBe(0);
    t.setReduced(false);
    t.frames(120);
    expect(Math.max(...t.paints.map((p) => p.swell))).toBeGreaterThan(0);
    t.setReduced(true);
    t.paints.length = 0;
    t.frames(120);
    expect(Math.max(...t.paints.map((p) => p.swell))).toBe(0);
  });
});

describe('without reduced motion', () => {
  it('there is no Legs-bar cue: the swell does that job', () => {
    const t = setup();
    t.setReduced(false);
    t.step(0);
    t.frames(30);
    t.step(0, true);
    t.frames(60);
    expect(Math.max(...t.paints.map((p) => p.legsCue))).toBe(0);
    expect(Math.max(...t.paints.map((p) => p.cold))).toBeGreaterThan(0);
  });
});

describe('the flash bound with the whole scene', () => {
  /** Boosting at empty (the quickest heart), then a fresh press at empty. */
  function pressWhileBoosting(reduced: boolean) {
    const t = setup();
    t.setReduced(reduced);
    t.step(0, false, { stack: 1 });
    t.frames(120);
    const from = t.paints.length;
    t.step(0, true, { stack: 1 });
    t.step(0, false, { stack: 1 });
    t.frames(120);
    return { ...t, after: t.paints.slice(from) };
  }

  it('a press at empty while the heart beats is still seen: the cold swell shows', () => {
    const t = pressWhileBoosting(false);
    expect(Math.max(...t.after.map((p) => p.cold))).toBeGreaterThan(0.02);
  });

  it('the cold swell has priority: never both swells at once, and the red comes back after', () => {
    const t = pressWhileBoosting(false);
    for (const p of t.after) expect(p.cold > 0 && p.swell > 0).toBe(false);
    const lastCold = t.after.map((p) => p.cold > 0).lastIndexOf(true);
    expect(Math.max(...t.after.slice(lastCold + 1).map((p) => p.swell))).toBeGreaterThan(0);
  });

  it('under reduced motion the Legs-bar cue shows over a beating heart too', () => {
    const t = pressWhileBoosting(true);
    expect(Math.max(...t.after.map((p) => p.legsCue))).toBe(1);
  });

  it('the swell rate never passes the bound', () => {
    expect(FEEL.bpmAtEmpty / 60).toBeLessThan(3);
  });
});
