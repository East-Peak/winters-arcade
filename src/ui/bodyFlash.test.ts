import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FEEL } from '../app/bodyFeel';

/**
 * The flash bound (WCAG 2.2, three flashes or below threshold). A "general flash" is a pair of
 * opposing changes in relative luminance of 0.1 or more where the darker state is under 0.80; a
 * "red flash" a pair of opposing transitions to or from a saturated red (linear R/(R+G+B) of at
 * least 0.8) whose change in (R-G-B) x 320 is 20 or more. The swells are one smooth bump per beat
 * at most 2.83 times a second, over the screen edge only.
 *
 * These checks do the arithmetic the standard asks for, on the real stylesheet's colors: composite
 * the frame in sRGB (what the screen does), then linearize and take relative luminance. The
 * corner is the worst place (the gradients are strongest there), the swell is at its peak, and the
 * scene underneath is each of: white, a bright scene, a mid scene, each bare and with the tunnel
 * and the boost glow at their strongest under it.
 */
const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8');

type Rgb = readonly [number, number, number];

/** The brightest stop of a gradient rule: its color and alpha. */
function brightestStop(selector: string): { rgb: Rgb; alpha: number } {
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

/** A custom-property color from the stylesheet, e.g. `--body-rgb: 247, 200, 30`. */
function glowColors(): { gold: Rgb; pad: Rgb } {
  const gold = /--body-rgb:\s*(\d+),\s*(\d+),\s*(\d+)/.exec(css);
  const pad = /data-tone='pad'\]\s*\{\s*--body-rgb:\s*(\d+),\s*(\d+),\s*(\d+)/.exec(css);
  expect(gold && pad).toBeTruthy();
  return {
    gold: [Number(gold?.[1]), Number(gold?.[2]), Number(gold?.[3])],
    pad: [Number(pad?.[1]), Number(pad?.[2]), Number(pad?.[3])],
  };
}

/** Source-over in encoded sRGB, channels 0..255: what the compositor does. */
const over = (under: Rgb, color: Rgb, alpha: number): Rgb => [
  under[0] * (1 - alpha) + color[0] * alpha,
  under[1] * (1 - alpha) + color[1] * alpha,
  under[2] * (1 - alpha) + color[2] * alpha,
];

const linear = (c: number): number => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const lin = (c: Rgb): Rgb => [linear(c[0]), linear(c[1]), linear(c[2])];
const luminance = (c: Rgb): number => {
  const [r, g, b] = lin(c);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG's saturated red: linear R / (R+G+B) at least 0.8. */
const redShare = (c: Rgb): number => {
  const [r, g, b] = lin(c);
  return r / (r + g + b);
};
/** WCAG's red measure, linear channels 0..1, negatives clamped. */
const redness = (c: Rgb): number => {
  const [r, g, b] = lin(c);
  return Math.max(0, (r - g - b) * 320);
};

const SCENES: { name: string; rgb: Rgb }[] = [
  { name: 'white', rgb: [255, 255, 255] },
  { name: 'bright', rgb: [240, 240, 240] },
  { name: 'mid', rgb: [128, 128, 128] },
  { name: 'sunlit road', rgb: [200, 150, 60] },
];

/** What may sit under the swell at the corner, at its strongest: nothing, the tunnel, the glow. */
function underlays(): { name: string; paint: (scene: Rgb) => Rgb }[] {
  const tunnel = brightestStop('.body-tunnel');
  const { gold, pad } = glowColors();
  // The glow's colors are a custom property: only its strongest alpha is read here.
  const block = css.slice(css.indexOf('.body-glow {'));
  const alphas = [
    ...block.slice(0, block.indexOf('}')).matchAll(/var\(--body-rgb\),\s*([\d.]+)\)/g),
  ];
  const glow = { alpha: Math.max(...alphas.map((m) => Number(m[1]))) };
  // The steady tunnel's strongest, and the snap's (never with a swell, but the worst case).
  const tunnelAt = (scene: Rgb, strength: number) =>
    over(scene, tunnel.rgb, tunnel.alpha * strength);
  const glowAt = (scene: Rgb, color: Rgb) => over(scene, color, glow.alpha * 1);
  return [
    { name: 'bare', paint: (s) => s },
    { name: 'tunnel steady max', paint: (s) => tunnelAt(s, FEEL.tunnelMax) },
    { name: 'tunnel snap cap', paint: (s) => tunnelAt(s, FEEL.snapCap) },
    { name: 'tunnel + gold glow', paint: (s) => tunnelAt(glowAt(s, gold), FEEL.tunnelMax) },
    { name: 'tunnel + pad glow', paint: (s) => tunnelAt(glowAt(s, pad), FEEL.tunnelMax) },
    { name: 'gold glow', paint: (s) => glowAt(s, gold) },
  ];
}

describe.each([['.body-beat'], ['.body-cold']])('the swell %s, composited', (selector) => {
  const swell = brightestStop(selector);
  const alpha = swell.alpha * FEEL.swellMax;

  it('never changes relative luminance by 0.1 where the darker state is under 0.8', () => {
    for (const scene of SCENES) {
      for (const under of underlays()) {
        const before = under.paint(scene.rgb);
        const after = over(before, swell.rgb, alpha);
        const change = Math.abs(luminance(after) - luminance(before));
        const darker = Math.min(luminance(after), luminance(before));
        const flashes = change >= 0.1 && darker < 0.8;
        expect(
          flashes,
          `${selector} over ${scene.name} / ${under.name}: change ${change.toFixed(3)}, darker ${darker.toFixed(3)}`,
        ).toBe(false);
      }
    }
  });

  it('never makes a red flash: a saturated red either side with a (R-G-B) x 320 step of 20', () => {
    for (const scene of SCENES) {
      for (const under of underlays()) {
        const before = under.paint(scene.rgb);
        const after = over(before, swell.rgb, alpha);
        const saturated = redShare(before) >= 0.8 || redShare(after) >= 0.8;
        const step = Math.abs(redness(after) - redness(before));
        expect(
          saturated && step >= 20,
          `${selector} over ${scene.name} / ${under.name}: red step ${step.toFixed(1)}, share ${redShare(after).toFixed(2)}`,
        ).toBe(false);
      }
    }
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
