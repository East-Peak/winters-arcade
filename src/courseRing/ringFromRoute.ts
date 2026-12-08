import { coordinate, toGpx, totals, type Elevated } from '../courseRoute/route';
import { makeRoute } from '../courseSheet/geo';
import { courseRing, type CourseRing, type RingShape } from './courseRing';

export const MAX_ROUTE_BYTES = 8_000_000;

/** Deliberately accepts only the single elevated track emitted by course:route. */
export function parseRouteGpx(text: string): Elevated[] {
  if (new TextEncoder().encode(text).byteLength > MAX_ROUTE_BYTES)
    throw new Error('route GPX exceeds 8 MB');
  // The creator and the description may differ (a traced lap says where it came from); nothing else may.
  const suffix = toGpx([]).split(' <trk><name>lap</name><trkseg>\n')[1]!;
  const head =
    /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<gpx version="1\.1" creator="[\w .-]{1,60}" xmlns="http:\/\/www\.topografix\.com\/GPX\/1\/1">\n <metadata><desc>[^<>&]{0,600}<\/desc><\/metadata>\n <trk><name>lap<\/name><trkseg>\n/.exec(
      text,
    );
  if (!head || !text.endsWith(suffix))
    throw new Error('expected course:route GPX with one elevated track');
  const start = head[0];
  let body = text.slice(start.length, -suffix.length);
  const number = '-?\\d+(?:\\.\\d+)?';
  const point = new RegExp(
    `^\\s*<trkpt lat="(${number})" lon="(${number})"><ele>(${number})</ele></trkpt>`,
  );
  const points: Elevated[] = [];
  while (body.trim()) {
    const match = point.exec(body);
    if (!match) throw new Error('invalid route GPX: expected trackpoint with lat, lon, and ele');
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    const ele = Number(match[3]);
    try {
      coordinate(lat, lon);
    } catch {
      throw new Error('invalid route GPX coordinates');
    }
    if (!Number.isFinite(ele)) throw new Error('invalid route GPX elevation');
    points.push({ lat, lon, ele });
    body = body.slice(match[0].length);
  }
  if (points.length < 2) throw new Error('route GPX needs at least two trackpoints');
  return points;
}

export function ringFromRoute(text: string, shape: RingShape = 'loop'): CourseRing {
  if (!['loop', 'out-and-back', 'point-to-point'].includes(shape))
    throw new Error('invalid route shape');
  const points = parseRouteGpx(text);
  const total = totals(points);
  let outline = points;
  if (shape === 'out-and-back') {
    const half = Math.floor(points.length / 2);
    if (
      points.length % 2 !== 1 ||
      points.some((p, i) => {
        const other = points[points.length - 1 - i]!;
        return p.lat !== other.lat || p.lon !== other.lon || p.ele !== other.ele;
      })
    )
      throw new Error('out-and-back route must retrace its outbound points');
    outline = points.slice(0, half + 1);
  }
  // Serialized coordinates can collapse adjacent samples. Keep distances strictly increasing.
  const distance = makeRoute(outline);
  const road = outline
    .map((p, i) => ({ ...p, m: distance.cum[i]! }))
    .filter((p, i) => i === 0 || p.m > distance.cum[i - 1]!);
  if (road.length < 2) throw new Error('route GPX has no length');
  const ring = courseRing(road, { closed: shape === 'loop' });
  // The visual seam may close a loop; totals describe only the recorded route.
  return {
    ...ring,
    shape,
    source: 'route',
    lapM: total.miles * 1609.344,
    climbM: total.climbFt * 0.3048,
  };
}
