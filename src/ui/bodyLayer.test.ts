// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createBodyLayer, type BodyLayerPaint } from './bodyLayer';

const idle: BodyLayerPaint = {
  visible: true,
  tunnel: 0,
  glow: 0,
  padTone: false,
  streaks: 0,
  swell: 0,
  cold: 0,
  legsCue: 0,
};

describe('the body layer element', () => {
  it('is decorative: hidden from a screen reader and from the first paint', () => {
    const layer = createBodyLayer();
    expect(layer.root.getAttribute('aria-hidden')).toBe('true');
    expect(layer.root.hidden).toBe(true);
  });

  it('stacks the glow, its streaks, the tunnel over both, then the heart swell', () => {
    const layer = createBodyLayer();
    expect([...layer.root.children].map((c) => c.className)).toEqual([
      'body-glow',
      'body-streaks',
      'body-tunnel',
      'body-beat',
      'body-cold',
    ]);
  });

  it('shows and hides with the paint', () => {
    const layer = createBodyLayer();
    layer.paint(idle);
    expect(layer.root.hidden).toBe(false);
    layer.paint({ ...idle, visible: false });
    expect(layer.root.hidden).toBe(true);
  });

  it('writes strengths as custom properties, rounded, and only when they change', () => {
    const layer = createBodyLayer();
    layer.paint({ ...idle, tunnel: 0.123456, glow: 0.5, streaks: 0.25, swell: 0.1 });
    expect(layer.root.style.getPropertyValue('--body-swell')).toBe('0.1');
    layer.paint({ ...idle, cold: 0.07 });
    expect(layer.root.style.getPropertyValue('--body-cold')).toBe('0.07');
    layer.paint({ ...idle, tunnel: 0.123456, glow: 0.5, streaks: 0.25, swell: 0.1 });
    expect(layer.root.style.getPropertyValue('--body-tunnel')).toBe('0.123');
    expect(layer.root.style.getPropertyValue('--body-glow')).toBe('0.5');
    expect(layer.root.style.getPropertyValue('--body-streaks')).toBe('0.25');
    layer.root.style.setProperty('--body-tunnel', 'touched');
    layer.paint({ ...idle, tunnel: 0.1234, glow: 0.5, streaks: 0.25 });
    expect(layer.root.style.getPropertyValue('--body-tunnel')).toBe('touched');
  });

  it("puts reduced motion's Legs-bar cue on the element it was given", () => {
    const stage = document.createElement('div');
    const layer = createBodyLayer(document, stage);
    layer.paint({ ...idle, legsCue: 1 });
    expect(stage.style.getPropertyValue('--body-legs-cue')).toBe('1');
    layer.paint({ ...idle, legsCue: 0 });
    expect(stage.style.getPropertyValue('--body-legs-cue')).toBe('0');
  });

  it('names the glow gold, or pad orange when lit on a launch pad', () => {
    const layer = createBodyLayer();
    layer.paint({ ...idle, glow: 1 });
    expect(layer.root.dataset['tone']).toBe('gold');
    layer.paint({ ...idle, glow: 1, padTone: true });
    expect(layer.root.dataset['tone']).toBe('pad');
  });
});
