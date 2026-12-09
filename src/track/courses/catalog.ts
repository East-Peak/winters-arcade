import type { RoadFile } from '../../courseDraft/types';
import { createCompiledRegistry, type CompiledGame } from './compiled';

/** Vite discovers merged outputs at startup/build time; every JSON payload remains a lazy chunk. */
export const compiledRegistry = createCompiledRegistry(
  import.meta.glob<CompiledGame>('../../../courses-src/*/out/game.json', { import: 'default' }),
  import.meta.glob<RoadFile>('../../../courses-src/*/out/road.json', { import: 'default' }),
);
