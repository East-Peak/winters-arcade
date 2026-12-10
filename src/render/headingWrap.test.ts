import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { wrapAngle } from '../track/geometry';
import { buildCompiledCourse } from '../track/courses/compiled';
import type { Track } from '../track/types';
import { cameraPose, LANDSCAPE_RIG, type CameraPose } from './camera';
import { lookBackPose } from './lookBack';
import { bunchOf, flybyPose, SHOT_NAMES } from './flyby';
import { testCameraPose, TEST_CAMERAS } from './testCameras';

const read = (file: string) =>
  JSON.parse(readFileSync(`courses-src/winters-criterium/out/${file}.json`, 'utf8'));
const c = buildCompiledCourse('winters-criterium', read('game'), read('road'));
const track = c.build(3);
// An independently unwrapped reference track: same physical road and same sim curvature.
let heading = track.samples[0]!.heading;
const reference = {
  ...track,
  samples: track.samples.map((p, i) => {
    if (i) heading += wrapAngle(p.heading - track.samples[i - 1]!.heading);
    return { ...p, heading };
  }),
};
const cameras: [string, (t: Track, s: number) => CameraPose][] = [
  ['chase', (t, s) => cameraPose(t, s, 2, LANDSCAPE_RIG)],
  ['look back', (t, s) => lookBackPose(t, s, 2, LANDSCAPE_RIG, 0.5)],
  ...SHOT_NAMES.map((shot): [string, (t: Track, s: number) => CameraPose] => [
    shot,
    (t, s) => flybyPose(t, shot, 1, bunchOf([{ s, d: 2 }], 12), { anchorS: s }),
  ]),
  ...TEST_CAMERAS.map((camera): [string, (t: Track, s: number) => CameraPose] => [
    camera,
    (t, s) => testCameraPose(t, camera, s, 2),
  ]),
];
it.each(cameras)(
  '%s camera does not swing through the long angular path at a compiled join',
  (_, pose) => {
    for (let s = 800; s <= 850; s += 0.5) {
      const actual = pose(track, s);
      const expected = pose(reference, s);
      for (const point of ['position', 'target'] as const)
        for (const axis of ['x', 'y', 'z'] as const)
          expect(actual[point][axis], `s=${s} ${point}.${axis}`).toBeCloseTo(
            expected[point][axis],
            8,
          );
    }
  },
);
