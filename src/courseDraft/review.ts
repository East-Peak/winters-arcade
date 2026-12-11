import type { SetPiece } from '../track/course';
import type { Draft } from './compile';
import { gameToReal, sectionSpans } from './mapping';
import { layoutLabels, placeArrows, projector, type Box, type Marker } from './mapview';
import { positionOf } from './pieces';
import type { RoadFile } from './types';

/** The credit the road data's license asks for. */
export const OSM_CREDIT = 'Map data © OpenStreetMap contributors';

const KIND_COLORS: Readonly<Record<string, string>> = {
  rolling: '#8a8f7a',
  'false-flat': '#b3a65f',
  climb: '#b5483a',
  kicker: '#c9792b',
  descent: '#3f7fb0',
};
const FALLBACK_COLOR = '#777777';
const color = (kind: string | undefined): string => KIND_COLORS[kind ?? ''] ?? FALLBACK_COLOR;

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number): string => v.toFixed(1);
const thousands = (v: number): string => Math.round(v).toLocaleString('en-US');
const FEET_PER_M = 3.28084;

/** The road at a real lap metre, position and height interpolated between its points. */
export function pointAt(road: RoadFile, m: number): { lat: number; lon: number; ele: number } {
  const p = road.points;
  const last = p[p.length - 1] as (typeof p)[number];
  if (m >= last.m) return last;
  const i = Math.max(0, Math.floor(m / road.step_m));
  const a = p[i] as (typeof p)[number];
  const b = p[i + 1] as (typeof p)[number];
  const t = (m - a.m) / (b.m - a.m);
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lon: a.lon + (b.lon - a.lon) * t,
    ele: a.ele + (b.ele - a.ele) * t,
  };
}

export interface ReviewInput {
  readonly draft: Draft;
  readonly road: RoadFile;
  readonly flags: readonly string[];
  /** The credit line for the road data; the OpenStreetMap one unless the road came from elsewhere. */
  readonly credit?: string;
}

const MAP = { w: 640, h: 440, pad: 30 };
const ARROWS = 8;
const TICK_MILES = 5;

const kindOf = (draft: Draft, sectorName: string): string | undefined =>
  draft.sections.find((s) => s.id === sectorName)?.kind;
const miles = (draft: Draft, m: number): string => (m / draft.metresPerMile).toFixed(1);

function mapSvg({ draft, road }: ReviewInput): string {
  const at = projector(road.points, MAP.w, MAP.h, MAP.pad);
  const xy = (m: number): { x: number; y: number } => at(pointAt(road, m));
  const obstacles: Box[] = [];

  const lines = sectionSpans(draft.sectors).map((s) => {
    const pts = road.points.filter((p) => p.m > s.realStartM && p.m < s.realEndM);
    const line = [pointAt(road, s.realStartM), ...pts, pointAt(road, s.realEndM)]
      .map((p) => {
        const q = at(p);
        return `${n(q.x)},${n(q.y)}`;
      })
      .join(' ');
    return `<polyline points="${line}" fill="none" stroke="${color(kindOf(draft, s.name))}" stroke-width="3" stroke-linecap="round"><title>${esc(draft.sections.find((c) => c.id === s.name)?.name ?? s.name)}</title></polyline>`;
  });

  const ticks: string[] = [];
  const step = TICK_MILES * draft.metresPerMile;
  for (let m = step; m < draft.lapRealM; m += step) {
    const [a, b, p] = [xy(m - 60), xy(m + 60), xy(m)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [-(b.y - a.y) / len, (b.x - a.x) / len];
    const label = `${Math.round(m / draft.metresPerMile)} mi`;
    const [lx, ly] = [p.x + nx * 16, p.y + ny * 16 + 3];
    obstacles.push({ x0: lx - 14, y0: ly - 10, x1: lx + 14, y1: ly + 3 });
    ticks.push(
      `<g class="tick"><line x1="${n(p.x - nx * 5)}" y1="${n(p.y - ny * 5)}" x2="${n(p.x + nx * 9)}" y2="${n(p.y + ny * 9)}" stroke="#222"/><text x="${n(lx)}" y="${n(ly)}" text-anchor="middle">${label}</text></g>`,
    );
  }

  const badges = sectionSpans(draft.sectors).map((s, i) => {
    const p = xy((s.realStartM + s.realEndM) / 2);
    obstacles.push({ x0: p.x - 9, y0: p.y - 9, x1: p.x + 9, y1: p.y + 9 });
    return `<g class="badge"><circle cx="${n(p.x)}" cy="${n(p.y)}" r="8"/><text x="${n(p.x)}" y="${n(p.y + 3)}" text-anchor="middle">${i + 1}</text></g>`;
  });

  const kom = draft.pieces.find((p) => p.kind === 'kom') as { at: number } | undefined;
  const places: { real: number; text: string; cls: string }[] = [
    { real: 0, text: 'Start', cls: 'start' },
    { real: draft.anchors['feed']?.realM ?? 0, text: 'Feed', cls: 'feed' },
    ...(kom ? [{ real: gameToReal(draft.sectors, kom.at), text: 'KOM', cls: 'kom' }] : []),
    { real: draft.finish.realM, text: 'Finish', cls: 'finish' },
    ...draft.landmarks.map((l) => ({ real: l.realM, text: l.name, cls: 'landmark' })),
  ];
  const markers: Marker[] = places.map((p) => ({ ...xy(p.real), text: p.text }));
  const dots = places.map(
    (p, i) =>
      `<g class="mark ${p.cls}" data-real-m="${Math.round(p.real)}"><circle cx="${n((markers[i] as Marker).x)}" cy="${n((markers[i] as Marker).y)}" r="4.5"/></g>`,
  );
  const placedLabels = layoutLabels(
    markers,
    MAP,
    obstacles,
    road.points.map((p) => at(p)),
  );
  const arrowAts = placeArrows(ARROWS, draft.lapRealM, xy, [
    ...obstacles,
    ...placedLabels.map((l) => l.box),
    ...markers.map((q) => ({ x0: q.x - 6, y0: q.y - 6, x1: q.x + 6, y1: q.y + 6 })),
  ]);
  const arrows = arrowAts.map((m) => {
    const [a, b, p] = [xy(m - 60), xy(m + 60), xy(m)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len];
    const pts = [
      [p.x + ux * 7, p.y + uy * 7],
      [p.x - ux * 5 - uy * 5, p.y - uy * 5 + ux * 5],
      [p.x - ux * 5 + uy * 5, p.y - uy * 5 - ux * 5],
    ];
    return `<polygon class="arrow" points="${pts.map(([x, y]) => `${n(x as number)},${n(y as number)}`).join(' ')}"/>`;
  });

  const labels = placedLabels.map(
    (l) =>
      `${l.leader ? `<line class="leader" x1="${n(l.leader.x1)}" y1="${n(l.leader.y1)}" x2="${n(l.leader.x2)}" y2="${n(l.leader.y2)}"/>` : ''}<text class="label" x="${n(l.tx)}" y="${n(l.ty)}" text-anchor="${l.anchor}">${esc(l.text)}</text>`,
  );

  return `<svg class="map" viewBox="0 0 ${MAP.w} ${MAP.h}" role="img" aria-label="The real route drawn as a plain line map"><g class="route">${lines.join('')}</g>${arrows.join('')}${ticks.join('')}${badges.join('')}${dots.join('')}${labels.join('')}</svg>`;
}

function keyHtml(draft: Draft): string {
  const kinds = [...new Set(draft.sections.map((s) => s.kind))];
  const legend = kinds
    .map((k) => `<li><span class="sw" style="background:${color(k)}"></span>${esc(k)}</li>`)
    .join('');
  const rows = sectionSpans(draft.sectors).map((s, i) => {
    const section = draft.sections.find((c) => c.id === s.name);
    return `<li><b>${i + 1}</b> ${esc(section?.name ?? s.name)} <span>${esc(section?.kind ?? '')}, mi ${miles(draft, s.realStartM)} to ${miles(draft, s.realEndM)}</span></li>`;
  });
  return `<div class="key"><p>Ridden ${esc(draft.direction)}. The arrows point the way; ticks mark every ${TICK_MILES} miles.</p><ul class="legend">${legend}</ul><ol class="sections">${rows.join('')}</ol></div>`;
}

const W = 920;
const PLOT = { l: 50, r: 910 };

function profileSvg({ draft, road }: ReviewInput): string {
  const [t, b] = [58, 190];
  const eles = road.points.map((p) => p.ele);
  const [lo, hi] = [Math.min(...eles), Math.max(...eles)];
  const x = (m: number): number => PLOT.l + (m / draft.lapRealM) * (PLOT.r - PLOT.l);
  const y = (e: number): number => t + (1 - (e - lo) / (hi - lo || 1)) * (b - t);
  const out: string[] = [];
  sectionSpans(draft.sectors).forEach((s, i) => {
    const [x0, x1] = [x(s.realStartM), x(s.realEndM)];
    out.push(
      `<rect class="band" x="${n(x0)}" y="${t}" width="${n(x1 - x0)}" height="${b - t}" fill="${color(kindOf(draft, s.name))}" opacity="0.18"/><text x="${n((x0 + x1) / 2)}" y="${t + 11}" text-anchor="middle">${i + 1}</text>`,
    );
  });
  const line = road.points.map((p) => `${n(x(p.m))},${n(y(p.ele))}`).join(' ');
  out.push(`<polyline points="${line}" fill="none" stroke="#222" stroke-width="1.5"/>`);
  draft.climbs.forEach((c, i) => {
    const [x0, x1] = [x(c.footM), x(c.summitM)];
    out.push(
      `<rect class="climb" x="${n(x0)}" y="${t - 8}" width="${n(x1 - x0)}" height="3" fill="${color('climb')}"/><text x="${n((x0 + x1) / 2)}" y="${14 + (i % 2) * 12}" text-anchor="middle">${esc(c.name)}</text>`,
    );
  });
  const rule = (m: number, label: string, anchor: string, dash = ''): string =>
    `<line x1="${n(x(m))}" y1="${t - 14}" x2="${n(x(m))}" y2="${b}" stroke="#222"${dash}/><text x="${n(x(m))}" y="${t - 18}" text-anchor="${anchor}">${label}</text>`;
  out.push(
    rule(0, 'Start', 'start'),
    rule(draft.finish.realM, 'Finish', 'middle', ' stroke-dasharray="4 3"'),
    rule(draft.lapRealM, 'Lap line', 'end'),
  );
  const mile = draft.metresPerMile;
  for (let k = 0; k * mile <= draft.lapRealM; k++) {
    const major = k % TICK_MILES === 0;
    const px = x(k * mile);
    out.push(
      `<line x1="${n(px)}" y1="${b}" x2="${n(px)}" y2="${b + (major ? 7 : 3)}" stroke="#222"/>`,
    );
    if (major) {
      out.push(
        `<text x="${n(px)}" y="${b + 19}" text-anchor="middle">${k} mi</text><text x="${n(px)}" y="${b + 31}" text-anchor="middle">${thousands(k * mile)} m</text>`,
      );
    }
  }
  out.push(
    `<text x="${PLOT.l - 4}" y="${t + 4}" text-anchor="end">${Math.round(hi)} m</text><text x="${PLOT.l - 4}" y="${t + 15}" text-anchor="end">${Math.round(hi * FEET_PER_M)} ft</text>`,
    `<text x="${PLOT.l - 4}" y="${b - 8}" text-anchor="end">${Math.round(lo)} m</text><text x="${PLOT.l - 4}" y="${b + 3}" text-anchor="end">${Math.round(lo * FEET_PER_M)} ft</text>`,
    `<text x="${PLOT.r}" y="${b + 45}" text-anchor="end">Along the lap: miles of the course, and real metres. The lap is ${thousands(draft.lapRealM)} m.</text>`,
  );
  return `<svg class="profile" viewBox="0 0 ${W} 250" role="img" aria-label="Height profile of one lap">${out.join('')}</svg>`;
}

function glyph(p: SetPiece, x: (g: number) => number): string {
  const label = `<title>${esc(p.kind)} ${esc(p.id)} at ${positionOf(p)} m</title>`;
  const cls = `piece ${p.kind}`;
  switch (p.kind) {
    case 'feed':
    case 'pad':
    case 'bales': {
      const [a, b] = p.kind === 'feed' ? [p.start, p.end] : [p.from, p.to];
      return `<g class="${cls}"><rect x="${n(x(a))}" y="8" width="${n(Math.max(2, x(b) - x(a)))}" height="22" rx="2"/>${label}</g>`;
    }
    case 'cup':
      return `<g class="${cls}"><circle cx="${n(x(p.at))}" cy="19" r="5"/>${label}</g>`;
    case 'kom':
      return `<g class="${cls}"><polygon points="${n(x(p.at) - 7)},30 ${n(x(p.at) + 7)},30 ${n(x(p.at))},6"/>${label}</g>`;
    default:
      return `<g class="${cls}"><rect x="${n(x(p.at) - 2)}" y="4" width="4" height="30"/>${label}</g>`;
  }
}

function stripsSvg({ draft }: ReviewInput): string {
  const x = (g: number): number => PLOT.l + (g / draft.lapGameM) * (PLOT.r - PLOT.l);
  const sectors = sectionSpans(draft.sectors).map((s, i) => {
    const [x0, x1] = [x(s.gameStart), x(s.gameEnd)];
    return `<rect class="sector" x="${n(x0)}" y="26" width="${n(x1 - x0)}" height="30" fill="${color(kindOf(draft, s.name))}" opacity="0.55" stroke="#fff"><title>${esc(draft.sections.find((c) => c.id === s.name)?.name ?? s.name)}: game ${s.gameStart} to ${s.gameEnd}, real ${s.realStartM} to ${s.realEndM}</title></rect><text x="${n((x0 + x1) / 2)}" y="45" text-anchor="middle">${i + 1}</text>`;
  });
  const pieces = draft.pieces.map((p) => glyph(p, x));
  const rule = (g: number, label: string, anchor: string): string =>
    `<line x1="${n(x(g))}" y1="16" x2="${n(x(g))}" y2="104" stroke="#222" stroke-dasharray="4 3"/><text x="${n(x(g))}" y="12" text-anchor="${anchor}">${label}</text>`;
  const ticks: string[] = [];
  for (let g = 0; g <= draft.lapGameM; g += 1000) {
    ticks.push(
      `<line x1="${n(x(g))}" y1="104" x2="${n(x(g))}" y2="110" stroke="#222"/><text x="${n(x(g))}" y="122" text-anchor="middle">${thousands(g)} m</text>`,
    );
  }
  return `<svg class="strips" viewBox="0 0 ${W} 150" role="img" aria-label="Sectors and pieces along the game lap">${sectors.join('')}<g transform="translate(0,64)">${pieces.join('')}</g>${rule(0, 'Start', 'start')}${rule(draft.finish.gameM, 'Finish', 'middle')}${rule(draft.lapGameM, 'Lap line', 'end')}${ticks.join('')}<text x="${PLOT.r}" y="142" text-anchor="end">Game metres along the lap: ${draft.lapGameM} m; finish at ${draft.finish.gameM} m</text></svg>`;
}

const CSS = `body{font:14px/1.4 system-ui,sans-serif;margin:24px auto;max-width:960px;color:#222;background:#fafaf7}
h1{font-size:22px;margin:0}h2{font-size:15px;margin:22px 0 6px}svg{width:100%;height:auto;background:#fff;border:1px solid #ddd}
svg text{font-size:10px;fill:#333}.mapwrap{display:flex;gap:12px;align-items:flex-start}.mapwrap svg{flex:1 1 640px}.key{flex:0 0 250px;font-size:12px}
.key ul,.key ol{margin:6px 0;padding:0;list-style:none}.key li{margin:2px 0}.sw{display:inline-block;width:14px;height:6px;margin-right:6px;vertical-align:middle}
.key li span:not(.sw){color:#666}.arrow{fill:#222;stroke:#fff;stroke-width:1}.badge circle{fill:#fff;stroke:#222}.badge text{font-weight:bold}
.mark circle{fill:#222;stroke:#fff}.mark.finish circle{fill:#b5483a}.mark.feed circle{fill:#3f7fb0}.mark.kom circle{fill:#c9792b}.label{font-size:11px;font-weight:bold}.leader{stroke:#555;stroke-width:0.8}
.piece rect,.piece circle,.piece polygon{fill:#444}.piece.feed rect{fill:#3f7fb0}.piece.pad rect{fill:#c9792b}.piece.kom polygon{fill:#b5483a}.piece.finish rect,.piece.kite rect{fill:#b5483a}
.card{border:1px solid #ccc;padding:10px 14px;background:#fff}.card p{margin:2px 0}.credit{margin-top:24px;font-size:12px;color:#555}`;

/** The review sheet: one page, no network, the real route beside the proposed course. */
export function renderReview(input: ReviewInput): string {
  const { draft, flags, credit = `${OSM_CREDIT}. Heights: USGS 3D Elevation Program.` } = input;
  const e = draft.event;
  const list = (items: readonly string[]): string =>
    `<ul>${items.length ? items.map((f) => `<li>${esc(f)}</li>`).join('') : '<li>None.</li>'}</ul>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(e.name)}: course draft review</title><style>${CSS}</style></head>
<body>
<h1>${esc(e.name)}: course draft review</h1>
<p>Draft by ${esc(draft.generator)}. One lap ${thousands(draft.lapRealM)} real metres, ${draft.lapGameM} game metres.</p>
<div class="card"><p><strong>${esc(e.name)}</strong></p><p>Put on by ${esc([e.promoter, e.place, e.since].filter(Boolean).join(', '))}.</p>${e.dedication !== undefined ? `<p>${esc(e.dedication)}</p>` : ''}${e.link ? `<p><a href="${esc(e.link)}">${esc(e.link)}</a></p>` : ''}</div>
<h2>The real route</h2>
<div class="mapwrap">${mapSvg(input)}${keyHtml(draft)}</div>
<h2>Height profile</h2>
${profileSvg(input)}
<h2>Sectors and pieces, game metres along the lap</h2>
${stripsSvg(input)}
<h2>Flags</h2>
${list(flags)}
${draft.notes.length ? `<h2>Notes</h2>${list(draft.notes)}` : ''}
<p class="credit">${esc(credit)}</p>
</body></html>
`;
}
