import type { SetPiece } from '../track/course';
import type { SectorConfig } from '../track/types';
import { MIN_SECTOR_GAME_M } from './mapping';
import type { RoadFile } from './types';

/**
 * Game metres a second, for the lap-time estimate: Winters ships "about 4 minutes" for 6,000 m.
 * A placeholder until a reference rider rides the course; it is the same for every course.
 */
export const REFERENCE_SPEED_MS = 25;
/** A road reads as climbing where it gains this much over 300 m. */
const CLIMB_GRADE = 0.03;
const WINDOW_STEPS = 3;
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

export interface SectorRow {
  readonly name: string;
  readonly realM: number;
  readonly gameM: number;
  readonly realMeanGrade: number;
  readonly realMaxGrade: number;
  readonly gameMaxGrade: number;
  /** The grade cap flattened this sector: the scaled grade went over `maxGrade`. */
  readonly capped: boolean;
}

/** Uphill grade (rise over run) over each 300 m window that starts at a road point, with where it starts. */
function windows(road: RoadFile): { m: number; grade: number }[] {
  const p = road.points;
  return p.slice(0, Math.max(0, p.length - WINDOW_STEPS)).map((a, i) => {
    const b = p[i + WINDOW_STEPS] as (typeof p)[number];
    return { m: a.m, grade: (b.ele - a.ele) / (b.m - a.m) };
  });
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

export function sectorRows(road: RoadFile, sectors: readonly SectorConfig[]): SectorRow[] {
  const all = windows(road);
  return sectors.map((s) => {
    const inside = all.filter(
      (w) => w.m >= s.realStartM && w.m + WINDOW_STEPS * road.step_m <= s.realEndM,
    );
    const realMax = Math.max(0, ...inside.map((w) => w.grade));
    const gameMax = Math.min(s.maxGrade, s.gradeScale * realMax);
    return {
      name: s.name,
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
    { at: 0, name: 'lap start' },
    ...pieces
      .filter((p) => p.kind !== 'bales')
      .map((p) => ({ at: marks(p), name: `${p.kind} ${p.id}` })),
    { at: lapGameM, name: 'lap end' },
  ].sort((a, b) => a.at - b.at);
  let gap = { size: 0, between: ['lap start', 'lap end'] as [string, string] };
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
        `Sector ${r.name}: the grade cap flattens it (real max ${pct(r.realMaxGrade)} scaled past the cap, shown as ${pct(r.gameMaxGrade)}).`,
      );
    }
  }
  const atMinimum = rows.filter((r) => r.gameM === MIN_SECTOR_GAME_M);
  for (const r of atMinimum) {
    flags.push(
      `Sector ${r.name} sits at the minimum (${MIN_SECTOR_GAME_M} m) for ${metres(r.realM)} real m of road.`,
    );
  }
  if (new Set(atMinimum.map((r) => r.realM)).size > 1) {
    const list = atMinimum.map((r) => `${r.name} (${metres(r.realM)} real m)`);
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
      `| ${r.name} | ${r.realM} | ${r.gameM} | ${pct(r.realMeanGrade)} | ${pct(r.realMaxGrade)} | ${pct(r.gameMaxGrade)}${r.capped ? ' (capped)' : ''} |`,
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
