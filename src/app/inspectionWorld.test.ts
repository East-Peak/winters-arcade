// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { draftShape } from '../test/courseShapes';
import { buildCompiledCourse } from '../track/courses/compiled';
import { registerCompiledCourse } from '../track/courses';
import { createWorlds } from './worlds';
import { createHud } from '../ui/hud';

it('uses an open outline in the real world wiring for point-to-point inspection', () => {
  const { game, road } = draftShape('point-to-point');
  registerCompiledCourse(buildCompiledCourse('inspection-open', game, road));
  const { world } = createWorlds(
    {
      kits: ['#fff'],
      hud: createHud(),
      touch: { setAction: () => undefined },
      audio: { setTerrain: () => undefined, setSection: () => undefined },
      now: () => 0,
      scene: () => null,
    },
    'inspection-open',
  );
  const points = world.current.readouts.root
    .querySelector('.wr-map-loop')!
    .getAttribute('points')!
    .split(' ');
  expect(points).toHaveLength(road.points.length);
  expect(points[0]).not.toBe(points.at(-1));
});
