// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorlds } from '../app/worlds';
import { createHud } from '../ui/hud';
import { LESSONS } from './director';
import { trainingTrack, setupLesson } from './race';

it('gives the scene, HUD and simulation the same tutorial cup and attack zone', () => {
  const { world } = createWorlds(
    {
      transformTrack: trainingTrack,
      kits: ['#fff'],
      hud: createHud(),
      touch: { setAction: () => undefined },
      audio: { setTerrain: () => undefined, setSection: () => undefined },
      now: () => 0,
      scene: () => null,
    },
    'slice',
  );
  const pad = world.current.track.course.pieces.find((p) => p.id === 'tutorial-pad');
  expect(pad?.kind).toBe('pad');
  if (pad?.kind !== 'pad') throw Error('Missing pad');
  expect(world.current.padAt(pad.from + 1)).toBe(true);
  world.current.painter.paint({
    race: setupLesson(world.current.track, LESSONS[0]!, 42),
    screen: 'racing',
    easing: false,
    canArgue: false,
  });
  expect(world.current.readouts.root.querySelector('.wr-tick-pad')).not.toBeNull();
  world.current.readouts.dispose();
});
