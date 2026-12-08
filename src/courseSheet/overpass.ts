/** OpenStreetMap through Overpass: query helpers and a reduction that keeps the cache small. */
import type { LatLon } from './geo';

export const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
] as const;

export type LatLonPair = [number, number];
export interface ReducedElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  tags: Record<string, string>;
  /** A node's position, or the center of a way or relation asked for with `out center`. */
  pos?: LatLonPair;
  geom?: LatLonPair[];
  members?: { role: string; geom: LatLonPair[] }[];
}

/** The only tags any part of the sheet reads. */
const KEEP_TAGS = new Set([
  'name',
  'wikidata',
  'wikipedia',
  'ele',
  'height',
  'operator',
  'website',
  'description',
  'highway',
  'surface',
  'smoothness',
  'lanes',
  'width',
  'natural',
  'water',
  'waterway',
  'man_made',
  'power',
  'generator:source',
  'bridge',
  'tunnel',
  'leisure',
  'boundary',
  'tourism',
  'historic',
  'amenity',
  'shop',
  'building',
  'landuse',
  'place',
  'barrier',
  'railway',
]);

const r5 = (v: number): number => Math.round(v * 1e5) / 1e5;
const shape = (g: readonly LatLon[]): LatLonPair[] => g.map((p) => [r5(p.lat), r5(p.lon)]);

interface RawElement {
  type: ReducedElement['type'];
  id: number;
  lat?: number;
  lon?: number;
  center?: LatLon;
  tags?: Record<string, string>;
  geometry?: LatLon[];
  members?: { role?: string; geometry?: LatLon[] }[];
}

/** Turns a raw Overpass answer into compact JSON text; a server error counts as a bad answer. */
export function reduceOverpass(raw: Uint8Array): string {
  const text = new TextDecoder().decode(raw);
  if (!text.trimStart().startsWith('{')) {
    throw new Error(
      `overpass answered with something other than JSON: ${text.trim().replace(/\s+/g, ' ').slice(0, 160)}`,
    );
  }
  const parsed = JSON.parse(text) as { elements?: RawElement[]; remark?: string };
  if (
    parsed.remark &&
    /runtime error|timed out|out of memory|too many requests/i.test(parsed.remark)
  ) {
    throw new Error(`overpass runtime error: ${parsed.remark}`);
  }
  if (!Array.isArray(parsed.elements)) throw new Error('overpass answer has no elements');
  const out: ReducedElement[] = parsed.elements.map((e) => {
    const el: ReducedElement = {
      type: e.type,
      id: e.id,
      tags: Object.fromEntries(Object.entries(e.tags ?? {}).filter(([k]) => KEEP_TAGS.has(k))),
    };
    if (e.type === 'node' && e.lat !== undefined && e.lon !== undefined) {
      el.pos = [r5(e.lat), r5(e.lon)];
    } else if (e.center) el.pos = [r5(e.center.lat), r5(e.center.lon)];
    if (e.geometry) el.geom = shape(e.geometry);
    if (e.members) {
      const members = e.members
        .filter((m) => m.geometry && m.geometry.length > 0)
        .map((m) => ({ role: m.role ?? '', geom: shape(m.geometry as LatLon[]) }));
      if (members.length > 0) el.members = members;
    }
    return el;
  });
  return JSON.stringify(out);
}

export function parseReduced(text: string): ReducedElement[] {
  return JSON.parse(text) as ReducedElement[];
}

export function overpassBody(query: string): string {
  return `data=${encodeURIComponent(query)}`;
}

/** Latitude,longitude pairs for an `around:` filter along a line. */
export function aroundLine(pts: readonly LatLon[]): string {
  return pts.map((p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(',');
}
