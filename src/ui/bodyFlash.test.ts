import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FEEL } from '../app/bodyFeel';

/**
 * The flash bound (WCAG 2.2, three flashes or below threshold): a "general flash" is a pair of
 * opposing changes in relative luminance of 10% or more of the maximum (where the darker state
 * is below 0.80), and a "red flash" a pair of opposing transitions to or from a saturated red
 * (R / (R+G+B) at least 0.8). The swells are one smooth bump per beat at most 2.83 times a
 * second, over the screen edge only. These checks read the real stylesheet and bound the largest
 * luminance step one bump can make, against the worst scene (white), at the worst place (the
 * screen's corner), and check that no swell is a saturated red.
 */
const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8');

/** The gradient of a rule, its brightest stop's color and alpha. */
function brightestStop(selector: string): { rgb: [number, number, number]; alpha: number } {
  const rule = css.slice(css.indexOf(`${selector} {`));
  const block = rule.slice(0, rule.indexOf('}'));
  const stops = [...block.matchAll(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/g)];
  expect(stops.length, `${selector} has gradient stops`).toBeGreaterThan(1);
  const strongest = stops.reduce((a, b) => (Number(b[4]) > Number(a[4]) ? b : a));
  return {
    rgb: [Number(strongest[1]), Number(strongest[2]), Number(strongest[3])],
    alpha: Number(strongest[4]),
  };
}

const linear = (c: number): number => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: [number, number, number]): number =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

describe.each([['.body-beat'], ['.body-cold']])('the swell %s', (selector) => {
  const { rgb, alpha } = brightestStop(selector);

  it('changes the relative luminance by under 10% at the very corner, over a white scene', () => {
    const top = alpha * FEEL.swellMax;
    const change = Math.abs(1 - luminance(rgb)) * top;
    expect(change).toBeLessThan(0.1);
  });

  it('is not a saturated red (R/(R+G+B) under 0.8), even before it blends with the scene', () => {
    const [r, g, b] = rgb;
    expect(r / (r + g + b)).toBeLessThan(0.8);
  });
});

describe('the cold swell is clearly not the pain red or the boost gold', () => {
  it('is a pale gray-blue: blue leads, red is not dominant, and it is light', () => {
    const [r, g, b] = brightestStop('.body-cold').rgb;
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
    expect(luminance([r, g, b])).toBeGreaterThan(0.35);
    expect(b - r).toBeLessThan(80);
  });
});

describe('the swell strength is a small share of the edge', () => {
  it('stays at or under 0.15 whatever the gradient does', () => {
    expect(FEEL.swellMax).toBeLessThanOrEqual(0.15);
  });
});
