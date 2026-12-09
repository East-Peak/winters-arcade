// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clubSponsors, rosterFor } from '../track/courses/sponsors';
import { mountClubSponsors, sponsorRail } from './clubSponsors';
import { LINKS } from './copy';
import { SPONSOR_LINKS } from './sponsorLinks';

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
      expect(item.getAttribute('role')).toBe(item.tagName === 'A' ? null : 'img');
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

  it('carries no club mark and keeps the club palette', () => {
    const { host, button } = mount();
    button.click();
    const panel = host.querySelector<HTMLElement>('[role="dialog"]')!;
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
    const layer = host.querySelector<HTMLElement>('.club-sponsors-dim')!;
    layer.click();
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    layer.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    layer.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    layer.click();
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

  it('lets Tab reach links and wraps focus within the dialog in both directions', () => {
    const { host, button } = mount();
    button.click();
    const targets = [
      ...host.querySelectorAll<HTMLElement>('.club-sponsors a, .club-sponsors-close'),
    ];
    expect(targets).toHaveLength(12);
    const first = targets[0]!;
    const last = targets.at(-1)!;
    const tab = (node: HTMLElement, shiftKey = false) => {
      const event = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey,
        bubbles: true,
        cancelable: true,
      });
      node.dispatchEvent(event);
      return event;
    };
    expect(tab(last).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    expect(tab(first, true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
    first.focus();
    expect(tab(first).defaultPrevented).toBe(false);
    targets[1]!.focus();
    expect(tab(targets[1]!, true).defaultPrevented).toBe(false);
  });

  it('links the heading and confirmed sponsors with safe new-tab destinations and names', () => {
    const { host, button } = mount();
    button.click();
    const heading = host.querySelector<HTMLAnchorElement>('h2 a')!;
    expect(heading?.href).toBe(LINKS.club);
    for (const tile of host.querySelectorAll<HTMLElement>('[data-name]')) {
      const name = tile.dataset['name']!;
      if (name === 'Hummingbird Fuels') {
        expect(tile.tagName).toBe('DIV');
        expect(tile.getAttribute('role')).toBe('img');
        expect(tile.hasAttribute('href')).toBe(false);
      } else {
        expect(tile.tagName).toBe('A');
        expect(tile.getAttribute('href')).toBe(SPONSOR_LINKS[name]);
        expect(tile.getAttribute('aria-label')).toBe(name);
      }
    }
    for (const link of host.querySelectorAll('a')) {
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener noreferrer');
    }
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
    expect(rail.tagName).toBe('BUTTON');
    expect(rail.querySelector('a, [href]')).toBeNull();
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

describe('sponsor destinations', () => {
  it('lists every name without a confirmed link', () => {
    expect([...roster.sponsors, ...roster.partners].filter((name) => !SPONSOR_LINKS[name])).toEqual(
      ['Hummingbird Fuels'],
    );
  });
  it('has an HTTPS destination for every other Winters sponsor', () => {
    for (const name of [...roster.sponsors, ...roster.partners]) {
      if (name !== 'Hummingbird Fuels') expect(SPONSOR_LINKS[name], name).toMatch(/^https:\/\//);
    }
  });
  it('does not assign links to other races’ rosters', () => {
    for (const id of ['berkeley', 'pescadero'] as const) {
      const other = rosterFor(id)!;
      for (const name of [other.presenter, ...other.sponsors, ...other.partners])
        expect(SPONSOR_LINKS[name]).toBeUndefined();
    }
  });
});

it('keeps a panel open when a backdrop press ends on its card', () => {
  const { host, button } = mount();
  button.click();
  const layer = host.querySelector<HTMLElement>('.club-sponsors-dim')!;
  const panel = host.querySelector<HTMLElement>('.club-sponsors')!;
  layer.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  panel.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  layer.click();
  expect(panel.isConnected).toBe(true);
});
