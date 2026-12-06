import { describe, expect, it } from 'vitest';
import { cupLook, easeGhost, GHOST_EASE_SECONDS } from './cupGhost';

const SOLID = { kind: 'solid', back: 60 } as const;
const GHOST = { kind: 'ghost', back: 60 } as const;
const away = (progress: number) => ({ kind: 'respawning', progress }) as const;

describe('a cup the rule keeps from the player is drawn as a ghost', () => {
  it('eases between solid and ghost in about a fifth of a second, never a pop', () => {
    expect(GHOST_EASE_SECONDS).toBeGreaterThanOrEqual(0.15);
    expect(GHOST_EASE_SECONDS).toBeLessThanOrEqual(0.25);
    // One 60 Hz frame moves it a little, not all the way.
    const first = easeGhost(0, true, 1 / 60);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(0.2);
    let blend = 0;
    for (let t = 0; t < GHOST_EASE_SECONDS - 1e-9; t += 1 / 60)
      blend = easeGhost(blend, true, 1 / 60);
    expect(blend).toBeCloseTo(1, 6);
    expect(easeGhost(1, false, GHOST_EASE_SECONDS / 2)).toBeCloseTo(0.5, 6);
  });

  it('never overshoots, and a stalled or backward clock changes nothing', () => {
    expect(easeGhost(0.9, true, 5)).toBe(1);
    expect(easeGhost(0.1, false, 5)).toBe(0);
    expect(easeGhost(0.4, true, 0)).toBe(0.4);
    expect(easeGhost(0.4, true, -1)).toBe(0.4);
  });

  it('solid: the whole cup, opaque, bobbing and turning, over a full lit ring', () => {
    expect(cupLook(SOLID, 0)).toEqual({
      opacity: 1,
      outline: false,
      motion: 1,
      ring: 0.55,
      ringScale: 1,
    });
  });

  it('ghost: the whole cup still there, clearly see-through and still, so the difference is not one of color', () => {
    const ghost = cupLook(GHOST, 1);
    expect(ghost.outline).toBe(false);
    expect(ghost.opacity).toBeGreaterThanOrEqual(0.3);
    expect(ghost.opacity).toBeLessThanOrEqual(0.35);
    expect(ghost.motion).toBe(0);
    expect(ghost.ring).toBeLessThan(0.55 * ghost.opacity + 1e-9);
    expect(ghost.ringScale).toBe(1);
  });

  it('between solid and ghost every part of the look moves the same way', () => {
    const [a, b] = [cupLook(GHOST, 0.25), cupLook(GHOST, 0.75)];
    expect(b.opacity).toBeLessThan(a.opacity);
    expect(b.motion).toBeLessThan(a.motion);
    expect(b.ring).toBeLessThan(a.ring);
  });
});

describe('a cup somebody took is drawn coming back, not hidden', () => {
  it('is an empty outline that holds still, over a ring that grows as the cup returns', () => {
    const [start, mid, end] = [cupLook(away(0), 0), cupLook(away(0.5), 0), cupLook(away(1), 0)];
    for (const look of [start, mid, end]) {
      expect(look.outline).toBe(true);
      expect(look.motion).toBe(0);
      expect(look.opacity).toBeGreaterThan(0.4);
    }
    expect(start.ringScale).toBeGreaterThan(0);
    expect(start.ringScale).toBeLessThan(0.3);
    expect(mid.ringScale).toBeGreaterThan(start.ringScale);
    expect(end.ringScale).toBe(1);
  });

  it('reads the same whoever it will be for: the ghost comes only once it is back', () => {
    expect(cupLook(away(0.5), 1)).toEqual(cupLook(away(0.5), 0));
  });

  it('eases in when it is back, as a solid cup or as a ghost: no pop', () => {
    const justBack = cupLook({ kind: 'solid', back: 0 }, 0);
    const halfway = cupLook({ kind: 'solid', back: GHOST_EASE_SECONDS / 2 }, 0);
    expect(justBack.outline).toBe(false);
    expect(justBack.opacity).toBeLessThan(0.3);
    expect(halfway.opacity).toBeGreaterThan(justBack.opacity);
    expect(halfway.opacity).toBeLessThan(1);
    expect(cupLook({ kind: 'solid', back: GHOST_EASE_SECONDS }, 0).opacity).toBe(1);
    const ghostBack = cupLook({ kind: 'ghost', back: GHOST_EASE_SECONDS / 2 }, 1);
    expect(ghostBack.opacity).toBeLessThan(cupLook(GHOST, 1).opacity);
    expect(cupLook({ kind: 'ghost', back: 1 }, 1)).toEqual(cupLook(GHOST, 1));
  });
});
