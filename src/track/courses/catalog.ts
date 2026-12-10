import type { AerialWidthEvidence } from '../../courseDraft/aerialWidthEvidence';
import { activateWidth } from '../../courseDraft/widthActivation';
import type { WidthSource } from '../../courseDraft/roadWidth';
import type { RoadFile } from '../../courseDraft/types';
import { createCompiledRegistry, type CompiledGame } from './compiled';

/** Vite discovers merged outputs at startup/build time; every JSON payload remains a lazy chunk. */
const base = createCompiledRegistry(
  import.meta.glob<CompiledGame>('../../../courses-src/*/out/game.json', { import: 'default' }),
  import.meta.glob<RoadFile>('../../../courses-src/*/out/road.json', { import: 'default' }),
);

const sources = import.meta.glob<string>('../../../courses-src/*/course.json', {
  query: '?raw',
  import: 'default',
});
const routes = import.meta.glob<string>('../../../courses-src/*/route.gpx', {
  query: '?raw',
  import: 'default',
});
const widths = import.meta.glob<WidthSource>('../../../courses-src/*/width.json', {
  import: 'default',
});
const aerials = import.meta.glob<AerialWidthEvidence>(
  '../../../courses-src/*/out/aerial-read-width.json',
  { import: 'default' },
);
const games = import.meta.glob<CompiledGame>('../../../courses-src/*/out/game.json', {
  import: 'default',
});
const pending = new Map<string, ReturnType<typeof base.load>>();
export const compiledRegistry = {
  ids: base.ids,
  load(id: string) {
    let result = pending.get(id);
    if (!result) {
      result = base.load(id).then(async (compiled) => {
        if (!compiled || compiled.course.kind !== 'criterium') return compiled;
        const path = `../../../courses-src/${id}/`;
        const [source, route, evidence, game, aerial] = await Promise.all([
          sources[path + 'course.json']!(),
          routes[path + 'route.gpx']!(),
          widths[path + 'width.json']?.(),
          games[path + 'out/game.json']!(),
          aerials[path + 'out/aerial-read-width.json']?.(),
        ]);
        return activateWidth(compiled, game.inputs, source, route, evidence, aerial);
      });
      pending.set(id, result);
      void result.catch(() => pending.delete(id));
    }
    return result;
  },
};
