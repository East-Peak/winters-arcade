import { parseGpx } from './gpx';
import { makeRoute } from '../courseSheet/geo';
import { safeAerialWidthSource as aerialWidthSource } from './aerialWidthProfile';
import { grantRoadWidth } from '../track/widthExceptions';
/** Node-only source verification for course tooling and the width study. Never import into sim. */
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCompiledCourse, type CompiledGame } from '../track/courses/compiled';
import type { RoadFile } from './types';
import { withRoadWidth, type WidthSource } from './roadWidth';

const sha = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');

/** Derive hashes from actual files; source claims cannot stand in for those bytes. */
export function verifyWidthRoute(
  source: WidthSource,
  routeBytes: Buffer,
  frame: { route: unknown; start: unknown; units: unknown },
) {
  const sha256 = sha(routeBytes);
  const frameSha256 = sha(JSON.stringify([frame.route, frame.start, frame.units]));
  if (sha256 !== source.route.sha256) throw new Error('road width: stale route hash');
  if (frameSha256 !== source.route.frameSha256) throw new Error('road width: stale frame hash');
  return { ...source.route, sha256, frameSha256 };
}

/** A changed section mapping invalidates compiler output even when the route/frame is stable. */
export function verifyWidthInputs(
  inputs: CompiledGame['inputs'],
  routeBytes: Buffer,
  courseBytes: Buffer,
): void {
  if (inputs.routeSha256 !== sha(routeBytes)) throw new Error('road width: stale compiled route');
  if (inputs.courseSha256 !== sha(courseBytes))
    throw new Error('road width: stale compiled course');
}

/** Node inspection/study loader; shares approved aerial profiles with the browser registry. */
export function loadWidthTrack(directory: URL, laps = 1) {
  const json = (name: string) => JSON.parse(readFileSync(new URL(name, directory), 'utf8'));
  const game = json('out/game.json') as CompiledGame;
  const road = json('out/road.json') as RoadFile;
  const id = basename(fileURLToPath(directory));
  const base = buildCompiledCourse(id, game, road).build(laps);
  const aerial = existsSync(new URL('out/aerial-read-width.json', directory))
    ? json('out/aerial-read-width.json')
    : undefined;
  if (!aerial && !existsSync(new URL('width.json', directory))) return base;
  const frame = json('course.json');
  const source = aerial
    ? aerialWidthSource(base, aerial, {
        id,
        sha256: sha(readFileSync(new URL('route.gpx', directory))),
        frameSha256: sha(JSON.stringify([frame.route, frame.start, frame.units])),
        direction: 'forward',
        startAnchor: frame.start.name,
        lengthM: makeRoute(
          parseGpx(readFileSync(new URL('route.gpx', directory), 'utf8')).find(
            (t) => t.name === frame.route.track,
          )!.points,
        ).length,
      })
    : (json('width.json') as WidthSource);
  verifyWidthInputs(
    game.inputs,
    readFileSync(new URL('route.gpx', directory)),
    readFileSync(new URL('course.json', directory)),
  );
  const route = verifyWidthRoute(
    source,
    readFileSync(new URL('route.gpx', directory)),
    json('course.json'),
  );
  return grantRoadWidth(withRoadWidth(base, source, route));
}
