import type { SetPiece } from '../track/course';
import type { SectorConfig } from '../track/types';
import { MIN_SECTOR_GAME_M, sectionSpans } from './mapping';
import { pieceLabel } from './pieces';
import { steepestUphill, windows } from './grades';
import type { RoadFile } from './types';

/**
 * Game metres a second, for the lap-time estimate: Winters ships "about 4 minutes" for 6,000 m.
 * A placeholder until a reference rider rides the course; it is the same for every course.
 */
export const REFERENCE_SPEED_MS = 25;
/** A road reads as climbing where it gains this much over 300 m. */
const CLIMB_GRADE = 0.03;
const KOM_FINISH_CLEAR = 100;
const LAP_RATIO: readonly [number, number] = [0.75, 1.33];
const GAP_RATIO = 1.25;

export interface Card {
  readonly lapGameM: number;
  readonly lapRealM: number;
  readonly estLapSeconds: number;
  readonly climbingShare: number;
  readonly climbGainM: number;
  readonly longestGapM: number;
  readonly longestGapBetween: readonly [string, string];
  readonly steepestGameGrade: number;
}

export interface RaceLength {
  readonly times: number;
  readonly gameM: number;
  readonly seconds: number;
}

/**
 * A race of 1, 2 or 3 times up the finish: the finish is short of the lap line, so N times is
 * N minus 1 whole laps plus the distance from the start to the finish. Time is distance over the
 * fixed reference speed, as everywhere in the report.
 */
export function raceLengths(lapGameM: number, finishGameM: number): RaceLength[] {
  return [1, 2, 3].map((times) => {
    const gameM = (times - 1) * lapGameM + finishGameM;
    return { times, gameM, seconds: gameM / REFERENCE_SPEED_MS };
  });
}

export interface SectorRow {
  readonly name: string;
  /** What a person calls the sector: the section's own name. */
  readonly label: string;
  readonly realM: number;
  readonly gameM: number;
  readonly realMeanGrade: number;
  readonly realMaxGrade: number;
  readonly gameMaxGrade: number;
  /** The grade cap flattened this sector: the scaled grade went over `maxGrade`. */
  readonly capped: boolean;
}

function heightAt(road: RoadFile, m: number): number {
  const p = road.points;
  const last = p[p.length - 1] as (typeof p)[number];
  if (m >= last.m) return last.ele;
  const i = Math.max(0, Math.floor(m / road.step_m));
  const a = p[i] as (typeof p)[number];
  const b = p[i + 1] as (typeof p)[number];
  return a.ele + ((b.ele - a.ele) * (m - a.m)) / (b.m - a.m);
}

export function sectorRows(
  road: RoadFile,
  sectors: readonly SectorConfig[],
  labels: Readonly<Record<string, string>> = {},
): SectorRow[] {
  return sectionSpans(sectors).map((s) => {
    const realMax = steepestUphill(road, s.realStartM, s.realEndM);
    const gameMax = Math.min(s.maxGrade, s.gradeScale * realMax);
    return {
      name: s.name,
      label: labels[s.name] ?? s.name,
      realM: s.realEndM - s.realStartM,
      gameM: s.gameEnd - s.gameStart,
      realMeanGrade:
        (heightAt(road, s.realEndM) - heightAt(road, s.realStartM)) / (s.realEndM - s.realStartM),
      realMaxGrade: realMax,
      gameMaxGrade: gameMax,
      capped: s.gradeScale * realMax > s.maxGrade + 1e-9,
    };
  });
}

const marks = (p: SetPiece): number =>
  p.kind === 'feed' ? p.handUp : p.kind === 'pad' || p.kind === 'bales' ? p.from : p.at;

/** The report card: a handful of figures that flag a course's shape; none of them tunes anything. */
export function makeCard(
  road: RoadFile,
  sectors: readonly SectorConfig[],
  pieces: readonly SetPiece[],
): Card {
  const lapGameM = (sectors[sectors.length - 1] as SectorConfig).gameEnd;
  const lapRealM = (sectors[sectors.length - 1] as SectorConfig).realEndM;
  const w = windows(road);
  const gain = road.points
    .slice(1)
    .reduce((sum, pt, i) => sum + Math.max(0, pt.ele - (road.points[i] as { ele: number }).ele), 0);
  const stops: { at: number; name: string }[] = [
    { at: 0, name: 'Lap start' },
    ...pieces.filter((p) => p.kind !== 'bales').map((p) => ({ at: marks(p), name: pieceLabel(p) })),
    { at: lapGameM, name: 'Lap end' },
  ].sort((a, b) => a.at - b.at);
  let gap = { size: 0, between: ['Lap start', 'Lap end'] as [string, string] };
  stops.slice(1).forEach((s, i) => {
    const from = stops[i] as (typeof stops)[number];
    if (s.at - from.at > gap.size) gap = { size: s.at - from.at, between: [from.name, s.name] };
  });
  return {
    lapGameM,
    lapRealM,
    estLapSeconds: lapGameM / REFERENCE_SPEED_MS,
    climbingShare: w.filter((x) => x.grade >= CLIMB_GRADE).length / w.length,
    climbGainM: Math.round(gain * 10) / 10,
    longestGapM: gap.size,
    longestGapBetween: gap.between,
    steepestGameGrade: Math.max(...sectorRows(road, sectors).map((r) => r.gameMaxGrade)),
  };
}

/** What the card gives away: each is a question for a person, not an error. */
export function flagsOf(
  card: Card,
  rows: readonly SectorRow[],
  pieces: readonly SetPiece[],
  baseline: Card | undefined,
): string[] {
  const flags: string[] = [];
  for (const r of rows) {
    if (r.capped) {
      flags.push(
        `Sector ${r.label}: the grade cap flattens it (real max ${pct(r.realMaxGrade)} scaled past the cap, shown as ${pct(r.gameMaxGrade)}).`,
      );
    }
  }
  const atMinimum = rows.filter((r) => r.gameM === MIN_SECTOR_GAME_M);
  for (const r of atMinimum) {
    flags.push(
      `Sector ${r.label} sits at the minimum (${MIN_SECTOR_GAME_M} m) for ${metres(r.realM)} real m of road.`,
    );
  }
  if (new Set(atMinimum.map((r) => r.realM)).size > 1) {
    const list = atMinimum.map((r) => `${r.label} (${metres(r.realM)} real m)`);
    flags.push(
      `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]} come out the same length, ${MIN_SECTOR_GAME_M} game m, though the road differs.`,
    );
  }
  const finish = pieces.find((p) => p.kind === 'finish') as { at: number } | undefined;
  const kom = pieces.find((p) => p.kind === 'kom') as { at: number; id: string } | undefined;
  if (finish && kom && Math.abs(finish.at - kom.at) < KOM_FINISH_CLEAR) {
    flags.push(
      `The KOM (${kom.at} m) stands within ${KOM_FINISH_CLEAR} m of the finish (${finish.at} m): a hand touch decides which one the last climb shows.`,
    );
  }
  if (finish && finish.at < card.lapGameM - 10) {
    flags.push(
      `The finish (${finish.at} m) is ${card.lapGameM - finish.at} m short of the lap line (${card.lapGameM} m): the engine's separate finish must carry it.`,
    );
  }
  if (baseline) {
    const ratio = card.lapGameM / baseline.lapGameM;
    if (ratio < LAP_RATIO[0] || ratio > LAP_RATIO[1]) {
      flags.push(
        `The lap length is ${ratio.toFixed(2)} times the baseline's (${card.lapGameM} against ${baseline.lapGameM} game metres).`,
      );
    }
    if (card.longestGapM > GAP_RATIO * baseline.longestGapM) {
      flags.push(
        `The longest stretch with no decision (${card.longestGapM} m, ${card.longestGapBetween.join(' to ')}) is over ${GAP_RATIO} times the baseline's (${baseline.longestGapM} m).`,
      );
    }
  }
  return flags;
}

const metres = (m: number): string => m.toLocaleString('en-US');
const pct = (g: number): string => `${(g * 100).toFixed(1)} %`;
const clock = (s: number): string =>
  `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export interface ReportInput {
  readonly title: string;
  readonly card: Card;
  readonly baselineName?: string;
  readonly baseline?: Card;
  readonly rows: readonly SectorRow[];
  readonly flags: readonly string[];
  /** Choices the rules made that a person should know of. */
  readonly notes?: readonly string[];
  /** How sector lengths were set, one line each. */
  readonly lengthRule?: readonly string[];
  /** Where the race is won, for the race lengths table; left out, no table. */
  readonly races?: {
    readonly finishGameM: number;
    readonly onePass?: boolean;
    readonly climbName?: string | undefined;
  };
}

/** The report as markdown, the course beside the baseline. Deterministic: no dates. */
export function renderReport({
  title,
  card,
  baselineName,
  baseline,
  rows,
  flags,
  notes = [],
  lengthRule = [],
  races,
}: ReportInput): string {
  const metrics: [string, (c: Card) => string][] = [
    ['Lap length, game metres', (c) => String(c.lapGameM)],
    ['Lap length, real metres', (c) => String(c.lapRealM)],
    ['Estimated lap time (distance over a fixed 25 m/s)', (c) => clock(c.estLapSeconds)],
    ['Share of the lap climbing (3 % over 300 m)', (c) => pct(c.climbingShare)],
    ['Climbing, real metres', (c) => String(c.climbGainM)],
    ['Longest stretch with no decision, game metres', (c) => String(c.longestGapM)],
    ['Steepest game grade', (c) => pct(c.steepestGameGrade)],
  ];
  const head = baseline
    ? `| Figure | ${title} (draft) | ${baselineName ?? 'Baseline'} |\n|---|---|---|`
    : `| Figure | ${title} (draft) |\n|---|---|`;
  const lines = metrics.map(([name, f]) =>
    baseline ? `| ${name} | ${f(card)} | ${f(baseline)} |` : `| ${name} | ${f(card)} |`,
  );
  const sectorLines = rows.map(
    (r) =>
      `| ${r.label} | ${r.realM} | ${r.gameM} | ${pct(r.realMeanGrade)} | ${pct(r.realMaxGrade)} | ${pct(r.gameMaxGrade)}${r.capped ? ' (capped)' : ''} |`,
  );
  return [
    `# Report card: ${title}`,
    '',
    'This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.',
    '',
    head,
    ...lines,
    `| Longest gap lies between | ${card.longestGapBetween.join(' and ')} |${baseline ? ` ${baseline.longestGapBetween.join(' and ')} |` : ''}`,
    '',
    '## Flags',
    '',
    ...(flags.length ? flags.map((f) => `- ${f}`) : ['- None.']),
    '',
    ...(notes.length ? ['## Notes', '', ...notes.map((n) => `- ${n}`), ''] : []),
    ...(races
      ? [
          '## Race lengths',
          '',
          races.onePass
            ? 'One pass from the start to the far finish.'
            : races.finishGameM === card.lapGameM
              ? `The finish is on the lap line, so each race covers whole laps. Time is distance over a fixed ${REFERENCE_SPEED_MS} m/s, not a ridden time.`
              : `The finish is short of the lap line, so N times up ${races.climbName ?? 'the lap'} is N minus 1 laps plus the distance to the finish (${races.finishGameM} game m). Time is distance over a fixed ${REFERENCE_SPEED_MS} m/s, not a ridden time.`,
          '',
          '| Race | Game metres | Estimated time |',
          '|---|---|---|',
          ...raceLengths(card.lapGameM, races.finishGameM)
            .filter((r) => !races.onePass || r.times === 1)
            .map(
              (r) =>
                `| ${races.onePass ? '1 pass' : `${r.times} ${races.climbName ? (r.times === 1 ? 'time' : 'times') + ' up ' + races.climbName : r.times === 1 ? 'lap' : 'laps'}`} | ${r.gameM} | ${clock(r.seconds)} |`,
            ),
          '',
        ]
      : []),
    ...(lengthRule.length
      ? ['## How sector lengths are set', '', ...lengthRule.map((n) => `- ${n}`), '']
      : []),
    '## Sectors',
    '',
    '| Sector | Real m | Game m | Real mean grade | Real max grade (300 m) | Game max grade |',
    '|---|---|---|---|---|---|',
    ...sectorLines,
    '',
  ].join('\n');
}
