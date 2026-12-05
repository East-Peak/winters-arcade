import type { CourseId } from '../../track/course';
import { quantile } from '../metrics';
import type { RaceRecord } from '../play';
import type { RaceTrace } from './trace';

/** A rider this close to the leader (seconds) at the last-kilometre check is still in the race. */
export const CONTENDER_SECONDS = 2;
/** A race is "open" when at least this many riders are. */
export const OPEN_CONTENDERS = 3;

/**
 * One finished race scored for quality: ten numbers and who rode it. Each is defined on its
 * field; `raceQuality` is the only place they are worked out.
 */
export interface RaceQuality {
  readonly course: CourseId;
  /** The riding style (or persona) in the player's seat. */
  readonly style: string;
  readonly seed: number;
  /** Riders in the race, the player included. */
  readonly field: number;
  /** 1. The rider's classified place (penalties counted; a disqualification is last). */
  readonly place: number;
  readonly dq: boolean;
  /** 2. Times the ref busted the rider. */
  readonly busts: number;
  /**
   * 3. Lead changes: times a different rider took the front and held it for half a second, from
   * the start until the first rider is over the line.
   */
  readonly leadChanges: number;
  /**
   * 4. Contenders: riders within `CONTENDER_SECONDS` of the leader (the leader included) as the
   * leader reaches 1,000 m to go (half distance on a race under 2,000 m). 0 if nobody got there.
   */
  readonly contenders: number;
  /**
   * 5. Decided at: metres from the line where the first rider across took the lead for good (the
   * whole distance if they led from the start, 0 if they came past inside the last half second).
   * Null if nobody finished.
   */
  readonly decidedAt: number | null;
  /** 6. Win margin: second place's classified time minus the winner's, s. Null without two finishers. */
  readonly winMargin: number | null;
  /** 7. Podium gap: third place's classified time minus the winner's, s. Null without three. */
  readonly podiumGap: number | null;
  /**
   * 8–10. The rider's race in three states, as shares of the time measured (they sum to 1): in a
   * group of two or more, alone, and off the back (1.5 s or more behind the group ahead).
   */
  readonly bunch: number;
  readonly solo: number;
  readonly off: number;
}

export function raceQuality(record: RaceRecord, trace: RaceTrace): RaceQuality {
  const times = record.places
    .filter((p) => p.status === 'finished' && p.totalTime !== null)
    .map((p) => p.totalTime as number)
    .sort((a, b) => a - b);
  const gapTo = (k: number): number | null =>
    times.length > k ? (times[k] as number) - (times[0] as number) : null;
  const measured = record.secBunch + record.secSolo + record.secOff || 1;
  const last = trace.takes[trace.takes.length - 1];
  const leaderAtLine = last ? last.rider : trace.opening;
  const decidedAt =
    trace.firstAcross === null
      ? null
      : trace.firstAcross !== leaderAtLine
        ? 0
        : last
          ? trace.line - last.s
          : trace.line;
  return {
    course: record.course,
    style: record.persona,
    seed: record.seed,
    field: record.ids.length,
    place: record.place,
    dq: record.status === 'dq',
    busts: record.busts,
    leadChanges: trace.takes.length,
    contenders: trace.km ? trace.km.behind.filter((b) => b <= CONTENDER_SECONDS).length : 0,
    decidedAt,
    winMargin: gapTo(1),
    podiumGap: gapTo(2),
    bunch: record.secBunch / measured,
    solo: record.secSolo / measured,
    off: record.secOff / measured,
  };
}

/** Many races of one style on one course, as one line of the league table. */
export interface LeagueRow {
  readonly course: CourseId;
  readonly style: string;
  readonly races: number;
  readonly field: number;
  readonly winRate: number;
  /** Win rate in fair shares: `winRate × field`, so 1 is what one rider of the field is owed. */
  readonly share: number;
  readonly podiumRate: number;
  readonly meanPlace: number;
  /** Busts per race, and the share of races ending in disqualification. */
  readonly busts: number;
  readonly dqRate: number;
  /** Mean lead changes and mean contenders per race. */
  readonly leadChanges: number;
  readonly contenders: number;
  /** Share of races with at least `OPEN_CONTENDERS` contenders at the last-kilometre check. */
  readonly openRate: number;
  /** Medians over the races that have one. */
  readonly decidedAt: number;
  readonly winMargin: number;
  readonly podiumGap: number;
  /** Mean share of the rider's race in each state. */
  readonly bunch: number;
  readonly solo: number;
  readonly off: number;
}

const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? NaN : xs.reduce((s, x) => s + x, 0) / xs.length;
const median = (xs: readonly (number | null)[]): number =>
  quantile(
    xs.filter((x): x is number => x !== null),
    0.5,
  );

/** One row per (course, style), in the order each first appears. */
export function leagueTable(races: readonly RaceQuality[]): LeagueRow[] {
  const cells = new Map<string, RaceQuality[]>();
  for (const q of races) {
    const key = `${q.course}\u001f${q.style}`;
    const cell = cells.get(key);
    if (cell) cell.push(q);
    else cells.set(key, [q]);
  }
  return [...cells.values()].map((qs) => {
    const first = qs[0] as RaceQuality;
    const winRate = mean(qs.map((q) => (q.place === 1 ? 1 : 0)));
    const field = mean(qs.map((q) => q.field));
    return {
      course: first.course,
      style: first.style,
      races: qs.length,
      field,
      winRate,
      share: winRate * field,
      podiumRate: mean(qs.map((q) => (q.place <= 3 ? 1 : 0))),
      meanPlace: mean(qs.map((q) => q.place)),
      busts: mean(qs.map((q) => q.busts)),
      dqRate: mean(qs.map((q) => (q.dq ? 1 : 0))),
      leadChanges: mean(qs.map((q) => q.leadChanges)),
      contenders: mean(qs.map((q) => q.contenders)),
      openRate: mean(qs.map((q) => (q.contenders >= OPEN_CONTENDERS ? 1 : 0))),
      decidedAt: median(qs.map((q) => q.decidedAt)),
      winMargin: median(qs.map((q) => q.winMargin)),
      podiumGap: median(qs.map((q) => q.podiumGap)),
      bunch: mean(qs.map((q) => q.bunch)),
      solo: mean(qs.map((q) => q.solo)),
      off: mean(qs.map((q) => q.off)),
    };
  });
}

/** The row for a course and style, or undefined when the table has none. */
export function rowOf(
  table: readonly LeagueRow[],
  course: CourseId,
  style: string,
): LeagueRow | undefined {
  return table.find((r) => r.course === course && r.style === style);
}

const pct = (x: number): string => (Number.isNaN(x) ? '-' : (x * 100).toFixed(0));
const num = (x: number, digits: number): string => (Number.isNaN(x) ? '-' : x.toFixed(digits));

const COLUMNS: readonly (readonly [string, (r: LeagueRow) => string])[] = [
  ['course', (r) => r.course],
  ['style', (r) => r.style],
  ['races', (r) => String(r.races)],
  ['win %', (r) => pct(r.winRate)],
  ['share', (r) => num(r.share, 2)],
  ['podium %', (r) => pct(r.podiumRate)],
  ['place', (r) => num(r.meanPlace, 2)],
  ['leads', (r) => num(r.leadChanges, 1)],
  ['open %', (r) => pct(r.openRate)],
  ['decided m', (r) => num(r.decidedAt, 0)],
  ['win by s', (r) => num(r.winMargin, 2)],
  ['1st-3rd s', (r) => num(r.podiumGap, 2)],
  ['bunch %', (r) => pct(r.bunch)],
  ['solo %', (r) => pct(r.solo)],
  ['off %', (r) => pct(r.off)],
  ['busts', (r) => num(r.busts, 2)],
  ['DQ %', (r) => pct(r.dqRate)],
];

/** The table as text: one line per row, columns as in the README's key. */
export function renderLeagueTable(rows: readonly LeagueRow[]): string {
  const body = rows.map((r) => COLUMNS.map(([, cell]) => cell(r)));
  const head = COLUMNS.map(([name]) => name);
  const widths = head.map((h, i) =>
    Math.max(h.length, ...body.map((b) => (b[i] as string).length)),
  );
  const line = (cells: readonly string[]): string =>
    cells
      .map((c, i) => (i < 2 ? c.padEnd(widths[i] as number) : c.padStart(widths[i] as number)))
      .join('  ');
  return [line(head), line(widths.map((w) => '-'.repeat(w))), ...body.map(line)].join('\n');
}
