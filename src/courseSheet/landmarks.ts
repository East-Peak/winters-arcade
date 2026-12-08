/**
 * Landmarks along the route from OpenStreetMap, Wikidata and Wikimedia Commons: what a rider
 * would notice, with distance along the route, distance from the road and side. Noise the
 * prototype found is filtered, duplicates across sources are merged, and the top list caps how
 * many of one kind it holds so reservoirs do not crowd out barns and bridges.
 */
import { pointEncounters, shapeEncounters, type Ctx, type Place } from './encounters';
import { joinRings, locateOnRoute, type LatLon, type RouteLine, type XY } from './geo';
import type { ReducedElement } from './overpass';

export type { Ctx };

export interface Photo {
  readonly page: string;
  readonly license: string;
}
export interface Candidate {
  id: string;
  name: string | null;
  kind: string;
  source: 'osm' | 'wikidata';
  lat: number;
  lon: number;
  /** Route metres at the closest approach (or where the route enters the feature). */
  s: number;
  exitS: number | null;
  dist: number;
  side: 'left' | 'right' | 'on route';
  weight: number;
  big: boolean;
  wikidata: string | null;
  wikipedia: string | null;
  description: string | null;
  also: string[];
  photo?: Photo;
}

// ---------------------------------------------------------------- what kind of thing

export interface Classified {
  readonly kind: string;
  /** 0 to 5: how much a rider would notice it. */
  readonly weight: number;
  /** Tall or large, so visible from afar (reach 2 km instead of 300 m). */
  readonly big: boolean;
}
type Tags = Readonly<Record<string, string | undefined>>;

const FOOD = new Set(['restaurant', 'cafe', 'pub', 'bar', 'fast_food']);

export function classify(t: Tags): Classified | null {
  const c = (kind: string, weight: number, big = false): Classified => ({ kind, weight, big });
  const mm = t['man_made'];
  if (
    mm &&
    [
      'water_tower',
      'tower',
      'mast',
      'chimney',
      'communications_tower',
      'silo',
      'windmill',
      'lighthouse',
    ].includes(mm)
  )
    return c(mm, 4, true);
  if (t['power'] === 'generator' && t['generator:source'] === 'wind')
    return c('wind turbine', 4, true);
  if (t['waterway'] === 'dam' || mm === 'dam') return c('dam', 5, true);
  if (t['natural'] === 'water' && t['water'] === 'reservoir') return c('reservoir', 5, true);
  if (t['natural'] === 'peak' || t['natural'] === 'saddle') return c(t['natural'], 4, true);
  if (t['natural'] === 'cliff' || t['natural'] === 'rock') return c(t['natural'], 1.5);
  if (t['natural'] === 'spring') return c('spring', 1);
  if (mm === 'bridge' || t['bridge'] === 'yes' || t['bridge'] === 'viaduct')
    return c('bridge', 2.5);
  if ((t['tunnel'] === 'yes' || t['tunnel'] === 'culvert') && t['highway']) return c('tunnel', 2);
  if (
    mm &&
    ['water_works', 'storage_tank', 'water_well', 'pumping_station', 'surveillance'].includes(mm)
  )
    return c(mm, 1);
  if (t['leisure'] === 'golf_course') return c('golf course', 4.5, true);
  if (t['boundary'] === 'protected_area' || t['boundary'] === 'national_park')
    return c('protected area', 4, true);
  if (t['leisure'] === 'nature_reserve') return c('nature reserve', 3.5, true);
  if (t['leisure'] === 'park') return c('park', 3, true);
  if (
    t['leisure'] &&
    ['playground', 'pitch', 'stadium', 'sports_centre', 'swimming_pool'].includes(t['leisure'])
  )
    return c(t['leisure'], 1);
  if (t['highway'] === 'trailhead') return c('trailhead', 3.5);
  if (
    t['tourism'] &&
    ['viewpoint', 'attraction', 'picnic_site', 'camp_site', 'museum', 'information'].includes(
      t['tourism'],
    )
  ) {
    return c(t['tourism'], t['tourism'] === 'information' ? 0.5 : 3.5);
  }
  if (t['historic']) return c(`historic ${t['historic']}`, 3);
  const am = t['amenity'];
  if (am === 'fire_station') return c('fire station', 4);
  if (am === 'school') return c('school', 3.5);
  if (am === 'place_of_worship') return c('place of worship', 3);
  if (
    am &&
    (FOOD.has(am) ||
      [
        'fuel',
        'bicycle_rental',
        'community_centre',
        'townhall',
        'library',
        'police',
        'hospital',
      ].includes(am))
  )
    return c(am, 2.5);
  if (
    am &&
    ['toilets', 'drinking_water', 'parking', 'bench', 'shelter', 'waste_basket'].includes(am)
  )
    return c(am, 0.3);
  if (t['shop'])
    return c(
      `shop ${t['shop']}`,
      ['convenience', 'general', 'supermarket', 'farm', 'deli'].includes(t['shop']) ? 3 : 1.5,
    );
  if (
    t['building'] &&
    [
      'barn',
      'farm',
      'church',
      'stable',
      'farm_auxiliary',
      'chapel',
      'cathedral',
      'greenhouse',
      'silo',
    ].includes(t['building'])
  )
    return c(`building ${t['building']}`, 2);
  if (t['landuse'] && ['orchard', 'vineyard', 'cemetery', 'quarry'].includes(t['landuse']))
    return c(t['landuse'], 2.5, true);
  if (
    t['place'] &&
    ['town', 'village', 'hamlet', 'suburb', 'neighbourhood', 'locality'].includes(t['place'])
  )
    return c(`place ${t['place']}`, 3.5, true);
  if (t['barrier'] === 'cattle_grid' || t['barrier'] === 'toll_booth')
    return c(t['barrier'].replace('_', ' '), 2.5);
  if (t['barrier'] === 'gate' || t['barrier'] === 'lift_gate') return c('gate', 0.8);
  if (t['highway'] === 'traffic_signals') return c('traffic signals', 1);
  if (t['highway'] && ['stop', 'mini_roundabout', 'give_way'].includes(t['highway']))
    return c(t['highway'].replace('_', ' '), 0.6);
  if (t['power'] && ['tower', 'pole', 'line', 'minor_line'].includes(t['power']))
    return c(`power ${t['power']}`, 0.6);
  if (
    t['railway'] &&
    ['station', 'halt', 'rail', 'light_rail', 'level_crossing'].includes(t['railway'])
  )
    return c(`railway ${t['railway']}`, 2.5);
  if (t['building'] && t['name']) return c('building (named)', 1.5);
  if (t['wikidata']) return c('tagged wikidata', 2);
  return null;
}

/** Things that only count when the road runs over them. */
const ON_ROAD = new Set([
  'bridge',
  'tunnel',
  'cattle grid',
  'toll booth',
  'railway level_crossing',
]);

// ---------------------------------------------------------------- locating against the route

/** The one nearest place on the route (used where a single answer is wanted). */
function locatePoint(ctx: Ctx, p: LatLon): Place {
  const l = locateOnRoute(ctx.route, ctx.plane, p);
  return { dist: l.dist, s: l.s, side: l.side, lat: p.lat, lon: p.lon, exitS: null };
}

function crossings(ctx: Ctx, line: XY[]): XY[] {
  const out: XY[] = [];
  const rp = ctx.route.pts.map((p) => ctx.plane.xy(p.lat, p.lon));
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i] as XY;
    const b = line[i + 1] as XY;
    const r: XY = [b[0] - a[0], b[1] - a[1]];
    for (let j = 0; j + 1 < rp.length; j++) {
      const c = rp[j] as XY;
      const d = rp[j + 1] as XY;
      const sv: XY = [d[0] - c[0], d[1] - c[1]];
      const den = r[0] * sv[1] - r[1] * sv[0];
      if (Math.abs(den) < 1e-9) continue;
      const t = ((c[0] - a[0]) * sv[1] - (c[1] - a[1]) * sv[0]) / den;
      const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push([a[0] + r[0] * t, a[1] + r[1] * t]);
    }
  }
  return out;
}

// ---------------------------------------------------------------- OpenStreetMap

const LINEAR_TAGS = ['highway', 'power', 'railway', 'waterway', 'barrier'];

/** An OpenStreetMap `lang:Title` tag as an https link on that language's Wikipedia, or null. */
export function wikipediaUrl(tag: string | undefined): string | null {
  const m = /^([a-z-]{2,12}):(.+)$/s.exec(tag ?? '');
  if (
    !m ||
    ['javascript', 'data', 'vbscript', 'file', 'http', 'https', 'blob'].includes(m[1] as string)
  ) {
    return null;
  }
  const title = (m[2] as string).trim().replace(/ /g, '_');
  return title ? `https://${m[1]}.wikipedia.org/wiki/${encodeURIComponent(title)}` : null;
}

export function osmCandidates(elements: readonly ReducedElement[], ctx: Ctx): Candidate[] {
  const out: Candidate[] = [];
  const xy = (g: [number, number][]): XY[] => g.map(([la, lo]) => ctx.plane.xy(la, lo));
  for (const el of elements) {
    const t = el.tags;
    const c = classify(t);
    if (!c) continue;
    if (c.kind.startsWith('power')) continue;
    const base = {
      name: t['name'] ?? null,
      source: 'osm' as const,
      weight: c.weight,
      big: c.big,
      wikidata: t['wikidata'] ?? null,
      wikipedia: wikipediaUrl(t['wikipedia']),
      description: t['description'] ?? null,
      also: [] as string[],
    };
    const id = `osm:${el.type}/${el.id}`;
    let lines: XY[][] = [];
    let rings: XY[][] = [];
    if (el.type === 'way' && el.geom) {
      const g = xy(el.geom);
      const closed =
        g.length > 3 &&
        (g[0] as XY)[0] === (g[g.length - 1] as XY)[0] &&
        (g[0] as XY)[1] === (g[g.length - 1] as XY)[1];
      if (closed && !LINEAR_TAGS.some((k) => t[k])) rings = [g];
      else lines = [g];
    } else if (el.type === 'relation' && el.members) {
      rings = joinRings(
        el.members.filter((m) => m.role === 'outer' || m.role === '').map((m) => xy(m.geom)),
      );
    }
    if (c.kind === 'railway rail' || c.kind === 'railway light_rail') {
      (lines[0] ? crossings(ctx, lines[0]) : []).forEach(([x, y], k) => {
        const p = locatePoint(ctx, ctx.plane.ll(x, y));
        out.push({
          ...base,
          name: t['name'] ?? null,
          kind: 'railway crossing',
          id: `${id}#${k}`,
          ...p,
          dist: 0,
          side: 'on route',
        });
      });
      continue;
    }
    const reach = c.big ? 2000 : 300;
    // Note: multipolygon inner rings are not cut out of an area (a known limit).
    let places: Place[] = [];
    if (lines.length || rings.length) places = shapeEncounters(ctx, lines, rings, reach);
    else if (el.pos) places = pointEncounters(ctx, { lat: el.pos[0], lon: el.pos[1] }, reach);
    places = places.filter(
      (p) =>
        !(ON_ROAD.has(c.kind) && p.dist > 20) &&
        !(c.kind === 'bridge' && !t['highway'] && p.dist > 60),
    );
    places.forEach((place, k) => {
      out.push({ ...base, kind: c.kind, id: places.length > 1 ? `${id}#${k}` : id, ...place });
    });
  }
  return out;
}

/** Things near the route: everything a rider could pass within 300 m. */
export function nearQuery(line: string): string {
  const a = `around:300,${line}`;
  const filters = [
    '["man_made"~"water_tower|tower|silo|windmill|bridge|dam|mast|chimney|storage_tank|water_works|water_well|lighthouse|communications_tower|pumping_station"]',
    '["power"="generator"]',
    '["waterway"="dam"]',
    '["bridge"]["highway"]',
    '["tunnel"]["highway"]',
    '["railway"~"station|halt|level_crossing"]',
    '["historic"]',
    '["tourism"~"viewpoint|attraction|picnic_site|camp_site|museum"]',
    '["highway"="trailhead"]',
    '["amenity"~"place_of_worship|school|fire_station|fuel|restaurant|cafe|pub|bar|community_centre|townhall|library|police|hospital"]',
    '["shop"]',
    '["building"~"barn|farm|church|stable|chapel|cathedral|greenhouse|farm_auxiliary|silo"]',
    '["building"]["name"]',
    '["natural"~"peak|cliff|rock|saddle|spring"]',
    '["natural"="water"]["water"="reservoir"]',
    '["landuse"~"orchard|vineyard|cemetery|quarry"]',
    '["leisure"~"park|golf_course|nature_reserve|stadium|sports_centre"]',
    '["boundary"~"protected_area|national_park"]',
    '["barrier"~"cattle_grid|toll_booth"]',
    '["place"~"town|village|hamlet|suburb|neighbourhood|locality"]',
    '["wikidata"]',
  ];
  const body = filters.map((f) => `nwr(${a})${f};`).join('');
  return `[out:json][timeout:180];(${body})->.a;(way.a;rel.a;);out geom tags;node.a;out body;`;
}

export function railQuery(line: string): string {
  return `[out:json][timeout:180];way(around:300,${line})["railway"~"^(rail|light_rail)$"];out tags geom;`;
}

/** Tall or large things that show from up to 2 km away. */
export function farQuery(line: string): string {
  const a = `around:2000,${line}`;
  const filters = [
    '["man_made"~"water_tower|tower|mast|chimney|silo|communications_tower|dam|windmill"]',
    '["power"="generator"]["generator:source"="wind"]',
    '["natural"~"peak|saddle"]',
    '["place"~"town|village|hamlet|suburb"]',
    '["tourism"~"attraction|viewpoint"]',
    '["leisure"~"golf_course|nature_reserve"]["name"]',
    '["boundary"~"protected_area|national_park"]["name"]',
    '["natural"="water"]["water"="reservoir"]',
    '["waterway"="dam"]',
    '["historic"]["name"]',
    '["wikidata"]["name"]',
  ];
  return `[out:json][timeout:180];(${filters.map((f) => `nwr(${a})${f};`).join('')});out center tags;`;
}

// ---------------------------------------------------------------- Wikidata

export interface WikidataRow {
  readonly q: string;
  readonly label: string;
  readonly desc: string;
  readonly lat: number;
  readonly lon: number;
  readonly article: string | null;
}

const TWO_WORD_KINDS = [
  'mountain range',
  'golf course',
  'nature reserve',
  'protected area',
  'water tower',
  'state park',
  'national park',
  'fire station',
  'picnic site',
];

/** The thing a Wikidata description names, as one short word: "dam in Marin County" is a "dam". */
export function kindWord(description: string): string {
  const head = description
    .toLowerCase()
    .split(/ (?:in|of|on|at|near|within) |,|;|\(/)[0]
    ?.trim();
  if (!head) return 'wikidata item';
  const two = TWO_WORD_KINDS.find((k) => head.endsWith(k));
  if (two) return two;
  return head.split(/\s+/).pop() ?? 'wikidata item';
}

export function wikidataCandidates(rows: readonly WikidataRow[], ctx: Ctx): Candidate[] {
  const out: Candidate[] = [];
  for (const r of rows) {
    const places = pointEncounters(ctx, { lat: r.lat, lon: r.lon }, 2000);
    places.forEach((p, k) => {
      out.push({
        id: places.length > 1 ? `wikidata:${r.q}#${k}` : `wikidata:${r.q}`,
        name: r.label && r.label !== r.q ? r.label : null,
        kind: kindWord(r.desc),
        source: 'wikidata',
        ...p,
        weight: 2.5,
        big: false,
        wikidata: r.q,
        wikipedia: r.article,
        description: r.desc || null,
        also: [],
      });
    });
  }
  return out;
}

/** The SPARQL request for items with coordinates in the route's padded box. */
export function wikidataUrl(route: RouteLine): string {
  const lats = route.pts.map((p) => p.lat);
  const lons = route.pts.map((p) => p.lon);
  const [s, n] = [Math.min(...lats) - 0.019, Math.max(...lats) + 0.019];
  const [w, e] = [Math.min(...lons) - 0.023, Math.max(...lons) + 0.023];
  const q =
    'SELECT ?item ?itemLabel ?itemDescription ?coord ?article WHERE { SERVICE wikibase:box { ?item wdt:P625 ?coord . ' +
    `bd:serviceParam wikibase:cornerSouthWest "Point(${w.toFixed(5)} ${s.toFixed(5)})"^^geo:wktLiteral . ` +
    `bd:serviceParam wikibase:cornerNorthEast "Point(${e.toFixed(5)} ${n.toFixed(5)})"^^geo:wktLiteral . } ` +
    'OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . } ' +
    'SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . } }';
  return `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`;
}

interface Binding {
  item: { value: string };
  itemLabel?: { value: string };
  itemDescription?: { value: string };
  coord: { value: string };
  article?: { value: string };
}

export function reduceWikidata(raw: Uint8Array): string {
  const text = new TextDecoder().decode(raw);
  if (!text.trimStart().startsWith('{')) {
    throw new Error('wikidata answered with something other than JSON');
  }
  const rows = (JSON.parse(text) as { results?: { bindings?: Binding[] } }).results?.bindings;
  if (!Array.isArray(rows)) throw new Error('wikidata answer has no result list');
  const out: WikidataRow[] = [];
  for (const r of rows) {
    const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(r.coord.value);
    if (!m) continue;
    out.push({
      q: r.item.value.slice(r.item.value.lastIndexOf('/') + 1),
      label: r.itemLabel?.value ?? '',
      desc: r.itemDescription?.value ?? '',
      lat: Number(m[2]),
      lon: Number(m[1]),
      article: r.article?.value ?? null,
    });
  }
  return JSON.stringify(out);
}

// ---------------------------------------------------------------- noise, duplicates, score

const NOISE_KINDS = new Set(['gate', 'traffic signals', 'surveillance']);
const WIKIDATA_NOISE = /event|shooting|land grant|rancho|census|school district|city in|county in/i;
const FAR_PEAK_M = 1200;
/** Large areas and Wikidata-only items count only if they are close enough to see from the road. */
const AREA_KINDS = new Set(['park', 'protected area', 'nature reserve']);
const SIGHT_M = 1000;

function isFoodOrShop(c: Candidate): boolean {
  return c.kind.startsWith('shop ') || FOOD.has(c.kind);
}

export function dropNoise(all: readonly Candidate[]): Candidate[] {
  const strip = all.filter(isFoodOrShop);
  return all.filter((c) => {
    if (c.weight < 1 || NOISE_KINDS.has(c.kind)) return false;
    if (
      c.source === 'wikidata' &&
      (!c.name || WIKIDATA_NOISE.test(`${c.description ?? ''} ${c.kind}`))
    )
      return false;
    if ((c.kind === 'peak' || c.kind === 'saddle') && c.dist > FAR_PEAK_M) return false;
    if (c.kind === 'reservoir' && !c.name) return false;
    if (AREA_KINDS.has(c.kind) && c.dist > SIGHT_M) return false;
    if (c.source === 'wikidata' && c.dist > SIGHT_M) return false;
    if (isFoodOrShop(c) && strip.filter((o) => o !== c && Math.abs(o.s - c.s) <= 300).length >= 2)
      return false;
    return true;
  });
}

const norm = (n: string | null): string => (n ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const metres = (a: LatLon, b: LatLon): number =>
  Math.hypot(
    (a.lat - b.lat) * 111000,
    (a.lon - b.lon) * 111000 * Math.cos((a.lat * Math.PI) / 180),
  );

const words = (n: string | null): string[] =>
  (n ?? '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
const isSubset = (small: readonly string[], big: readonly string[]): boolean =>
  small.length >= 2 && small.every((w) => big.includes(w));

/** Candidates for the same feature in the same encounter: near each other on the map and the route. */
function sameFeature(o: Candidate, it: Candidate): boolean {
  const ds = Math.abs(o.s - it.s);
  const near = metres(o, it) < 800 && ds <= 1500;
  const named = it.name !== null && o.name !== null;
  if (o.source !== it.source) {
    // The same thing in two sources: a shared identifier, or the same (or a numbered) name.
    if (it.wikidata !== null && o.wikidata === it.wikidata && ds <= 3000) return true;
    if (!named) return false;
    if (norm(it.name) === norm(o.name) && near) return true;
    const a = words(it.name);
    const b = words(o.name);
    return it.kind === o.kind && near && (isSubset(a, b) || isSubset(b, a));
  }
  // Within one source: the split pieces of one big named feature, or unnamed twins on top of each other.
  if (named && it.big && it.kind === o.kind && norm(it.name) === norm(o.name) && ds <= 1500)
    return true;
  return (
    it.name === null && o.name === null && o.kind === it.kind && metres(o, it) < 25 && ds <= 100
  );
}

/**
 * OpenStreetMap items come first and absorb the Wikidata items, and split pieces, that are the
 * same feature in the same encounter. Separate passes of the route stay separate rows.
 */
export function mergeDuplicates(all: readonly Candidate[]): Candidate[] {
  const sorted = [...all]
    .map((c) => ({ ...c, also: [...c.also] }))
    .sort((a, b) => Number(a.source !== 'osm') - Number(b.source !== 'osm') || a.dist - b.dist);
  const out: Candidate[] = [];
  for (const it of sorted) {
    const dup = out
      .filter((o) => sameFeature(o, it))
      .sort((a, b) => Math.abs(a.s - it.s) - Math.abs(b.s - it.s))[0];
    if (!dup) {
      out.push(it);
      continue;
    }
    dup.also.push(it.id);
    dup.wikidata ??= it.wikidata;
    dup.wikipedia ??= it.wikipedia;
    dup.description ??= it.description;
    dup.name ??= it.name;
  }
  return out;
}

/** Kind weight, plus credit for a name, Wikidata and Wikipedia links, size and nearness. */
export function scoreOf(c: Candidate): number {
  let sc = c.weight;
  if (c.name) sc += 2;
  if (c.wikidata) sc += 2;
  if (c.wikipedia) sc += 1.5;
  if (c.photo) sc += 0.5;
  if (c.big) sc += 1.5;
  sc += 2 * Math.max(0, 1 - c.dist / (c.big ? 1500 : 300));
  if (c.source === 'wikidata') sc -= 2 * Math.min(1, c.dist / 1000);
  return sc;
}

export type Landmark = Candidate & { score: number; rank: number };

/** The best `n` by score with at most `perKind` of one kind, returned in route order. */
export function pickTop(all: readonly Candidate[], n: number, perKind: number): Landmark[] {
  const ranked = all
    .map((c) => ({ c, score: scoreOf(c) }))
    .sort((a, b) => b.score - a.score || a.c.s - b.c.s || a.c.id.localeCompare(b.c.id));
  const seen = new Map<string, number>();
  const picked: Landmark[] = [];
  for (const { c, score } of ranked) {
    if (picked.length >= n) break;
    if ((seen.get(c.kind) ?? 0) >= perKind) continue;
    seen.set(c.kind, (seen.get(c.kind) ?? 0) + 1);
    picked.push({ ...c, score: Math.round(score * 100) / 100, rank: picked.length + 1 });
  }
  return picked.sort((a, b) => a.s - b.s);
}

// ---------------------------------------------------------------- Commons photos (reference only)

export interface CommonsPhoto extends Photo {
  readonly lat: number;
  readonly lon: number;
  /** A license that allows reuse with credit (Creative Commons, public domain). */
  readonly free: boolean;
}
export interface LooseFoto {
  readonly page: string;
  readonly license: string;
  readonly s: number;
  readonly distM: number;
  readonly side: Candidate['side'];
}

export function attachPhotos(
  landmarks: readonly Candidate[],
  photos: readonly CommonsPhoto[],
  ctx: Ctx,
): { landmarks: Candidate[]; unattached: LooseFoto[] } {
  const out = landmarks.map((l) => ({ ...l }));
  const unattached: LooseFoto[] = [];
  for (const p of photos) {
    if (!p.free) continue;
    let best: Candidate | undefined;
    for (const l of out)
      if (!l.photo && metres(l, p) < 60 && (!best || metres(l, p) < metres(best, p))) best = l;
    if (best) {
      best.photo = { page: p.page, license: p.license };
    } else {
      const l = locatePoint(ctx, p);
      unattached.push({
        page: p.page,
        license: p.license,
        s: Math.round(l.s),
        distM: Math.round(l.dist),
        side: l.side,
      });
    }
  }
  return { landmarks: out, unattached };
}

// ---------------------------------------------------------------- the whole list

export interface LandmarkRow {
  readonly rank: number;
  readonly name: string | null;
  readonly kind: string;
  readonly routeM: number;
  readonly exitM: number | null;
  readonly distM: number;
  readonly side: Candidate['side'];
  readonly lat: number;
  readonly lon: number;
  readonly score: number;
  readonly sources: readonly string[];
  readonly wikidata: string | null;
  readonly wikipedia: string | null;
  readonly photo: Photo | null;
}
export interface LandmarkList {
  /** How many landmarks were left after filtering and merging. */
  readonly candidates: number;
  readonly top: LandmarkRow[];
  readonly photos: LooseFoto[];
  /** Set when the photo reference service could not be read; the landmarks do not depend on it. */
  readonly photosUnavailable?: string;
}

export function buildLandmarks(
  ctx: Ctx,
  osm: readonly ReducedElement[],
  wikidata: readonly WikidataRow[],
  photos: readonly CommonsPhoto[],
  topN = 40,
  perKind = 3,
): LandmarkList {
  const merged = dropNoise(
    mergeDuplicates([...osmCandidates(osm, ctx), ...wikidataCandidates(wikidata, ctx)]),
  );
  const withPhotos = attachPhotos(merged, photos, ctx);
  const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;
  return {
    candidates: merged.length,
    top: pickTop(withPhotos.landmarks, topN, perKind).map((l) => ({
      rank: l.rank,
      name: l.name,
      kind: l.kind,
      routeM: Math.round(l.s),
      exitM: l.exitS === null ? null : Math.round(l.exitS),
      distM: Math.round(l.dist),
      side: l.side,
      lat: r6(l.lat),
      lon: r6(l.lon),
      score: l.score,
      sources: [l.id, ...l.also],
      wikidata: l.wikidata,
      wikipedia: l.wikipedia,
      photo: l.photo ?? null,
    })),
    photos: withPhotos.unattached,
  };
}
