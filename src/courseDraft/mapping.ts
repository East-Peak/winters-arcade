import type { SectorConfig } from '../track/types';
import type { Facts, SectionKind } from './source';

/** What a section kind becomes as a sector: how many game metres a real metre gets, and the scales. */
export interface KindRow {
  readonly density: number;
  readonly turnScale: number;
  readonly maxCurvature: number;
  readonly gradeScale: number;
  readonly maxGrade: number;
  readonly musicLift: number;
}

const ROLLING: KindRow = {
  // Winters' flats: 3,700 game metres for 30,060 real.
  density: 0.123,
  turnScale: 1.0,
  maxCurvature: 1 / 60,
  gradeScale: 1.5,
  maxGrade: 0.06,
  musicLift: 0,
};
const CLIMB: KindRow = {
  // The Cantelow climb: 800 game metres for 6,598 real.
  density: 0.121,
  turnScale: 0.5,
  maxCurvature: 1 / 35,
  gradeScale: 3.2,
  maxGrade: 0.16,
  musicLift: 0,
};

/**
 * Fitted to what Winters and the Cantelow slice use today. The descent's density is the one
 * judgment: the flats take 0.123 and Cantelow's showcase descent 0.559; a long descent must not
 * eat half the lap, so it sits at the geometric mean of the two. The scales are Cantelow's.
 */
export const KIND_TABLE: Readonly<Record<SectionKind, KindRow>> = {
  rolling: ROLLING,
  'false-flat': ROLLING,
  climb: CLIMB,
  kicker: CLIMB,
  descent: {
    density: 0.26,
    turnScale: 1.0,
    maxCurvature: 1 / 70,
    gradeScale: 1.5,
    maxGrade: 0.16,
    musicLift: 2,
  },
};

/** The shortest sector Winters ships (Allendale and the feed). A short section gets this, not a few metres. */
export const MIN_SECTOR_GAME_M = 300;

/** One sector per section, contiguous in game and real metres. Game lengths round to ten metres. */
export function buildSectors(facts: Facts): SectorConfig[] {
  const sectors: SectorConfig[] = [];
  let game = 0;
  for (const s of facts.sections) {
    const row = KIND_TABLE[s.kind];
    const length = Math.max(
      MIN_SECTOR_GAME_M,
      Math.round(((s.toM - s.fromM) * row.density) / 10) * 10,
    );
    sectors.push({
      name: s.id,
      gameStart: game,
      gameEnd: game + length,
      realStartM: Math.round(s.fromM),
      realEndM: Math.round(s.toM),
      turnScale: row.turnScale,
      maxCurvature: row.maxCurvature,
      gradeScale: row.gradeScale,
      maxGrade: row.maxGrade,
      musicLift: row.musicLift,
    });
    game += length;
  }
  return sectors;
}

type Axis = 'real' | 'game';

function map(sectors: readonly SectorConfig[], from: Axis, v: number): number {
  const start = (s: SectorConfig) => (from === 'real' ? s.realStartM : s.gameStart);
  const end = (s: SectorConfig) => (from === 'real' ? s.realEndM : s.gameEnd);
  const first = sectors[0] as SectorConfig;
  const last = sectors[sectors.length - 1] as SectorConfig;
  const out = (s: SectorConfig, side: 'start' | 'end') =>
    from === 'real'
      ? side === 'start'
        ? s.gameStart
        : s.gameEnd
      : side === 'start'
        ? s.realStartM
        : s.realEndM;
  if (v <= start(first)) return out(first, 'start');
  if (v >= end(last)) return out(last, 'end');
  const s = sectors.find((c) => v < end(c)) as SectorConfig;
  const t = (v - start(s)) / (end(s) - start(s));
  return out(s, 'start') + t * (out(s, 'end') - out(s, 'start'));
}

/** Where a real lap metre stands in the game, clamped to the lap. */
export const realToGame = (sectors: readonly SectorConfig[], m: number): number =>
  map(sectors, 'real', m);
/** The real lap metre under a game metre, clamped to the lap. */
export const gameToReal = (sectors: readonly SectorConfig[], g: number): number =>
  map(sectors, 'game', g);
