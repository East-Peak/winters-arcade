import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { touchLayout } from '../input/touchLayout';
const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8');
function value(selector: string, property: string): number {
  const block = css.slice(css.indexOf(`${selector} {`)).split('}')[0]!;
  return Number(block.match(new RegExp(`${property}: ([\\d.]+)px`))?.[1]);
}
describe('match layout dimensions (CSS, without a browser)', () => {
  it('reserves desktop room for five full matches, flames, stack and legs', () => {
    const shaft = value('.hud-pips', '--wood');
    expect((shaft + 6) * Math.cos(Math.PI / 12)).toBeGreaterThanOrEqual(26);
    const row = 5 * value('.hud-pips u', 'width') + 4 * 2;
    expect(row).toBeLessThanOrEqual(88);
    expect(value('.hud-pips u', 'height')).toBeGreaterThanOrEqual(shaft + 16);
    // 600px border-box: padding/borders, label, bar, gaps, stock, x3, hint.
    expect(38 + 132 + 100 + 8 + 12 + row + 20 + 12 + 96).toBeLessThanOrEqual(600);
    expect(value('.hud-effort', 'height')).toBeGreaterThanOrEqual(56);
  });
  for (const [w, h] of [
    [320, 568],
    [844, 300],
  ]) {
    it(`fits ${w}x${h} in both hands without entering the push region`, () => {
      const shaft = value('.touch .hud-pad .hud-pips', '--wood');
      expect((shaft + 6) * Math.cos(Math.PI / 12)).toBeGreaterThanOrEqual(18);
      const width = value('.touch .hud-pad', '--pad-w');
      for (const hand of ['left', 'right'] as const) {
        const g = touchLayout(w!, h!, { top: 0, bottom: 0, left: 0, right: 0 }, hand);
        const cx = (g.action.l + g.action.r) / 2;
        const cy = (g.action.t + g.action.b) / 2;
        expect(cx - width / 2).toBeGreaterThanOrEqual(g.action.l);
        expect(cx + width / 2).toBeLessThanOrEqual(g.action.r);
        expect(cy - 4 + 36).toBeLessThanOrEqual(g.action.b);
        expect(cy - 4 + 36).toBeLessThan(g.push.t);
      }
    });
  }
});
