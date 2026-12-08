import type { SetPiece } from '../track/course';
import type { Draft } from './compile';
import { gameToReal } from './mapping';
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

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number): string => v.toFixed(1);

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
  /** Section kind by sector name, for colors. */
  readonly kinds: Readonly<Record<string, string>>;
  readonly flags: readonly string[];
  /** The credit line for the road data; the OpenStreetMap one unless the road came from elsewhere. */
  readonly credit?: string;
}

const MAP = { w: 640, h: 440, pad: 24 };
const STRIP_W = 920;

function mapSvg({ draft, road, kinds }: ReviewInput): string {
  const lat0 = (road.points[0] as { lat: number }).lat;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = road.points.map((p) => p.lon * k);
  const ys = road.points.map((p) => -p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min(
    (MAP.w - 2 * MAP.pad) / (x1 - x0 || 1),
    (MAP.h - 2 * MAP.pad) / (y1 - y0 || 1),
  );
  const at = (p: { lat: number; lon: number }): string =>
    `${n(MAP.pad + (p.lon * k - x0) * scale)},${n(MAP.pad + (-p.lat - y0) * scale)}`;
  const lines = draft.sectors.map((s) => {
    const pts = road.points.filter((p) => p.m >= s.realStartM && p.m <= s.realEndM);
    const line = [pointAt(road, s.realStartM), ...pts, pointAt(road, s.realEndM)].map(at).join(' ');
    const color = KIND_COLORS[kinds[s.name] ?? ''] ?? FALLBACK_COLOR;
    return `<polyline points="${line}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round"><title>${esc(s.name)}</title></polyline>`;
  });
  const dot = (m: number, cls: string, label: string): string => {
    const [x, y] = at(pointAt(road, m)).split(',');
    return `<g class="mark ${cls}"><circle cx="${x}" cy="${y}" r="5"/><text x="${Number(x) + 8}" y="${Number(y) - 6}">${esc(label)}</text></g>`;
  };
  const marks = [
    dot(0, 'start', 'Start'),
    ...draft.pieces
      .filter((p) => p.kind === 'finish' || p.kind === 'feed' || p.kind === 'kom')
      .map((p) =>
        dot(
          gameToReal(draft.sectors, p.kind === 'feed' ? p.handUp : (p as { at: number }).at),
          p.kind,
          p.kind === 'kom' ? 'KOM' : p.kind === 'feed' ? 'Feed' : 'Finish',
        ),
      ),
    ...Object.entries(draft.anchors)
      .filter(([name]) => name.startsWith('landmark:'))
      .map(([name, a]) => dot(a.realM, 'landmark', name.slice(9))),
  ];
  return `<svg class="map" viewBox="0 0 ${MAP.w} ${MAP.h}" role="img" aria-label="The real route drawn as a plain line map"><g class="route">${lines.join('')}</g>${marks.join('')}</svg>`;
}

function profileSvg({ draft, road, kinds }: ReviewInput): string {
  const w = STRIP_W;
  const h = 170;
  const eles = road.points.map((p) => p.ele);
  const [lo, hi] = [Math.min(...eles), Math.max(...eles)];
  const x = (m: number): number => (m / draft.lapRealM) * w;
  const y = (e: number): number => 10 + (1 - (e - lo) / (hi - lo || 1)) * (h - 30);
  const bands = draft.sectors.map(
    (s) =>
      `<rect x="${n(x(s.realStartM))}" y="0" width="${n(x(s.realEndM) - x(s.realStartM))}" height="${h - 20}" fill="${KIND_COLORS[kinds[s.name] ?? ''] ?? FALLBACK_COLOR}" opacity="0.18"/>`,
  );
  const line = road.points.map((p) => `${n(x(p.m))},${n(y(p.ele))}`).join(' ');
  return `<svg class="profile" viewBox="0 0 ${w} ${h}" role="img" aria-label="Height profile of one lap">${bands.join('')}<polyline points="${line}" fill="none" stroke="#222" stroke-width="1.5"/><text x="2" y="${h - 4}">${Math.round(lo)} m low, ${Math.round(hi)} m high; the lap is ${Math.round(draft.lapRealM)} m long</text></svg>`;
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

function stripsSvg({ draft, kinds }: ReviewInput): string {
  const x = (g: number): number => (g / draft.lapGameM) * STRIP_W;
  const sectors = draft.sectors.map(
    (s) =>
      `<g><rect class="sector" x="${n(x(s.gameStart))}" y="0" width="${n(x(s.gameEnd) - x(s.gameStart))}" height="34" fill="${KIND_COLORS[kinds[s.name] ?? ''] ?? FALLBACK_COLOR}" opacity="0.55" stroke="#fff"><title>${esc(s.name)}: game ${s.gameStart} to ${s.gameEnd}, real ${s.realStartM} to ${s.realEndM}</title></rect></g>`,
  );
  const labels = draft.sectors.map(
    (s, i) => `<text x="${n(x(s.gameStart) + 3)}" y="${i % 2 ? 58 : 46}">${esc(s.name)}</text>`,
  );
  const pieces = draft.pieces.map((p) => glyph(p, x));
  return `<svg class="strips" viewBox="0 0 ${STRIP_W} 130" role="img" aria-label="Sectors and pieces along the game lap">${sectors.join('')}${labels.join('')}<g transform="translate(0,72)">${pieces.join('')}</g><text x="2" y="124">game lap: ${draft.lapGameM} m; finish at ${draft.finish.gameM} m</text></svg>`;
}

const CSS = `body{font:14px/1.4 system-ui,sans-serif;margin:24px auto;max-width:960px;color:#222;background:#fafaf7}
h1{font-size:22px;margin:0}h2{font-size:15px;margin:22px 0 6px}svg{width:100%;height:auto;background:#fff;border:1px solid #ddd}
svg text{font-size:10px;fill:#333}.mark circle{fill:#222}.mark.finish circle{fill:#b5483a}.mark.feed circle{fill:#3f7fb0}.mark.kom circle{fill:#c9792b}
.piece rect,.piece circle,.piece polygon{fill:#444}.piece.feed rect{fill:#3f7fb0}.piece.pad rect{fill:#c9792b}.piece.kom polygon{fill:#b5483a}.piece.finish rect,.piece.kite rect{fill:#b5483a}
.card{border:1px solid #ccc;padding:10px 14px;background:#fff}.card p{margin:2px 0}.credit{margin-top:24px;font-size:12px;color:#555}`;

/** The review sheet: one page, no network, the real route beside the proposed course. */
export function renderReview(input: ReviewInput): string {
  const { draft, flags, credit = `${OSM_CREDIT}. Heights: USGS 3D Elevation Program.` } = input;
  const e = draft.event;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(e.name)}: course draft review</title><style>${CSS}</style></head>
<body>
<h1>${esc(e.name)}: course draft review</h1>
<p>Draft by ${esc(draft.generator)}. One lap ${Math.round(draft.lapRealM)} real metres, ${draft.lapGameM} game metres, ridden ${esc(draft.direction)}.</p>
<div class="card"><p><strong>${esc(e.name)}</strong></p><p>Put on by ${esc([e.promoter, e.place, e.since].filter(Boolean).join(', '))}.</p>${e.link ? `<p><a href="${esc(e.link)}">${esc(e.link)}</a></p>` : ''}</div>
<h2>The real route</h2>
${mapSvg(input)}
<h2>Height profile, real metres along the lap</h2>
${profileSvg(input)}
<h2>Sectors and pieces, game metres along the lap</h2>
${stripsSvg(input)}
<h2>Flags</h2>
<ul>${flags.length ? flags.map((f) => `<li>${esc(f)}</li>`).join('') : '<li>None.</li>'}</ul>
<p class="credit">${esc(credit)}</p>
</body></html>
`;
}
