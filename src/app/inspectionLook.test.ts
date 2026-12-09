import { expect, it, vi } from 'vitest';
import { registerInspectionLook } from './inspectionLook';
import { registeredLook } from '../render/defaultLook';
import { buildCompiledCourse } from '../track/courses/compiled';
import { draftShape } from '../test/courseShapes';

it('keeps inspection usable with a neutral look if the summary chunk fails', async () => {
  const { game, road } = draftShape('criterium');
  const compiled = buildCompiledCourse('failed-summary', game, road);
  const note = vi.fn();
  await registerInspectionLook(
    compiled,
    async () => {
      throw new Error('offline');
    },
    note,
  );
  expect(registeredLook('failed-summary')).toMatchObject({
    biome: 'city-streets',
    season: 'unknown',
    lengthM: game.sectors.at(-1)!.realEndM,
  });
  expect(note).toHaveBeenCalledTimes(1);
});
