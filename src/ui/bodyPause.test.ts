// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Race } from '../game/types';
import { createBodyController } from '../app/bodyController';
import { createBodyLayer } from './bodyLayer';

const css = readFileSync('src/ui/style.css', 'utf8');

describe('the streaks stand still under the pause menu', () => {
  it('the layer carries the hold as an attribute the stylesheet reads', () => {
    const layer = createBodyLayer();
    layer.setHeld(true);
    expect(layer.root.dataset['held']).toBe('1');
    layer.setHeld(false);
    expect(layer.root.dataset['held']).toBe('0');
  });

  it('the stylesheet pauses the streaks animation while held', () => {
    expect(css).toMatch(
      /\.body-layer\[data-held='1'\]\s+\.body-streaks\s*\{[^}]*animation-play-state:\s*paused/,
    );
  });

  it('the controller holds the layer on pause and lets go on resume and on a new race', () => {
    const holds: boolean[] = [];
    const body = createBodyController({
      paint: () => undefined,
      floor: 0.03,
      compact: false,
      padAt: () => false,
      hold: (held) => holds.push(held),
    });
    body.pause();
    body.resume();
    body.pause();
    body.reset();
    expect(holds).toEqual([true, false, true, false]);
    expect(body.step).toBeDefined();
    expect({} as Race).toBeDefined();
  });
});

describe('reduced motion switches the streaks off in the stylesheet itself', () => {
  it('a media rule, not only the controller: it also holds while paused, when no paint arrives', () => {
    const rule = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/g;
    const blocks = [...css.matchAll(rule)].map((m) => m[1] ?? '');
    expect(
      blocks.some((b) => /\.body-streaks[^{]*\{[^}]*animation:\s*none/.test(b)),
      'a reduced-motion block turns .body-streaks animation off',
    ).toBe(true);
    expect(
      blocks.some((b) => /\.body-streaks[^{]*\{[^}]*display:\s*none/.test(b)),
      'and hides them',
    ).toBe(true);
  });
});
