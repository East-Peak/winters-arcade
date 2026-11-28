// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createBodyLayer } from './bodyLayer';

describe('the body layer element', () => {
  it('is decorative: hidden from a screen reader and from the first paint', () => {
    const layer = createBodyLayer();
    expect(layer.root.getAttribute('aria-hidden')).toBe('true');
    expect(layer.root.hidden).toBe(true);
    expect(layer.root.querySelector('.body-tunnel')).not.toBeNull();
  });

  it('shows and hides with the paint', () => {
    const layer = createBodyLayer();
    layer.paint({ visible: true, tunnel: 0 });
    expect(layer.root.hidden).toBe(false);
    layer.paint({ visible: false, tunnel: 0 });
    expect(layer.root.hidden).toBe(true);
  });

  it('writes the strength as a custom property, rounded, and only when it changes', () => {
    const layer = createBodyLayer();
    layer.paint({ visible: true, tunnel: 0.123456 });
    expect(layer.root.style.getPropertyValue('--body-tunnel')).toBe('0.123');
    layer.root.style.setProperty('--body-tunnel', 'touched');
    layer.paint({ visible: true, tunnel: 0.1234 });
    expect(layer.root.style.getPropertyValue('--body-tunnel')).toBe('touched');
  });
});
