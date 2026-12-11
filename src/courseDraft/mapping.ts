import type { SectorConfig } from '../track/types';
import { steepestUphill } from './grades';
import type { ClimbRank, Facts, SectionKind } from './source';
import type { RoadFile } from './types';

/** What a section kind becomes as a sector: how many game metres a real metre gets, and the scales. */
export interface KindRow {
  readonly density: number;
  readonly turnScale: number;
  readonly maxCurvature: number;
  readonly gradeScale: number;
  readonly maxGrade: number;
  readonly musicLift: number;
}

/*
 * How the densities were fitted (game metres per real metre), from the sectors Winters and the
 * Cantelow slice ship:
 *   rolling / false-flat  0.123  the five Winters flats pooled: 3,700 game m for 30,060 real m
 *                                 (each ships between 0.105 and 0.147).
 *   climb / kicker        0.121  the Cantelow climb: 800 game m for 6,598 real m. The only shipped
 *                                 climb, so a short climb is a straight-line reading of it.
 *   descent               0.26   a judgment: see below.
 * Every sector is its real length times its kind's density, so length tracks the road.
 */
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

/**
 * The shortest sector the table will make. Game length follows real length by the density of the
 * kind, so a 417 m kicker (0.121 a metre: 50 game m) is far shorter than a 1.6 km climb (190); this
 * floor only stops a sliver. Winters' shortest ships at 300, but those are flats and a feed: the
 * floor is a third of that. The engine has not yet been shown a sector this short (a check owed).
 */
export const MIN_SECTOR_GAME_M = 100;

/** The sector that ends at the feed zone holds the 300 m feed piece, as Winters' own feed sector does. */
export const FEED_SECTOR_MIN_GAME_M = 300;

/** The shortest game length of a listed climb's sector, by rank: what it is worth in a race. */
export const RANK_FLOOR_GAME_M: Readonly<Record<ClimbRank, number>> = {
  decisive: 500,
  named: 300,
  kicker: 150,
};
const RANK_LABEL: Readonly<Record<ClimbRank, string>> = {
  decisive: 'decisive climb',
  named: 'named climb',
  kicker: 'named kicker',
};

export interface SectorLength {
  readonly id: string;
  readonly name: string;
  /** The length the kind's density gives (never under the minimum). */
  readonly densityM: number;
  /** The length the sector gets. */
  readonly gameM: number;
  /** Why it is longer than the density length, when it is. */
  readonly floor?: string;
}

type Section = Facts['sections'][number];
type FactClimb = Facts['climbs'][number];

/** The climb that lies in a section: the one with most of its span inside, if that is over half of it. */
function climbOf(facts: Facts, s: Section): FactClimb | undefined {
  let best: { c: FactClimb; inside: number } | undefined;
  for (const c of facts.climbs) {
    const inside = Math.min(c.summitM, s.toM) - Math.max(c.footM, s.fromM);
    if (inside > (c.summitM - c.footM) / 2 && (!best || inside > best.inside)) best = { c, inside };
  }
  return best?.c;
}

/**
 * Each section's game length and why. The density length is real length times the kind's density.
 * A listed climb's sector is raised to its rank's floor, and the sector that ends at the feed zone
 * to the feed piece's 300 m, whichever is larger; a climb's own `gameLengthM` replaces all of it.
 */
export function sectorLengths(facts: Facts): SectorLength[] {
  return facts.sections.map((s) => {
    const row = KIND_TABLE[s.kind];
    const densityM = Math.max(
      MIN_SECTOR_GAME_M,
      Math.round(((s.toM - s.fromM) * row.density) / 10) * 10,
    );
    const climb = climbOf(facts, s);
    if (climb?.gameLengthM !== undefined) {
      return { id: s.id, name: s.name, densityM, gameM: climb.gameLengthM, floor: 'set by hand' };
    }
    const floors: [number, string][] = [];
    if (Math.abs(s.toM - facts.feedM) < 1) floors.push([FEED_SECTOR_MIN_GAME_M, 'feed piece']);
    if (climb) floors.push([RANK_FLOOR_GAME_M[climb.rank], RANK_LABEL[climb.rank]]);
    const top = floors.sort((a, b) => b[0] - a[0])[0];
    if (top && top[0] > densityM) {
      return { id: s.id, name: s.name, densityM, gameM: top[0], floor: top[1] };
    }
    return { id: s.id, name: s.name, densityM, gameM: densityM };
  });
}

/** A sector's steepest stretch is aimed this far under its grade cap, so it is shown, not flattened. */
const CAP_HEADROOM = 0.95;

/**
 * The grade scale for a steepness: the table's, brought down only as far as keeps the steepest 300 m
 * under the cap, to a tenth, and never under 1 (the road itself). Winters' shipped scales (3.2 on a
 * climb, 1.5 elsewhere) are plain table values with no such fit: Cantelow's own 10.1 % reaches the
 * 16 % cap at 3.2, as every steep climb does.
 */
function fitScale(row: KindRow, steepest: number): number {
  if (steepest <= 0) return row.gradeScale;
  const room = Math.floor(((CAP_HEADROOM * row.maxGrade) / steepest) * 10) / 10;
  return Math.max(1, Math.min(row.gradeScale, room));
}

/** Climbs and kickers share one scale, so the order of steepness between them is the road's. */
const CLIMBING: readonly SectionKind[] = ['climb', 'kicker'];

/**
 * One sector per section, contiguous in game and real metres. Game lengths round to ten metres.
 * The grade scale is chosen per sector from the road: one shared scale for every climb (the
 * steepest of them lands under the cap), the table's scale brought down for any other sector that
 * would reach its cap.
 */
export function buildSectors(facts: Facts, road: RoadFile): SectorConfig[] {
  const steepest = (s: Facts['sections'][number]): number => steepestUphill(road, s.fromM, s.toM);
  const climbing = facts.sections.filter((s) => CLIMBING.includes(s.kind));
  const climbScale = fitScale(KIND_TABLE.climb, Math.max(0, ...climbing.map(steepest)));
  const lengths = sectorLengths(facts);
  const sectors: SectorConfig[] = [];
  let game = 0;
  for (const s of facts.sections) {
    const row = KIND_TABLE[s.kind];
    const length = (lengths.find((l) => l.id === s.id) as SectorLength).gameM;
    sectors.push({
      name: s.id,
      gameStart: game,
      gameEnd: game + length,
      realStartM: Math.round(s.fromM),
      realEndM: Math.round(s.toM),
      turnScale: row.turnScale,
      maxCurvature: row.maxCurvature,
      gradeScale: CLIMBING.includes(s.kind) ? climbScale : fitScale(row, steepest(s)),
      maxGrade: row.maxGrade,
      musicLift: row.musicLift,
    });
    game += length;
  }
  return sectors;
}

/** How sector length is set, in words, for the report. Read from the table, so it cannot drift. */
export function lengthRuleLines(lengthened: readonly SectorLength[] = []): string[] {
  const d = (k: SectionKind): string => String(KIND_TABLE[k].density);
  return [
    `Game length of a sector is its real length times a density for its kind, rounded to ten metres, with a floor of ${MIN_SECTOR_GAME_M} game metres (${FEED_SECTOR_MIN_GAME_M} for the sector that ends at the feed zone, which holds the feed piece).`,
    `Rolling and false flat: ${d('rolling')} game metres per real metre, the five Winters flats pooled (3,700 game m for 30,060 real m; each ships between 0.105 and 0.147).`,
    `Climb and kicker: ${d('climb')} game metres per real metre, the Cantelow climb (800 game m for 6,598 real m). It is the only shipped climb, so a short climb is a straight-line reading of it.`,
    `Floors by climb rank, in game metres, for a climb listed in course.json: decisive ${RANK_FLOOR_GAME_M.decisive}, named ${RANK_FLOOR_GAME_M.named}, kicker ${RANK_FLOOR_GAME_M.kicker}. A climb's sector takes the density length or its floor, whichever is larger; a climb's own gameLengthM in course.json replaces both.`,
    `What the engine needs (src/track/build.ts): a sector is a positive span in whole steps of 5 m (the engine's 5 m step is set in src/track/courses/index.ts), contiguous, and the lap a multiple of the step; it blurs each seam over about 25 m (5 samples) and holds every sample to its own sector's caps. It assumes no minimum length beyond that, so the ${MIN_SECTOR_GAME_M} m floor here is a drawing choice, not an engine limit.`,
    `Descent: ${d('descent')} game metres per real metre, a judgment between the flats (${d('rolling')}) and Cantelow's showcase descent (0.559, 900 game m for 1,609 real m), so a long descent cannot take half a lap.`,
    lengthened.length
      ? `Lengthened by a floor: ${lengthened.map((l) => `${l.name}: ${l.densityM} by density, ${l.gameM} as ${/^[aeiou]/.test(l.floor ?? '') ? 'an' : 'a'} ${l.floor}`).join('; ')}.`
      : 'Nothing is lengthened by a floor.',
  ];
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

/** Rejoin mapping fragments for section-level summaries, never for distance lookup. */
export function sectionSpans(sectors: readonly SectorConfig[]): SectorConfig[] {
  const spans: SectorConfig[] = [];
  for (const sector of sectors) {
    const previous = spans.at(-1);
    if (
      previous?.name === sector.name &&
      previous.realEndM === sector.realStartM &&
      previous.gameEnd === sector.gameStart
    ) {
      spans[spans.length - 1] = { ...previous, realEndM: sector.realEndM, gameEnd: sector.gameEnd };
    } else spans.push(sector);
  }
  return spans;
}
