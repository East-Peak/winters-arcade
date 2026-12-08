import { coordinate } from './route';
import type { LatLon } from '../courseSheet/geo';

export interface RecordedPoint extends LatLon {
  readonly ele?: number;
}
export const MAX_RECORDING_BYTES = 20_000_000;
const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
function number(text: string): number {
  if (!numeric.test(text.trim()) || !Number.isFinite(Number(text)))
    throw new Error('invalid numeric coordinate or elevation');
  return Number(text);
}

/** A bounded tokenizer, not an entity-resolving XML parser. Only GPX geometry survives. */
export function parseRecording(text: string): RecordedPoint[] {
  if (new TextEncoder().encode(text).byteLength > MAX_RECORDING_BYTES)
    throw new Error('recording exceeds 20 MB');
  const token =
    /<!--(?:[^-]|-(?!->))*-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/[A-Za-z_][\w.:-]*\s*>|<[A-Za-z_][\w.:-]*(?:\s+[A-Za-z_][\w.:-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*\/?>|[^<]+/y;
  const stack: string[] = [];
  const points: RecordedPoint[] = [];
  let current: RecordedPoint | undefined;
  let elevation: string | undefined;
  let root = false;
  let groups = 0;
  let offset = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const fail = (): never => {
    throw new Error('malformed or unsupported recording GPX');
  };
  const entities = (s: string) => {
    if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/.test(s)) fail();
  };
  while (offset < text.length) {
    token.lastIndex = offset;
    const match = token.exec(text);
    if (!match) fail();
    const part = match![0];
    offset = token.lastIndex;
    if (part.startsWith('<!--') || part.startsWith('<?')) continue;
    if (part.startsWith('<![CDATA[')) {
      if (!stack.length || elevation !== undefined) fail();
      continue;
    }
    if (!part.startsWith('<')) {
      entities(part);
      if ((!stack.length && part.trim()) || part.includes(']]>')) fail();
      if (elevation !== undefined && stack.at(-1) === 'ele') elevation += part;
      continue;
    }
    if (part.startsWith('</')) {
      const name = part.slice(2, -1).trim();
      if (stack.at(-1) !== name) fail();
      if (
        elevation !== undefined &&
        stack.join('/').match(/^gpx\/(?:trk\/trkseg\/trkpt|rte\/rtept)\/ele$/)
      ) {
        const ele = number(elevation);
        if (Math.abs(ele) >= 1e21) throw new Error('elevation cannot be represented in route GPX');
        current = { ...current!, ele };
        elevation = undefined;
      }
      if (/^gpx\/(?:trk\/trkseg\/trkpt|rte\/rtept)$/.test(stack.join('/'))) {
        points.push(current!);
        current = undefined;
      }
      stack.pop();
      continue;
    }
    const name = /^<([\w.:-]+)/.exec(part)![1]!;
    if (!stack.length) {
      if (root || name !== 'gpx') fail();
      root = true;
    }
    const attrs = new Map<string, string>();
    for (const a of part.matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      if (attrs.has(a[1]!)) fail();
      const value = a[2] ?? a[3]!;
      entities(value);
      attrs.set(a[1]!, value);
    }
    stack.push(name);
    if (stack.length > 128) fail();
    const path = stack.join('/');
    if (path === 'gpx/trk/trkseg' || path === 'gpx/rte') {
      if (++groups > 1)
        throw new Error('recording must contain one continuous track segment or route');
    }
    if (/^gpx\/(?:trk\/trkseg\/trkpt|rte\/rtept)$/.test(path)) {
      current = coordinate(number(attrs.get('lat') ?? ''), number(attrs.get('lon') ?? ''));
    }
    if (/^gpx\/(?:trk\/trkseg\/trkpt|rte\/rtept)\/ele$/.test(path)) {
      if (current?.ele !== undefined || elevation !== undefined) fail();
      elevation = '';
    } else if (elevation !== undefined) fail();
    if (part.endsWith('/>')) {
      if (elevation !== undefined) fail();
      if (/^gpx\/(?:trk\/trkseg\/trkpt|rte\/rtept)$/.test(path)) {
        points.push(current!);
        current = undefined;
      }
      stack.pop();
    }
  }
  if (stack.length || !root || points.length < 2) fail();
  return points;
}
