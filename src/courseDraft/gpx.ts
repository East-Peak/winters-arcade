/**
 * A GPX file read as data. The file is untrusted: it is parsed with patterns, never evaluated,
 * and a name is returned as text.
 */
export interface GpxPoint {
  readonly lat: number;
  readonly lon: number;
  readonly ele?: number;
}
export type HeightPoint = GpxPoint & { readonly ele: number };
export interface GpxTrack {
  readonly name: string;
  readonly points: readonly GpxPoint[];
}

const ENTITIES: Readonly<Record<string, string>> = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&amp;': '&',
};

const text = (s: string): string =>
  s.replace(/&(?:lt|gt|quot|apos|amp);/g, (e) => ENTITIES[e] as string);

function attribute(attrs: string, name: string): number {
  const found = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`).exec(attrs);
  return found ? Number(found[1]) : NaN;
}

function readPoint(attrs: string, inner: string): GpxPoint {
  const lat = attribute(attrs, 'lat');
  const lon = attribute(attrs, 'lon');
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new RangeError(`gpx: trkpt without numeric lat and lon (${attrs.trim()})`);
  }
  const ele = /<ele>\s*([^<]*?)\s*<\/ele>/.exec(inner)?.[1];
  if (ele === undefined) return { lat, lon };
  const height = Number(ele);
  if (!Number.isFinite(height)) throw new RangeError(`gpx: trkpt height "${ele}" is not a number`);
  return { lat, lon, ele: height };
}

/** Every track in the file, in file order. */
export function parseGpx(xml: string): GpxTrack[] {
  const tracks: GpxTrack[] = [];
  for (const block of xml.matchAll(/<trk>([\s\S]*?)<\/trk>/g)) {
    const body = block[1] as string;
    const name = text(/<name>([\s\S]*?)<\/name>/.exec(body)?.[1]?.trim() ?? '');
    const points = [...body.matchAll(/<trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/trkpt>)/g)].map((p) =>
      readPoint(p[1] as string, p[2] ?? ''),
    );
    tracks.push({ name, points });
  }
  if (tracks.length === 0) throw new RangeError('gpx: no track in the file');
  return tracks;
}

/** The named track, which must carry a height on every point. */
export function lapTrack(
  tracks: readonly GpxTrack[],
  name: string,
): { readonly name: string; readonly points: readonly HeightPoint[] } {
  const track = tracks.find((t) => t.name === name);
  if (!track) throw new RangeError(`gpx: no track named "${name}"`);
  const points = track.points.filter((p): p is HeightPoint => p.ele !== undefined);
  if (points.length !== track.points.length) {
    throw new RangeError(`gpx: track "${name}" has points without a height`);
  }
  return { name, points };
}
