/** Osmium OSM XML adapter. No geometry assembly or tag reduction is delegated to a new library. */
import type { ExtractCourse } from './extract';
import { aroundLine } from './overpass';
import { renderQuery } from './layerSpecs';
import { LAYER_SPECS } from './layerSpecs';
import { reduceOverpass, type LatLonPair } from './overpass';
import { corridorContains, corridorBounds } from './mapCorridor';

export const MAP_LAYERS = LAYER_SPECS.filter((s) => ['water', 'sea', 'roads'].includes(s.name));
interface ObjectRecord {
  type: 'node' | 'way' | 'relation';
  id: number;
  tags: Record<string, string>;
  lat?: number;
  lon?: number;
  refs: number[];
  members: { type: string; ref: number; role: string }[];
}
const fail = (reason: string): never => {
  throw new Error(`local map: ${reason}`);
};
function decode(s: string): string {
  return s.replace(/&([^;]+);/g, (_, entity: string) => {
    const known: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    if (known[entity]) return known[entity];
    if (/^#(?:\d+|x[\da-fA-F]+)$/.test(entity)) {
      const n = entity[1] === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      if (n > 0 && n <= 0x10ffff) return String.fromCodePoint(n);
    }
    return fail('invalid XML entity');
  });
}
function attributes(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  const rest = s.replace(
    /([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g,
    (_, k: string, a: string | undefined, b: string) => {
      out[k] = decode(a ?? b);
      return '';
    },
  );
  if (rest.trim()) fail('invalid XML attributes');
  return out;
}
function numeric(s: string | undefined): number {
  if (s === undefined || !s.trim() || !Number.isFinite(Number(s))) return fail('invalid number');
  return Number(s);
}
function selected(e: ObjectRecord): boolean {
  return MAP_LAYERS.some((spec) =>
    spec.selectors.some(
      (s) =>
        (s.element === e.type || (s.element === 'rel' && e.type === 'relation')) &&
        s.filters.every(
          (f) =>
            e.tags[f.key] !== undefined &&
            (f.op === 'exists' ||
              (f.op === '='
                ? e.tags[f.key] === f.value
                : new RegExp(f.value!).test(e.tags[f.key]!))),
        ),
    ),
  );
}
/** Parse the flat OSM 0.6 dialect written by osmium cat; reject truncation and missing references. */
export function readLocalMap(
  xml: string,
  select = selected,
  onIncomplete?: (message: string) => void,
) {
  if (!xml.trim()) fail('file is empty');
  const objects: ObjectRecord[] = [];
  const stack: string[] = [];
  let current: ObjectRecord | undefined;
  let root = false;
  const remaining = xml.replace(
    /<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<((?:[^<>"']|"[^"]*"|'[^']*')+)>/g,
    (token, body: string | undefined) => {
      if (body === undefined) return '';
      if (body.startsWith('/')) {
        const name = body.slice(1).trim();
        if (stack.pop() !== name) fail('mismatched XML closing tag');
        if (name === current?.type) current = undefined;
        return '';
      }
      const m = /^(\w+)\b([\s\S]*?)(\/?)$/.exec(body);
      if (!m) return fail('unsupported XML markup');
      const name = m[1]!;
      const a = attributes(m[2]!);
      const parent = stack.at(-1);
      if (name === 'osm') {
        if (root || parent) fail('invalid OSM root');
        root = true;
      } else if (['node', 'way', 'relation'].includes(name) && parent === 'osm') {
        current = {
          type: name as ObjectRecord['type'],
          id: numeric(a['id']),
          tags: {},
          refs: [],
          members: [],
        };
        if (name === 'node') {
          current.lat = numeric(a['lat']);
          current.lon = numeric(a['lon']);
          if (Math.abs(current.lat) > 90 || Math.abs(current.lon) > 180)
            fail('invalid coordinates');
        }
        objects.push(current);
      } else if (name === 'tag' && current && parent === current.type) {
        if (a['k'] === undefined || a['v'] === undefined) fail('invalid tag');
        current.tags[a['k']!] = a['v']!;
      } else if (name === 'nd' && current?.type === 'way' && parent === 'way') {
        current.refs.push(numeric(a['ref']));
      } else if (name === 'member' && current?.type === 'relation' && parent === 'relation') {
        current.members.push({
          type: a['type'] ?? '',
          ref: numeric(a['ref']),
          role: a['role'] ?? '',
        });
      } else if (!(name === 'bounds' && parent === 'osm')) fail(`unexpected ${name}`);
      if (!m[3]) stack.push(name);
      else if (name === current?.type) current = undefined;
      return '';
    },
  );
  if (!root || stack.length || remaining.trim()) fail('invalid or truncated OSM XML');
  const nodes = new Map(objects.filter((e) => e.type === 'node').map((e) => [e.id, e]));
  const ways = new Map(objects.filter((e) => e.type === 'way').map((e) => [e.id, e]));
  const geometry = (way: ObjectRecord) => {
    if (way.refs.length < 2) fail(`way ${way.id} has fewer than two nodes`);
    return way.refs.map((id) => {
      const node = nodes.get(id);
      if (!node) return fail(`way ${way.id} missing node ${id}; use complete ways`);
      return { lat: node.lat!, lon: node.lon! };
    });
  };
  const relations = new Map(objects.filter((e) => e.type === 'relation').map((e) => [e.id, e]));
  const shapes = (e: ObjectRecord, seen = new Set<number>()): { lat: number; lon: number }[][] => {
    if (e.type === 'node') return [[{ lat: e.lat!, lon: e.lon! }]];
    if (e.type === 'way') return [geometry(e)];
    if (seen.has(e.id)) return [];
    const visited = new Set([...seen, e.id]);
    return e.members.flatMap((m) => {
      const child = (m.type === 'node' ? nodes : m.type === 'way' ? ways : relations).get(m.ref);
      if (!child) return fail(`relation ${e.id} missing ${m.type} ${m.ref}; use smart extraction`);
      return shapes(child, visited);
    });
  };
  const elements = objects
    .filter(select)
    .filter((e) => {
      if (!onIncomplete || e.type !== 'relation') return true;
      try {
        shapes(e);
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!message.includes(' missing ')) throw error;
        onIncomplete(message);
        return false;
      }
    })
    .sort((a, b) => Number(a.type === 'relation') - Number(b.type === 'relation') || a.id - b.id)
    .map((e) => {
      const base = { type: e.type, id: e.id, tags: e.tags, selectionShapes: shapes(e) };
      if (e.type === 'way') return { ...base, nodeIds: e.refs, geometry: geometry(e) };
      return {
        ...base,
        members: e.members
          .filter((m) => m.type === 'way')
          .map((m) => {
            const way = ways.get(m.ref);
            if (!way) return fail(`relation ${e.id} missing way ${m.ref}; use smart extraction`);
            return { role: m.role, geometry: geometry(way) };
          }),
      };
    });
  return elements;
}
export function parseLocalMap(xml: string): string {
  return reduceElements(readLocalMap(xml));
}
const reduceElements = (elements: ReturnType<typeof readLocalMap>): string =>
  reduceOverpass(new TextEncoder().encode(JSON.stringify({ elements })));
export function localMapLayers(xml: string, course: ExtractCourse): Record<string, string> {
  const elements = readLocalMap(xml);
  const pairs = (g: { lat: number; lon: number }[]): LatLonPair[] => g.map((p) => [p.lat, p.lon]);
  return Object.fromEntries(
    MAP_LAYERS.map((spec) => [
      spec.name,
      reduceElements(
        elements.filter(
          (e) =>
            spec.selectors.some(
              (s) =>
                (s.element === e.type || (s.element === 'rel' && e.type === 'relation')) &&
                s.filters.every(
                  (f) =>
                    e.tags[f.key] !== undefined &&
                    (f.op === 'exists' ||
                      (f.op === '='
                        ? e.tags[f.key] === f.value
                        : new RegExp(f.value!).test(e.tags[f.key]!))),
                ),
            ) &&
            corridorContains(
              course.lines[String(spec.spacingM)]!,
              spec.radiusM,
              e.selectionShapes.map(pairs),
            ),
        ),
      ),
    ]),
  );
}
/** Union of the shared map query corridors, in osmium's west,south,east,north order. */
export function mapBounds(course: ExtractCourse): [number, number, number, number] {
  const boxes = MAP_LAYERS.map((s) =>
    corridorBounds(course.lines[String(s.spacingM)]! as LatLonPair[], s.radiusM),
  );
  return [
    Math.min(...boxes.map((b) => b[0])),
    Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])),
    Math.max(...boxes.map((b) => b[3])),
  ];
}

/** Query identity lookup keeps the CLI independent of layer names and query syntax. */
export function localMapResponses(xml: string, course: ExtractCourse): Map<string, string> {
  const layers = localMapLayers(xml, course);
  return new Map(
    MAP_LAYERS.map((s) => [
      renderQuery(
        s,
        aroundLine(course.lines[String(s.spacingM)]!.map(([lat, lon]) => ({ lat, lon }))),
      ),
      layers[s.name]!,
    ]),
  );
}
