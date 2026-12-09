import { dismissOutside } from './overlay';
import { ATLAS_RECTS, ATLAS_SIZE } from '../render/podiumAtlas.generated';
import { clubSponsors, type Roster } from '../track/courses/sponsors';
import { COPY, LINKS } from './copy';
import { el } from './dom';
import { SPONSOR_LINKS } from './sponsorLinks';
import './clubSponsors.css';

/*
 * Dolce Vita Racing's sponsors, as the club's own supporters: a quiet Sponsors button and the panel it
 * opens over its mount point. The names are the club's (`clubSponsors()`), never "whatever race is picked", so
 * the panel reads the same on every screen and a race put on by another club never seems to carry them.
 * The logos are the podium's artwork, cut from its one atlas; a name with no logo is lettered.
 */

export interface ClubSponsors {
  /** The button, already in the mount point; the host places it with CSS. */
  readonly button: HTMLButtonElement;
  /** Opens the panel; a no-op when it is open. */
  open(): void;
  /** Closes it and gives the button the focus. */
  close(): void;
}

const ATLAS_URL = `${import.meta.env.BASE_URL}brand/podium-atlas.webp`;

function externalLink(href: string, className: string): HTMLAnchorElement {
  const link = el('a', className);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

/** A name's tile: its logo cut from the atlas, or, with no logo, the name lettered on the same cream. */
function tile(
  roster: Roster,
  name: string,
  tier: 'sponsor' | 'partner',
  href?: string,
): HTMLElement {
  const node = href ? externalLink(href, 'club-sponsors-tile') : el('div', 'club-sponsors-tile');
  node.dataset['name'] = name;
  node.dataset['tier'] = tier;
  if (!href) node.setAttribute('role', 'img');
  node.setAttribute('aria-label', name);
  const logo = roster.logos?.[name];
  const rect = logo ? ATLAS_RECTS[logo] : undefined;
  if (!rect) {
    node.classList.add('lettered');
    node.textContent = name;
    return node;
  }
  const [x, y, w, h] = rect;
  node.style.aspectRatio = `${w} / ${h}`;
  node.style.backgroundImage = `url("${ATLAS_URL}")`;
  node.style.backgroundSize = `${(ATLAS_SIZE.width / w) * 100}% ${(ATLAS_SIZE.height / h) * 100}%`;
  node.style.backgroundPosition = `${(x / (ATLAS_SIZE.width - w)) * 100}% ${(y / (ATLAS_SIZE.height - h)) * 100}%`;
  return node;
}

/** Puts the Sponsors button into `mount`; the panel opens over `mount` too, so it must be positioned. */
export function mountClubSponsors(mount: HTMLElement): ClubSponsors {
  const roster = clubSponsors();
  const button = el('button', 'plate club-sponsors-btn', COPY.sponsors);
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-expanded', 'false');
  mount.append(button);
  let dim: HTMLElement | null = null;
  const screen = mount.closest<HTMLElement>('.season-screen') ?? mount;
  let opener: HTMLElement = button;

  const close = (): void => {
    if (!dim) return;
    dim.remove();
    dim = null;
    button.setAttribute('aria-expanded', 'false');
    screen.classList.remove('sponsors-open');
    screen.querySelector('.sponsor-rail')?.setAttribute('aria-expanded', 'false');
    opener.focus({ preventScroll: true });
  };

  const open = (): void => {
    if (dim) return;
    opener =
      document.activeElement instanceof HTMLElement &&
      document.activeElement.matches('.sponsor-rail')
        ? document.activeElement
        : button;
    screen.classList.add('sponsors-open');
    screen.querySelector('.sponsor-rail')?.setAttribute('aria-expanded', 'true');
    const clubLink = externalLink(LINKS.club, 'club-sponsors-link');
    clubLink.textContent = COPY.clubSponsors(roster.presenter);
    const heading = el('h2', 'club-sponsors-heading', clubLink);
    heading.id = 'club-sponsors-heading';
    const closeButton = el('button', 'club-sponsors-close', COPY.close);
    closeButton.type = 'button';
    closeButton.addEventListener('click', close);
    const tiers = (['sponsor', 'partner'] as const).map((tier) => {
      const names = tier === 'sponsor' ? roster.sponsors : roster.partners;
      const node = el(
        'div',
        'club-sponsors-tier',
        ...names.map((name) => tile(roster, name, tier, SPONSOR_LINKS[name])),
      );
      node.dataset['tier'] = tier;
      return node;
    });
    const panel = el('div', 'club-sponsors', heading, ...tiers, closeButton);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', heading.id);
    const palette = roster.brand?.palette;
    if (palette)
      for (const [key, value] of Object.entries(palette))
        panel.style.setProperty(`--club-${key}`, value);
    const layer = el('div', 'club-sponsors-dim', panel);
    dismissOutside(layer, close);
    // Its keys are its own while it is open: the screen behind never hears them.
    layer.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'Tab') {
        const first = clubLink;
        const last = closeButton;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });
    layer.addEventListener('keyup', (event) => event.stopPropagation());
    dim = layer;
    mount.append(layer);
    button.setAttribute('aria-expanded', 'true');
    closeButton.focus({ preventScroll: true });
  };

  button.addEventListener('click', open);
  return { button, open, close };
}

/**
 * How far each logo can grow inside its tile before its artwork meets the edge (measured from the
 * atlas: the tiles carry a margin the podium wants and the landing plate does not).
 */
const RAIL_ZOOM: Readonly<Record<string, number>> = {
  letrigo: 1.07,
  'pink-puffin-bicycles': 1.08,
  'one-wealth-advisors': 1.07,
  'achieve-training-coaching': 1.17,
  reserve: 1.16,
  'hummingbird-fuels': 1.08,
  'cassette-fit-studio': 1.16,
  'clubhouse-velo': 1.09,
  'stromm-cycles': 1.08,
  'redwood-cycle-house': 1.07,
};

/** The same sponsors, shown without a click: one logo at a time, turning over, for the landing screen. */
export function sponsorRail(): HTMLElement {
  const roster = clubSponsors();
  const tiles = [
    ...roster.sponsors.map((name) => tile(roster, name, 'sponsor')),
    ...roster.partners.map((name) => tile(roster, name, 'partner')),
  ];
  tiles.forEach((node, i) => {
    const logo = roster.logos?.[node.dataset['name'] ?? ''];
    node.style.aspectRatio = '';
    node.style.setProperty('--i', String(i));
    node.style.setProperty('--zoom', String((logo && RAIL_ZOOM[logo]) || 1));
  });
  const stage = el('div', 'sponsor-rail-stage', ...tiles);
  stage.style.setProperty('--n', String(tiles.length));
  const rail = el(
    'button',
    'sponsor-rail',
    el('span', 'sponsor-rail-heading', COPY.clubSponsors(roster.presenter)),
    stage,
  );
  rail.type = 'button';
  rail.setAttribute('aria-haspopup', 'dialog');
  rail.setAttribute('aria-expanded', 'false');
  rail.addEventListener('click', () => {
    rail.focus({ preventScroll: true });
    rail.closest('.season-screen')?.querySelector<HTMLButtonElement>('.club-sponsors-btn')?.click();
  });
  rail.setAttribute('aria-label', COPY.clubSponsors(roster.presenter));
  return rail;
}
