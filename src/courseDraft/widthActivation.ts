import { parseGpx } from './gpx';
import { makeRoute } from '../courseSheet/geo';
import { safeAerialWidthSource as aerialWidthSource } from './aerialWidthProfile';
import type { AerialWidthEvidence } from './aerialWidthEvidence';
import { grantRoadWidth } from '../track/widthExceptions';
import type { CompiledCourse, CompiledGame } from '../track/courses/compiled';
import { withRoadWidth, type WidthSource } from './roadWidth';

const sha = async (text: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');

/** Browser and tooling share this validated attachment. Evidence can replace the neutral layer
 * without changing course geometry, widths, or offsets by the course compression ratio. */
export async function activateWidth(
  compiled: CompiledCourse,
  inputs: CompiledGame['inputs'],
  courseText: string,
  routeText: string,
  evidence?: WidthSource,
  aerial?: AerialWidthEvidence,
): Promise<CompiledCourse> {
  if (compiled.course.kind !== 'criterium') return compiled;
  const [routeHash, courseHash] = await Promise.all([sha(routeText), sha(courseText)]);
  if (inputs.routeSha256 !== routeHash || inputs.courseSha256 !== courseHash)
    throw new Error('road width: stale compiled inputs');
  const frame = JSON.parse(courseText);
  const frameHash = await sha(JSON.stringify([frame.route, frame.start, frame.units]));
  const lengthM = compiled.course.sectors.at(-1)!.realEndM;
  const source: WidthSource = aerial
    ? aerialWidthSource(compiled.build(1), aerial, {
        id: compiled.course.id,
        sha256: routeHash,
        frameSha256: frameHash,
        direction: 'forward',
        startAnchor: frame.start.name,
        lengthM: makeRoute(parseGpx(routeText).find((t) => t.name === frame.route.track)!.points)
          .length,
      })
    : (evidence ?? {
        schema: 1,
        route: {
          id: `${compiled.course.id}/route-v1`,
          sha256: routeHash,
          frameSha256: frameHash,
          direction: 'forward',
          startAnchor: frame.start.name,
          lengthM,
        },
        knots: [0, lengthM].map((atM) => ({
          atM,
          widthM: 10,
          basis: 'default',
          confidence: 'low',
          source: 'owner-neutral-2026-12-10',
        })),
      });
  const route = { ...source.route, sha256: routeHash, frameSha256: frameHash, lengthM };
  // Validate now, before registration; later builds (lap choices) reuse the verified immutable data.
  const profile = grantRoadWidth(withRoadWidth(compiled.build(1), source, route)).widthProfile!;
  return {
    ...compiled,
    build: (laps: number) => ({ ...compiled.build(laps), widthProfile: profile }),
  };
}
