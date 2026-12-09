// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clubSponsors } from '../track/courses/sponsors';
import { mountClubSponsors, sponsorRail } from './clubSponsors';

const roster = clubSponsors();
const mounts: HTMLElement[] = [];
function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  mounts.push(host);
  return { host, ...mountClubSponsors(host) };
}
afterEach(() => {
  for (const m of mounts.splice(0)) m.remove();
});

describe("the club's sponsors panel", () => {
  it('is one quiet text button, and no panel until it is pressed', () => {
    const { host, button } = mount();
    expect(button.textContent).toBe('Sponsors');
    expect(button.type).toBe('button');
    expect(host.contains(button)).toBe(true);
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens under the heading "Dolce Vita Racing sponsors", and says nothing else in sentences', () => {
    const { host, button } = mount();
    button.click();
    const panel = host.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(panel.querySelector('h2')?.textContent).toBe('Dolce Vita Racing sponsors');
    expect(panel.getAttribute('aria-labelledby')).toBe(panel.querySelector('h2')?.id);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('shows the eleven names, sponsors first and larger, then partners, in the roster order', () => {
    const { host, button } = mount();
    button.click();
    const items = [...host.querySelectorAll<HTMLElement>('[data-name]')];
    expect(items.map((i) => i.dataset['name'])).toEqual([...roster.sponsors, ...roster.partners]);
    expect(items).toHaveLength(11);
    expect(items.map((i) => i.dataset['tier'])).toEqual([
      ...roster.sponsors.map(() => 'sponsor'),
      ...roster.partners.map(() => 'partner'),
    ]);
    expect(host.querySelector('.club-sponsors-tier[data-tier="sponsor"]')).not.toBeNull();
  });

  it('draws each name with the podium atlas logo, and letters a name that has none', () => {
    const { host, button } = mount();
    button.click();
    for (const item of host.querySelectorAll<HTMLElement>('[data-name]')) {
      const name = item.dataset['name']!;
      expect(item.getAttribute('role')).toBe('img');
      expect(item.getAttribute('aria-label')).toBe(name);
      if (roster.logos?.[name]) {
        expect(item.style.backgroundImage).toContain('brand/podium-atlas.webp');
        expect(item.textContent).toBe('');
      } else {
        expect(name).toBe('RacelineIQ');
        expect(item.style.backgroundImage).toBe('');
        expect(item.textContent).toBe('RacelineIQ');
      }
    }
  });

  it('carries no link out, no club mark, and the club palette', () => {
    const { host, button } = mount();
    button.click();
    const panel = host.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(panel.querySelector('a, [href]')).toBeNull();
    expect(panel.querySelector('[data-name="mark"], .mark')).toBeNull();
    expect(panel.style.getPropertyValue('--club-deep')).toBe(roster.brand!.palette.deep);
    expect(panel.style.getPropertyValue('--club-cream')).toBe(roster.brand!.palette.cream);
  });

  it('closes on its close button, taking the panel out and giving the button the focus', () => {
    const { host, button } = mount();
    button.click();
    const close = host.querySelector<HTMLButtonElement>('button.club-sponsors-close')!;
    expect(close.textContent).toBe('Close');
    expect(document.activeElement).toBe(close);
    close.click();
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes on Escape and gives the button the focus back', () => {
    const { host, button } = mount();
    button.click();
    host
      .querySelector('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('closes on a press of the dim around it', () => {
    const { host, button } = mount();
    button.click();
    host.querySelector<HTMLElement>('.club-sponsors-dim')!.click();
    expect(host.querySelector('[role="dialog"]')).toBeNull();
  });

  it('keeps its keys to itself while open: the screen behind never hears Enter, Space or the arrows', () => {
    const { host, button } = mount();
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    button.click();
    const panel = host.querySelector('[role="dialog"]')!;
    for (const key of ['Enter', ' ', 'ArrowDown', 'Escape'])
      panel.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    window.removeEventListener('keydown', heard);
    expect(heard).not.toHaveBeenCalled();
  });

  it('keeps Tab on the close button while open', () => {
    const { host, button } = mount();
    button.click();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    host.querySelector('[role="dialog"]')!.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
  });

  it('opens again after it is closed, and never twice at once', () => {
    const { host, button } = mount();
    button.click();
    button.click();
    expect(host.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    host.querySelector<HTMLButtonElement>('button.club-sponsors-close')!.click();
    button.click();
    expect(host.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  });
});

describe("the landing screen's sponsor plate", () => {
  it('holds every sponsor then every partner once, each with its turn and a zoom of at least one', () => {
    const rail = sponsorRail();
    const tiles = [...rail.querySelectorAll<HTMLElement>('[data-name]')];
    expect(tiles.map((t) => t.dataset['name'])).toEqual([...roster.sponsors, ...roster.partners]);
    expect(tiles.map((t) => t.style.getPropertyValue('--i'))).toEqual(tiles.map((_, i) => `${i}`));
    for (const t of tiles)
      expect(Number(t.style.getPropertyValue('--zoom'))).toBeGreaterThanOrEqual(1);
    expect(rail.querySelector('.sponsor-rail-stage')!.getAttribute('style')).toContain(
      `--n: ${tiles.length}`,
    );
    expect(rail.querySelector('.sponsor-rail-heading')!.textContent).toBe(
      'Dolce Vita Racing sponsors',
    );
  });
});
