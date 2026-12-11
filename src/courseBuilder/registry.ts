import type { Stage } from '../coursePipeline/manifest.ts';
import type { BuilderStage } from './runner.ts';
interface Adapters {
  aerialOutputs?: string[];
  run(id: string): Promise<string | void>;
}
/** Composition only: producers and observation schemas remain owned by their original modules. */
export function createRegistry(
  id: string,
  route: string,
  legacy: Stage[],
  adapters: Adapters,
): BuilderStage[] {
  const dir = `courses-src/${id}`,
    out = `${dir}/out`;
  const specs: BuilderStage[] = [];
  const add = (
    name: string,
    mode: BuilderStage['mode'],
    dependsOn: string[],
    inputs: string[],
    outputs: string[],
    requirement: string,
  ) => {
    specs.push({
      id: name,
      mode,
      dependsOn,
      version: '1',
      versions: { builder: '1' },
      inputs: [
        ...new Set([
          ...inputs,
          '@code/src/courseBuilder',
          'scripts/course.mjs',
          'scripts/lib/courseBuilder.mjs',
          'package-lock.json',
        ]),
      ].sort(),
      outputs: [...new Set(outputs)].sort(),
      requirement,
      run: () => adapters.run(name),
    });
  };
  const compose = (ids: string[]) => {
    const selected = legacy.filter((s) => ids.includes(s.id));
    const outputs = selected.flatMap((s) => s.outputs);
    return {
      inputs: selected.flatMap((s) => s.inputs).filter((p) => !outputs.includes(p)),
      outputs,
    };
  };
  // A pinned source route is the default; a route-request.json, when present, builds the lap
  // from named roads instead and must carry a dated source citation for the shape.
  add(
    'route',
    'automatic',
    [],
    [
      route,
      `${dir}/course.json`,
      'src/courseDraft/gpx.ts',
      '@route-request',
      '@code/src/courseRoute',
    ],
    ['@work/route.json'],
    'Supply a source route and course.json with confirmed direction/start; existing routes are pinned, never retraced automatically. A route-request.json needs a dated shape citation, ordered roads/waypoints, start/finish, direction and cited lap length.',
  );
  add(
    'elevation-smooth',
    'automatic',
    ['route'],
    ['@work/route.json', '@work/elevation-input.json'],
    ['@work/elevation-report.json'],
    'Optional, near-flat laps only. Supply elevation samples at every generated vertex with routeSha256 and dated mappedGrade evidence. No invented heights; real climbs are never touched.',
  );
  const geometry = compose(['geometry']);
  add(
    'geometry',
    'automatic',
    ['route'],
    geometry.inputs,
    geometry.outputs,
    'Run the existing geometry producer in candidate/. Resolve any changed output or geometry finding before accepting a replacement.',
  );
  add(
    'geometry-lint',
    'automatic',
    ['geometry'],
    [`${out}/game.json`, route, '@alignment-evidence', '@land-evidence', '@code/src/courseSheet'],
    ['@work/geometry-lint.json'],
    'Resolve opposing sharp turns, non-road corridor crossings and historical alignment holds; missing evidence blocks menu promotion.',
  );
  const map = compose(['sheet', 'look', 'frontage']);
  add(
    'map-character',
    'automatic',
    ['geometry'],
    [
      ...map.inputs,
      '@sheet-cache',
      `${out}/sheet.json`,
      `@map/${id}.osm`,
      `@built/${id}.osm`,
    ].filter((p) => !map.outputs.includes(p)),
    map.outputs.length ? map.outputs : [`${out}/sheet.json`],
    'Rebuild cached sheet, character, look and existing frontage offline. Missing cached layers need explicit source acquisition outside this run.',
  );
  add(
    'aerial-fetch',
    'automatic',
    ['route'],
    [route, `${dir}/aerial-source.json`, '@aerial-inventory'],
    ['@work/aerial-cache.json'],
    'Supply cached dated imagery and matching SHA-256 receipts. Network acquisition is disabled; legacy aerial cache is accepted.',
  );
  const aerial = compose(['aerial-width']);
  add(
    'aerial-width',
    'automatic',
    ['aerial-fetch'],
    aerial.inputs.length ? aerial.inputs : [route, `${dir}/aerial-source.json`],
    [
      `${out}/aerial-width.json`,
      '@work/cache/aerial/review.json',
      '@work/cache/aerial/summary.png',
      ...(adapters.aerialOutputs ?? []),
    ],
    'Run the existing spectral detector offline. Results remain review-required curb candidates.',
  );
  add(
    'aerial-read',
    'agent-read',
    ['aerial-width'],
    [route, `${out}/aerial-width.json`, `${dir}/aerial-read.json`],
    [`${out}/aerial-read-width.json`],
    'Inspect cached overlays and RGB crops; reconcile route alignment and ambiguous curbs; preserve measured/inferred/unknown cells and owner withholding. Existing visual files are evidence, not an attested producer run.',
  );
  add(
    'reference-lap',
    'agent-read',
    ['geometry'],
    [route, `${out}/game.json`, '@lap-input'],
    ['@work/lap/observations.json'],
    'Owner supplies a lap recording; agent verifies variant/direction, stationary trim, ordered corner anchors and uncertainty. Intake automation is deferred at this boundary. Produce sanitized lintLapSheet rows, never names/brands/people.',
  );
  const dressing = compose(['dressing']);
  add(
    'dressing',
    'automatic',
    ['map-character', 'reference-lap'],
    dressing.inputs.length
      ? dressing.inputs
      : [route, `${out}/game.json`, '@work/lap/observations.json'],
    [`${out}/dressing.json`],
    'Cats has an existing compiler; other courses need a declarative DressingSource. Preserve per-side owner/reference/generated precedence.',
  );
  add(
    'width-profile',
    'owner',
    ['geometry', 'aerial-read', 'reference-lap'],
    [route, `${out}/game.json`, `${dir}/width.json`],
    ['@work/width-profile.json'],
    'Integrate the crit-width compiler before building width.json: pinned route identity, real-meter knots spanning the lap, physical widths/offsets, evidence per knot, matching loop seam and smoothstep edge-slope validation. No sparse-cell promotion or invented gap widths.',
  );
  add(
    'manifest-stale',
    'automatic',
    [],
    [`${dir}/manifest.json`],
    ['@work/upstream-status.json'],
    'Report original producer attestations and stale reasons without upgrading unverified snapshots.',
  );
  add(
    'review-pack',
    'owner',
    ['dressing', 'width-profile', 'geometry-lint'],
    [`${out}/game.json`, `${out}/dressing.json`],
    ['@work/review/manifest.json'],
    'Review-pack selector is deferred: choose 6–8 pinned start/finish, pinch, hill and recognizable-feature anchors, camera settings and localized reference frames. Screen capture is a later separate step.',
  );
  return specs;
}
