/** The review page for a course sheet: one self-contained HTML file, no scripts, inline SVG. */
import type { Sheet, SheetPoint } from './sheet';
import { characterHtml } from './characterReport';
import { ROSE_POINTS, type WindowStats } from './weather';

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
const e = escapeHtml;

/** Where to read about a source id such as `osm:way/6` or `wikidata:Q7`. */
export function sourceLink(id: string): string | null {
  const osm = /^osm:(node|way|relation)\/(\d+)/.exec(id);
  if (osm) return `https://www.openstreetmap.org/${osm[1]}/${osm[2]}`;
  const wd = /^wikidata:(Q\d+)(?:#\d+)?$/.exec(id);
  return wd ? `https://www.wikidata.org/wiki/${wd[1]}` : null;
}

const LINK_HOSTS = new Set([
  'www.openstreetmap.org',
  'www.wikidata.org',
  'commons.wikimedia.org',
  'imagery.nationalmap.gov',
  'open-meteo.com',
  'www.mrlc.gov',
  'www.usgs.gov',
  'creativecommons.org',
]);

/** A link that came from outside is used only if it is https on a host we know; else null. */
export function safeLink(url: string | null | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const ok = LINK_HOSTS.has(u.hostname) || /^[a-z-]{2,12}\.wikipedia\.org$/.test(u.hostname);
  return ok ? u.href : null;
}
/** An anchor when the link is allowed, else the text alone. */
const anchor = (url: string | null | undefined, text: string): string => {
  const href = safeLink(url);
  return href ? `<a href="${e(href)}">${e(text)}</a>` : e(url ?? text);
};

const miles = (m: number): string => `${(m / 1609.344).toFixed(2)} mi`;
const unavailableNote = (what: string, reason: string): string =>
  `<p class="note">${e(what)} unavailable: ${e(reason)}</p>`;
const isGone = (p: unknown): p is { unavailable: string } =>
  typeof p === 'object' && p !== null && 'unavailable' in p;
const num = (v: number | null | undefined, unit = ''): string =>
  v == null ? 'unknown' : `${v}${unit}`;

/** Distance to the coast, by band: within 1 km, within 3 km, within 5 km. Nearer is darker. */
const SEA_BANDS: readonly { maxM: number; label: string; color: string }[] = [
  { maxM: 1000, label: 'sea under 1 km', color: '#1f5f99' },
  { maxM: 3000, label: 'sea 1 to 3 km', color: '#6fa5d0' },
  { maxM: 5000, label: 'sea 3 to 5 km', color: '#c4d9ea' },
];
const seaBand = (m: number): (typeof SEA_BANDS)[number] | undefined =>
  SEA_BANDS.find((b) => m <= b.maxM);
const hasSea = (sheet: Sheet): sheet is Sheet & { sea: NonNullable<Sheet['sea']> & object } =>
  !!sheet.sea && !isGone(sheet.sea);

const DENSITY_COLOR: Record<string, string> = {
  bare: '#ece7d6',
  sparse: '#d3dca6',
  scattered: '#a9c77b',
  wooded: '#5f9b55',
  dense: '#2c6a3b',
};
const WIND_COLOR: Record<string, string> = {
  headwind: '#c0502a',
  tailwind: '#2a6fb0',
  crosswind: '#b9b4a8',
};

function roseSvg(w: WindowStats): string {
  const size = 220;
  const c = size / 2;
  const max = Math.max(0.0001, ...ROSE_POINTS.map((p) => w.roseFrom[p] ?? 0));
  const petals = ROSE_POINTS.map((p, i) => {
    const share = w.roseFrom[p] ?? 0;
    const r = 18 + (share / max) * 80;
    const a0 = ((i * 22.5 - 11.25 - 90) * Math.PI) / 180;
    const a1 = ((i * 22.5 + 11.25 - 90) * Math.PI) / 180;
    const pt = (a: number): string =>
      `${(c + r * Math.cos(a)).toFixed(1)},${(c + r * Math.sin(a)).toFixed(1)}`;
    const top = w.prevailing?.from === p;
    return `<path d="M${c},${c} L${pt(a0)} A${r.toFixed(1)},${r.toFixed(1)} 0 0 1 ${pt(a1)} Z" fill="${top ? '#c0502a' : '#8aa0b8'}" stroke="#fff" stroke-width="1"><title>from ${p}: ${(share * 100).toFixed(0)}%</title></path>`;
  }).join('');
  const labels = [
    ['N', c, 14],
    ['E', size - 8, c + 4],
    ['S', c, size - 5],
    ['W', 8, c + 4],
  ]
    .map(
      ([t, x, y]) =>
        `<text x="${x}" y="${y}" text-anchor="middle" font-size="11" fill="#555">${t}</text>`,
    )
    .join('');
  return `<svg class="rose" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Wind rose: share of hours the wind comes from each direction">${petals}${labels}</svg>`;
}

const clockHour = (hour: number): string => {
  const minutes = Math.round(hour * 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
};

function windowBlock(title: string, w: WindowStats & { hours: readonly [number, number] }): string {
  const p = w.prevailing;
  return `<div class="rosebox"><h3>${e(title)} (${clockHour(w.hours[0])} to ${clockHour(w.hours[1])})</h3>${roseSvg(w)}
<p>Wind ${num(w.windMph.mean, ' mph')} mean (10th to 90th percentile ${num(w.windMph.p10)} to ${num(w.windMph.p90)}), gusts ${num(w.gustMph.mean, ' mph')} mean (up to ${num(w.gustMph.p90)}). ${
    p
      ? `Prevailing from ${e(p.from)}, ${(p.share * 100).toFixed(0)}% of hours.`
      : 'No wind readings.'
  }</p></div>`;
}

function stripChart(sheet: Sheet): string {
  const len = sheet.route.lengthM;
  const left = 90;
  const width = 1000;
  const rowH = 22;
  const x = (m: number): number => left + (Math.max(0, Math.min(len, m)) / len) * width;
  const rows: { label: string; color: (p: SheetPoint) => [string, string] | null }[] = [
    {
      label: 'Trees, left',
      color: (p) =>
        p.trees
          ? [
              DENSITY_COLOR[p.trees.left.density ?? ''] ?? '#fff',
              `${p.trees.left.density ?? 'unknown'}, ${num(p.trees.left.canopyPct, '%')} canopy`,
            ]
          : null,
    },
    {
      label: 'Trees, right',
      color: (p) =>
        p.trees
          ? [
              DENSITY_COLOR[p.trees.right.density ?? ''] ?? '#fff',
              `${p.trees.right.density ?? 'unknown'}, ${num(p.trees.right.canopyPct, '%')} canopy`,
            ]
          : null,
    },
    {
      label: 'Wind',
      color: (p) =>
        p.wind
          ? [
              WIND_COLOR[p.wind.race.type] ?? '#fff',
              `${p.wind.race.type}${p.wind.race.fromSide ? ` from the ${p.wind.race.fromSide}` : ''}`,
            ]
          : null,
    },
  ];
  if (hasSea(sheet)) {
    rows.push({
      label: 'Sea',
      color: (p) => {
        const band = p.seaM == null ? undefined : seaBand(p.seaM);
        return p.seaM == null || !band ? null : [band.color, `${band.label} (${p.seaM} m)`];
      },
    });
  }
  const cells = rows
    .map(
      (row, ri) =>
        sheet.points
          .map((p) => {
            const c = row.color(p);
            const x0 = x(p.atM - sheet.route.spacingM / 2);
            const x1 = x(p.atM + sheet.route.spacingM / 2);
            const fill = c ? c[0] : '#fff';
            const tip = `${miles(p.atM)}: ${c ? c[1] : 'unknown'}`;
            return `<rect class="cell" x="${x0.toFixed(1)}" y="${ri * rowH + 4}" width="${(x1 - x0).toFixed(1)}" height="${rowH - 3}" fill="${fill}"><title>${e(tip)}</title></rect>`;
          })
          .join('') +
        `<text x="${left - 6}" y="${ri * rowH + 19}" text-anchor="end" font-size="11" fill="#444">${row.label}</text>`,
    )
    .join('');
  const ticks: string[] = [];
  for (let m = 0; m <= len; m += 1609.344 * 2) {
    ticks.push(
      `<text x="${x(m).toFixed(1)}" y="${rows.length * rowH + 18}" text-anchor="middle" font-size="10" fill="#666">${(m / 1609.344).toFixed(0)} mi</text>`,
    );
  }
  const legend = [
    ...Object.entries(DENSITY_COLOR),
    ...Object.entries(WIND_COLOR),
    ...(hasSea(sheet) ? SEA_BANDS.map((b) => [b.label, b.color] as const) : []),
  ]
    .map(([k, v]) => `<span class="sw"><i style="background:${v}"></i>${k}</span>`)
    .join(' ');
  return `<svg viewBox="0 0 ${left + width + 10} ${rows.length * rowH + 26}" width="100%" role="img" aria-label="Tree density each side and wind against the heading, along the route">${cells}${ticks.join('')}</svg><p class="legend">${legend}</p>`;
}

function windCounts(sheet: Sheet, key: 'race' | 'afternoon'): string {
  const counts: Record<string, number> = { headwind: 0, tailwind: 0, crosswind: 0 };
  let n = 0;
  for (const p of sheet.points) {
    if (!p.wind) continue;
    counts[p.wind[key].type] = (counts[p.wind[key].type] ?? 0) + 1;
    n++;
  }
  return n === 0
    ? 'unknown'
    : `${counts['headwind']} head, ${counts['tailwind']} tail, ${counts['crosswind']} cross of ${n} points`;
}

const mile = (m: number): string => (m / 1609.344).toFixed(1);

/** One Conditions line; empty when the course has no sea. */
function seaLine(sheet: Sheet): string {
  if (isGone(sheet.sea)) return `<li><b>Sea</b>: unavailable: ${e(sheet.sea.unavailable)}</li>\n`;
  if (!hasSea(sheet)) return '';
  const s = sheet.sea;
  const where = s.spans.length
    ? s.spans.map(([a, b]) => `mile ${mile(a)} to ${mile(b)}`).join('; ')
    : 'no stretch within 3 km';
  return `<li><b>Sea</b>: ${(s.nearestM / 1000).toFixed(1)} km at the nearest, on the ${e(s.side)}, ${where}</li>\n`;
}

function headline(sheet: Sheet): string {
  const w = sheet.weather;
  if (isGone(w)) return unavailableNote('Weather', w.unavailable);
  const r = w.windows.race;
  const treeWords = (side: 'left' | 'right'): string => {
    const dens = sheet.points
      .map((p) => p.trees?.[side].density)
      .filter((d): d is NonNullable<typeof d> => !!d);
    const mean = sheet.points
      .map((p) => p.trees?.[side].canopyPct)
      .filter((d): d is number => d != null);
    if (mean.length === 0) return 'unknown';
    const woody = dens.filter((d) => d === 'wooded' || d === 'dense').length;
    return `${Math.round(mean.reduce((a, b) => a + b, 0) / mean.length)}% canopy, ${woody} of ${dens.length} points wooded or dense`;
  };
  return `<ul class="facts">
<li><b>Race</b>: ${e(sheet.race.date)}, ${clockHour(sheet.race.hours[0])} to ${clockHour(sheet.race.hours[1])} local (${e(sheet.race.zone)})</li>
<li><b>Wind, race hours</b>: ${num(r.windMph.mean, ' mph')} mean (${num(r.windMph.p10)} to ${num(r.windMph.p90)}), gusts ${num(r.gustMph.mean, ' mph')}, prevailing ${r.prevailing ? `from ${e(r.prevailing.from)}` : 'unknown'}</li>
<li><b>Against the road, race hours</b>: ${windCounts(sheet, 'race')}</li>
<li><b>Against the road, afternoon</b>: ${windCounts(sheet, 'afternoon')}</li>
<li><b>Temperature</b>: mean high ${num(w.meanHighF, ' F')}, mean low ${num(w.meanLowF, ' F')}; measurable rain on ${w.rainyDayShare == null ? 'unknown' : `${Math.round(w.rainyDayShare * 100)}%`} of days (${w.years[0]} to ${w.years[w.years.length - 1]}, ${e(w.window)})</li>
<li><b>Sun</b>: sunrise ${sheet.sun.sunrise ?? 'unknown'}; at ${clockHour(sheet.sun.atStart.hour)} it stands ${sheet.sun.atStart.elevationDeg} degrees up, bearing ${sheet.sun.atStart.azimuthDeg} degrees</li>
<li><b>Trees, left</b>: ${treeWords('left')}</li>
<li><b>Trees, right</b>: ${treeWords('right')}</li>
${seaLine(sheet)}<li><b>Route</b>: ${miles(sheet.route.lengthM)} (${sheet.route.lengthM} m)</li>
</ul>`;
}

function waterTable(sheet: Sheet): string {
  if (isGone(sheet.water)) return unavailableNote('Water', sheet.water.unavailable);
  if (sheet.water.length === 0) return '<p>No named water within 1 km.</p>';
  const rows = sheet.water
    .map(
      (w) =>
        `<tr><td>${e(w.name ?? '(unnamed)')}</td><td>${e(w.kind)}</td><td>${w.nearestM} m</td><td>${e(w.side)}</td><td>${miles(w.atM)}</td><td>${w.spans.map(([a, b]) => `${miles(a)} to ${miles(b)}`).join('; ')}</td></tr>`,
    )
    .join('');
  return `<table><tr><th>Water</th><th>Kind</th><th>Nearest</th><th>Side</th><th>At</th><th>Within 1 km</th></tr>${rows}</table>`;
}

function roadTable(sheet: Sheet): string {
  if (isGone(sheet.roads)) return unavailableNote('Roads', sheet.roads.unavailable);
  const rows = sheet.roads
    .map(
      (r) =>
        `<tr><td>${miles(r.fromM)} to ${miles(r.toM)}</td><td>${e(r.name ?? (r.matched ? '(unnamed)' : 'no road matched'))}</td><td>${e(r.highway ?? 'unknown')}</td><td>${e(r.surface ?? 'unknown')}</td><td>${e(r.smoothness ?? 'unknown')}</td><td>${num(r.lanes)}</td><td>${num(r.width)}</td></tr>`,
    )
    .join('');
  return `<table><tr><th>Stretch</th><th>Road</th><th>Class</th><th>Surface</th><th>Smoothness</th><th>Lanes</th><th>Width</th></tr>${rows}</table><p class="note">Unknown means the map does not say; nothing is assumed.</p>`;
}

function landmarkTable(sheet: Sheet): string {
  const l = sheet.landmarks;
  if (isGone(l)) return unavailableNote('Landmarks', l.unavailable);
  const rows = l.top
    .map((m) => {
      const links = m.sources
        .map((s) => ({ s, href: sourceLink(s) }))
        .filter((x): x is { s: string; href: string } => x.href !== null)
        .map((x) => anchor(x.href, x.s.split('#')[0] as string));
      if (m.wikipedia) links.push(anchor(m.wikipedia, 'Wikipedia'));
      const photo = m.photo
        ? anchor(m.photo.page, `photo (${m.photo.license || 'license unknown'})`)
        : '';
      return `<tr><td>${miles(m.routeM)}${m.exitM !== null ? ` to ${miles(m.exitM)}` : ''}</td><td>${e(m.side)}, ${m.distM} m</td><td>${e(m.name ?? '(unnamed)')}</td><td>${e(m.kind)}</td><td>${m.score}</td><td>${links.join(' ')}</td><td>${photo}</td></tr>`;
    })
    .join('');
  const gone = l.photosUnavailable ? unavailableNote('Photo references', l.photosUnavailable) : '';
  const loose = l.photos.length
    ? `<p class="note">${l.photos.length} more Commons photos lie near the road without a landmark (see sheet.json).</p>`
    : '';
  return `<p>${l.candidates} landmarks after filtering; the top ${l.top.length} in route order, at most three of any kind.</p><table><tr><th>Along</th><th>From road</th><th>Name</th><th>Kind</th><th>Score</th><th>Sources</th><th>Photo (reference only)</th></tr>${rows}</table>${loose}${gone}`;
}

function aerialList(sheet: Sheet): string {
  const items = sheet.aerial
    .map((a) => `<li>${anchor(a.url, `${miles(a.fromM)} to ${miles(a.toM)}`)}</li>`)
    .join('');
  return `<p>Public-domain aerial photos of each 2 km stretch, fetched on opening. Nothing is stored in the repo.</p><ul class="aerial">${items}</ul>`;
}

function byHandBlock(sheet: Sheet): string {
  return `<pre>${e(JSON.stringify(sheet.byHand, null, 2))}</pre>`;
}

function creditsList(sheet: Sheet): string {
  const items = sheet.credits
    .map(
      (c) =>
        `<li><b>${e(c.source)}</b> (${e(c.license)}): ${e(c.credit)}. ${e(c.usedFor)}. ${anchor(c.url, c.url)}</li>`,
    )
    .join('');
  return `<ul>${items}</ul>`;
}

export function renderSheetHtml(sheet: Sheet): string {
  const w = sheet.weather;
  const roses = isGone(w)
    ? ''
    : `<div class="roses">${windowBlock('Race hours', w.windows.race)}${windowBlock('Afternoon', w.windows.afternoon)}</div>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Course sheet: ${e(sheet.name ?? sheet.course)}</title>
<style>
body{font:14px/1.45 system-ui,sans-serif;margin:1.5em auto;max-width:1150px;padding:0 1em;color:#222}
h1{font-size:22px}h2{font-size:17px;margin-top:1.8em;border-bottom:1px solid #ccc}h3{font-size:14px;margin:.2em 0}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:3px 7px;text-align:left;vertical-align:top}
.roses{display:flex;gap:2em;flex-wrap:wrap}.rosebox{max-width:340px}.facts{padding-left:1.2em}
.legend .sw{margin-right:.9em;font-size:12px}.legend i{display:inline-block;width:12px;height:12px;margin-right:4px;vertical-align:-2px;border:1px solid #bbb}
.note{color:#666}pre{background:#f6f6f2;padding:.6em;overflow:auto}
</style></head><body>
<h1>Course sheet: ${e(sheet.name ?? sheet.course)}</h1>
<h2>Conditions</h2>
${sheet.hoursAssumed ? '<p class="note">Hours assumed: visual sun and wind window only, not published race start times.</p>' : ''}
${sheet.seasonAssumed ? '<p class="note">Neutral season: no scheduled date; sun uses a March equinox reference only.</p>' : ''}
${headline(sheet)}
${roses}
${sheet.character ? characterHtml(sheet.character) : ''}
<h2>Along the route</h2>
${stripChart(sheet)}
<h2>Water</h2>
${waterTable(sheet)}
<h2>Roads</h2>
${roadTable(sheet)}
<h2>Landmarks</h2>
${landmarkTable(sheet)}
<h2>Aerial photos</h2>
${aerialList(sheet)}
<h2>By hand</h2>
<p class="note">Written by a person in sheet.json; a rerun keeps it.</p>
${byHandBlock(sheet)}
<h2>Credits</h2>
${creditsList(sheet)}
</body></html>
`;
}
