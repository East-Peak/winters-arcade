import { COPY } from './copy';
import { el } from './dom';
import { dismissOutside } from './overlay';

// Attribution and applicability from docs/course-sources.md. Only filenames are
// needed: do not eagerly bundle course payloads just to display their credits.
const sheets = import.meta.glob('../../courses-src/*/out/sheet.json');
const aerials = import.meta.glob('../../courses-src/*/out/aerial-read-width.json');
const sourceFolder = (id: string) =>
  id === 'berkeley' ? 'berkeley-hills' : id === 'slice' ? 'winters' : id;

const SOURCES = [
  {
    scope: 'sheet',
    credit: 'Map data © OpenStreetMap contributors',
    url: 'https://www.openstreetmap.org/copyright',
    notice: 'OSM-derived data: Open Database License (ODbL 1.0).',
    license: 'https://opendatacommons.org/licenses/odbl/1-0/',
  },
  {
    scope: 'sheet',
    credit: 'USGS 3D Elevation Program',
    url: 'https://www.usgs.gov/3d-elevation-program',
    notice: 'Public domain. Route elevations.',
  },
  {
    scope: 'sheet',
    credit: 'USGS / MRLC NLCD 2021',
    url: 'https://www.mrlc.gov/',
    notice: 'Public domain. Tree canopy and land cover.',
  },
  {
    scope: 'sheet',
    credit: 'Weather data by Open-Meteo.com',
    url: 'https://open-meteo.com/',
    notice: 'CC BY 4.0. Historical weather summaries.',
    license: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    scope: 'aerial',
    credit: 'USGS, USDA, The National Map: Orthoimagery',
    url: 'https://www.usgs.gov/the-national-map-data-delivery',
    notice: 'Public domain. Aerial references and width observations; imagery is not shipped.',
  },
] as const;

/**
 * The credits of a course, as a list. `headed` titles it (the title screen's inline section); the
 * results show it in a dialog with a heading of its own, so no card has to make room for it.
 */
export function courseCredits(id: string, headed = true): HTMLElement {
  const folder = sourceFolder(id);
  const hasSheet = Object.hasOwn(sheets, `../../courses-src/${folder}/out/sheet.json`);
  const hasAerial = Object.hasOwn(
    aerials,
    `../../courses-src/${folder}/out/aerial-read-width.json`,
  );
  const entries = SOURCES.filter((source) =>
    source.scope === 'aerial' ? hasAerial || hasSheet : hasSheet,
  );
  const root = headed
    ? el('section', 'course-credits', el('h3', '', 'Course sources'))
    : el('div', 'course-credits');
  for (const source of entries) {
    const link = el('a', '', source.credit);
    link.href = source.url;
    const notice = 'license' in source ? el('a', '', source.notice) : el('span', '', source.notice);
    if ('license' in source) (notice as HTMLAnchorElement).href = source.license;
    root.append(el('p', '', link, ' — ', notice));
  }
  if (!hasSheet)
    root.append(
      el('p', '', 'The original Winters road profile has no recorded source attribution.'),
    );
  const data = el('a', '', 'Underlying course data and source records');
  data.href = 'https://github.com/East-Peak/winters-arcade/tree/main/courses-src';
  root.append(el('p', '', data));
  return root;
}

/**
 * The results' way to the credits: a Course sources button for the footer row and a native modal
 * (closed, so out of the card's layout) holding the list. `paint` follows the course on offer.
 */
export function courseSourcesDialog(): {
  readonly trigger: HTMLButtonElement;
  readonly dialog: HTMLDialogElement;
  paint(id: string): void;
} {
  const trigger = el('button', 'btn ghost course-sources-btn', 'Course sources');
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'dialog');
  const heading = el('h2', '', 'Course sources');
  heading.id = 'course-sources-heading';
  heading.tabIndex = -1;
  const close = el('button', 'btn credits-close', COPY.close);
  close.type = 'button';
  const body = el('div', 'credits-body');
  const dialog = el(
    'dialog',
    'credits-panel',
    el('header', 'credits-header', heading, close),
    body,
  );
  dialog.setAttribute('aria-labelledby', heading.id);
  const dismiss = () => dialog.close();
  trigger.addEventListener('click', () => {
    dialog.showModal();
    heading.focus({ preventScroll: true });
  });
  close.addEventListener('click', dismiss);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener('close', () => {
    if (trigger.isConnected) trigger.focus({ preventScroll: true });
  });
  // The keys are the dialog's while it is open: the results behind never hear them.
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  dialog.addEventListener('keyup', (event) => event.stopPropagation());
  dismissOutside(dialog, dismiss);
  return { trigger, dialog, paint: (id) => body.replaceChildren(courseCredits(id, false)) };
}
