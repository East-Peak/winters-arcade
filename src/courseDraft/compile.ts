import type { Lake, SetPiece } from '../track/course';
import type { SectorConfig } from '../track/types';
import { compileGeometry, vertexCorners, type CompiledGeometry } from './geometry';
import { findCorners } from './corners';
import { chooseKomClimb } from './kom';
import { buildSectors, realToGame, sectorLengths, type SectorLength } from './mapping';
import { applyOverrides } from './overrides';
import { placeStock, positionOf } from './pieces';
import { resolveFacts, type CourseSource, type EventCard, type SectionKind } from './source';
import type { RoadFile } from './types';
import { conditionRoad } from './conditioning';

/** Bump when a rule changes, so a draft says which compiler wrote it. */
const METRES_PER_MILE = 1609.344;

export const GENERATOR = 'course-draft/1';

export interface CompileInput {
  readonly source: CourseSource;
  /** The road the sectors map onto: the lap resampled from the route, or a shipped road file. */
  readonly road: RoadFile;
  /** SHA-256 of the route file and of the course file, as hex. */
  readonly hashes: { readonly route: string; readonly course: string };
}

export interface Draft {
  /** Absent means a closed real outline, independent of the playable road. */
  readonly outlineClosed?: false;
  readonly kind?: CourseSource['kind'];
  readonly shape?: CourseSource['shape'];
  readonly geometry?: CompiledGeometry;
  readonly generator: string;
  readonly inputs: { readonly routeSha256: string; readonly courseSha256: string };
  readonly id: string;
  readonly event: Omit<EventCard, 'source'>;
  readonly direction: string;
  readonly lapRealM: number;
  readonly lapGameM: number;
  readonly sectors: readonly SectorConfig[];
  /** The sectors a floor (a climb's rank, the feed piece) made longer than the density gives. */
  readonly lengthened: readonly SectorLength[];
  readonly pieces: readonly SetPiece[];
  /** Reservoirs and lakes beside the road, in game metres; none if the course file has none. */
  readonly water: readonly Lake[];
  /** What the rules could not place, and why. */
  readonly skipped: readonly string[];
  /** Choices the rules made that a person should know of. */
  readonly notes: readonly string[];
  /** The sections the sectors came from, with the names and kinds a person reads. */
  readonly sections: readonly { id: string; name: string; kind: SectionKind }[];
  readonly climbs: readonly { id: string; name: string; footM: number; summitM: number }[];
  readonly landmarks: readonly { id: string; name: string; realM: number }[];
  /** Real metres in one of the course's own miles: the organizer's mile stretched over the measured route. */
  readonly metresPerMile: number;
  /** Where the race is won. It need not be the lap line. */
  readonly finish: {
    readonly realM: number;
    readonly gameM: number;
    readonly lapLineGameM: number;
  };
  readonly corners: readonly {
    readonly realM: number;
    readonly gameM: number;
    readonly turnDeg: number;
    readonly targetSpeed?: number;
  }[];
  /** Every named feature a hand touch may anchor to. */
  readonly anchors: Readonly<Record<string, { readonly realM: number; readonly gameM: number }>>;
}

const isClimbKind = (kind: SectionKind | undefined): boolean =>
  kind === 'climb' || kind === 'kicker';

/** The climb and kicker sectors as game-metre ranges, adjoining ones joined. */
function climbRanges(
  sectors: readonly SectorConfig[],
  kinds: ReadonlyMap<string, SectionKind>,
): [number, number][] {
  const ranges: [number, number][] = [];
  for (const s of sectors) {
    if (!isClimbKind(kinds.get(s.name))) continue;
    const last = ranges[ranges.length - 1];
    if (last && last[1] === s.gameStart) last[1] = s.gameEnd;
    else ranges.push([s.gameStart, s.gameEnd]);
  }
  return ranges;
}

/** The draft course: sectors from the table, stock pieces by rule, then the hand touches. Deterministic. */
export function compileDraft({ source, road, hashes }: CompileInput): Draft {
  const conditioned = source.kind === 'criterium';
  if (conditioned) road = conditionRoad(road);
  const facts = resolveFacts(source, road.length_m);
  const precise = source.kind === 'criterium' || source.shape === 'out-and-back';
  let sectors = buildSectors(facts, road).map((s) =>
    precise
      ? {
          ...s,
          realStartM: facts.sections.find((section) => section.id === s.name)!.fromM,
          realEndM: facts.sections.find((section) => section.id === s.name)!.toM,
          gameStart: facts.sections.find((section) => section.id === s.name)!.fromM,
          gameEnd: facts.sections.find((section) => section.id === s.name)!.toM,
          turnScale: 1,
          gradeScale: 1,
          maxCurvature: 1 / 4,
        }
      : s,
  );
  // Precise courses retain fractional metres, including the lap-line finish.
  const toGame = (realM: number): number =>
    precise
      ? realM === facts.lapM
        ? sectors.at(-1)!.gameEnd
        : realToGame(sectors, realM)
      : Math.round(realToGame(sectors, realM));
  let lapGameM = (sectors[sectors.length - 1] as SectorConfig).gameEnd;

  const main = facts.climbs.find((c) => c.main);
  if (facts.climbs.length > 0 && !main) throw new RangeError('course: no main climb');
  const kom = main ? chooseKomClimb(facts.climbs, facts.finishM) : undefined;
  const kinds = new Map(facts.sections.map((s) => [s.id, s.kind]));
  const stretches: [number, number][] = [];
  for (const s of sectors) {
    const kind = kinds.get(s.name);
    if (kind !== 'rolling' && kind !== 'false-flat') continue;
    const last = stretches[stretches.length - 1];
    if (last && last[1] === s.gameStart) last[1] = s.gameEnd;
    else stretches.push([s.gameStart, s.gameEnd]);
  }
  const marked = facts.junctions.map((j) => j.atM);
  const detectedCorners = precise
    ? vertexCorners(road, source.shape === 'loop', conditioned)
    : findCorners(road, marked);
  const geometry = precise
    ? compileGeometry(road, source.shape === 'loop', lapGameM, conditioned)
    : undefined;
  if (geometry) {
    // Arc centers pair surveyed vertices with fitted distances. Split source sections at
    // these knots so every consumer of the sector map uses the same local coordinate.
    const knots = [{ realM: 0, gameM: 0 }];
    let at = 0;
    // Unconditioned out-and-backs retain dense survey vertices. Only their actual
    // corners need knots; minor bends must not turn the output into thousands of sectors.
    const cornerMeters = new Set(detectedCorners.map((c) => c.atM));
    for (const piece of geometry.pieces) {
      if (
        piece.realM !== undefined &&
        piece.realM > 0 &&
        piece.realM < facts.lapM &&
        (conditioned || cornerMeters.has(piece.realM))
      )
        knots.push({ realM: piece.realM, gameM: at + piece.length / 2 });
      at += piece.length;
    }
    knots.push({ realM: facts.lapM, gameM: geometry.length });
    const intervals = knots.slice(1).map((end, i) => ({
      ...sectors[0]!,
      realStartM: knots[i]!.realM,
      realEndM: end.realM,
      gameStart: knots[i]!.gameM,
      gameEnd: end.gameM,
    }));
    sectors = sectors.flatMap((sector) => {
      const cuts = [
        sector.realStartM,
        ...knots
          .filter((k) => k.realM > sector.realStartM && k.realM < sector.realEndM)
          .map((k) => k.realM),
        sector.realEndM,
      ];
      return cuts.slice(1).map((end, i) => ({
        ...sector,
        realStartM: cuts[i]!,
        realEndM: end,
        gameStart: realToGame(intervals, cuts[i]!),
        gameEnd: realToGame(intervals, end),
      }));
    });
    lapGameM = geometry.length;
  }
  const corners = detectedCorners
    .filter((c) => c.atM < facts.lapM)
    .map((c) => {
      let gameM = 0;
      const arc = geometry?.pieces.find((piece) => {
        if (piece.realM === c.atM) return true;
        gameM += piece.length;
        return false;
      });
      return {
        realM: c.atM,
        gameM: arc && c.atM !== 0 ? gameM + arc.length / 2 : toGame(c.atM),
        turnDeg: Math.round(c.turnDeg),
        ...(arc && {
          targetSpeed: Math.min(
            Math.abs(c.turnDeg) >= 170 ? 3.5 : 7,
            Math.sqrt(3 / Math.abs(arc.curvature)),
          ),
        }),
      };
    });

  const { pieces: stock, skipped } =
    source.kind === 'criterium'
      ? {
          pieces: [{ kind: 'finish' as const, id: 'finish', at: toGame(facts.finishM) }],
          skipped: [],
        }
      : placeStock({
          lap: lapGameM,
          finish: toGame(facts.finishM),
          feedEnd: toGame(facts.feedM),
          ...(kom && {
            kom: { at: toGame(kom.climb.summitM), label: `KOM · ${kom.climb.name.toUpperCase()}` },
          }),
          ...(main && { mainFoot: toGame(main.footM) }),
          corners: corners.map((c) => c.gameM),
          stretches,
          climbs: climbRanges(sectors, kinds),
        });

  const gameAt = (name: string): number => {
    const real = facts.features[name];
    if (real === undefined) throw new RangeError(`override: no feature "${name}"`);
    return toGame(real);
  };
  const pieces = applyOverrides(stock, source.overrides, gameAt).sort(
    (a, b) => positionOf(a) - positionOf(b) || a.id.localeCompare(b.id),
  );

  for (const piece of pieces) {
    if (
      piece.kind === 'finish' &&
      (!Number.isFinite(piece.at) || piece.at < 0 || piece.at > lapGameM)
    ) {
      throw new RangeError(
        `course: piece "${piece.id}" must lie within one lap (0 to ${lapGameM})`,
      );
    }
  }

  const { name, promoter, promoterArticle, dedication, place, since, link } = source.event;
  return {
    generator: GENERATOR,
    ...(source.kind && { kind: source.kind }),
    ...(source.shape && { shape: source.shape }),
    ...(geometry && { geometry }),
    ...(!source.route.closed && { outlineClosed: false as const }),
    inputs: { routeSha256: hashes.route, courseSha256: hashes.course },
    id: source.id,
    event: {
      name,
      promoter,
      ...(promoterArticle !== undefined && { promoterArticle }),
      ...(dedication !== undefined && { dedication }),
      place,
      since,
      link,
    },
    direction: source.route.direction,
    lapRealM: facts.lapM,
    lapGameM,
    sectors,
    lengthened: precise ? [] : sectorLengths(facts).filter((l) => l.floor !== undefined),
    pieces,
    water: source.water.map((w) => ({
      id: w.id,
      name: w.name,
      side: w.side,
      from: toGame(w.from),
      to: toGame(w.to),
      shore: w.shore.map(([m, near, far]) => [toGame(m), near, far] as const),
    })),
    sections: facts.sections.map(({ id, name, kind }) => ({ id, name, kind })),
    climbs: facts.climbs.map(({ id, name, footM, summitM }) => ({ id, name, footM, summitM })),
    landmarks: facts.landmarks.map((l) => ({ id: l.id, name: l.name, realM: l.atM })),
    metresPerMile: source.units === 'miles' ? facts.lapM / source.route.lapLength : METRES_PER_MILE,
    skipped,
    notes: kom?.note ? [kom.note] : [],
    finish: { realM: facts.finishM, gameM: toGame(facts.finishM), lapLineGameM: lapGameM },
    corners,
    anchors: Object.fromEntries(
      Object.entries(facts.features).map(([name, realM]) => [
        name,
        { realM, gameM: toGame(realM) },
      ]),
    ),
  };
}
