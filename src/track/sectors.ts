import type { SectorConfig } from './types';

/** Sector containing `s`; seams belong to the later sector, out-of-range clamps to the ends. */
export function findSector(sectors: readonly SectorConfig[], s: number): SectorConfig {
  for (let i = sectors.length - 1; i > 0; i--) {
    if (s >= sectors[i]!.gameStart) return sectors[i]!;
  }
  return sectors[0]!;
}
