// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { prizeArtMarkup, SKIN_TONES } from './prizeArt';

describe('the prize pictures', () => {
  const kinds = ['socks', 'sock', 'walnuts'] as const;

  it.each(kinds)('has a picture for %s that says what it is', (kind) => {
    const svg = prizeArtMarkup(kind);
    expect(svg).toMatch(/^<svg /);
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label=');
  });

  it('draws a pair of socks as two, and one sock as one', () => {
    const count = (kind: 'socks' | 'sock') => prizeArtMarkup(kind).split('class="sock"').length - 1;
    expect(count('socks')).toBe(2);
    expect(count('sock')).toBe(1);
  });

  it('gives a sock a cuff, a heel and a toe', () => {
    const svg = prizeArtMarkup('sock');
    for (const part of ['cuff', 'heel', 'toe']) expect(svg).toContain(`class="${part}`);
  });

  it('uses no skin color anywhere: a sock is not a foot', () => {
    for (const kind of kinds) {
      const svg = prizeArtMarkup(kind).toLowerCase();
      for (const tone of SKIN_TONES) expect(svg).not.toContain(tone);
    }
  });

  it('draws the walnuts in a bag, with the nuts out in front of it', () => {
    const svg = prizeArtMarkup('walnuts');
    expect(svg).toContain('class="bag"');
    expect((svg.match(/class="nut"/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });
});
