import { el } from './dom';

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
 * `folded` puts the list behind a Course sources summary (a native details control, closed), for
 * cards with no height to spare; the credits stay in the page and one tap away.
 */
export function courseCredits(id: string, folded = false): HTMLElement {
  const folder = sourceFolder(id);
  const hasSheet = Object.hasOwn(sheets, `../../courses-src/${folder}/out/sheet.json`);
  const hasAerial = Object.hasOwn(
    aerials,
    `../../courses-src/${folder}/out/aerial-read-width.json`,
  );
  const entries = SOURCES.filter((source) =>
    source.scope === 'aerial' ? hasAerial || hasSheet : hasSheet,
  );
  const root = folded
    ? el('details', 'course-credits', el('summary', '', 'Course sources'))
    : el('section', 'course-credits', el('h3', '', 'Course sources'));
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
