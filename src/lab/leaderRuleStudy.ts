/** Measurement only. No race defaults or tactics are changed by this module. */
import { GAME } from '../game/config';
import { NO_MOVE, stepMove, type MoveState } from '../game/move';
import { readRace } from '../game/raceRead';
import type { Race } from '../game/types';
import { COURSE_IDS, COURSES_WITH_TARGETS } from '../track/courses';
import { summarizePersona } from './metrics';
import { studyWinds } from './moveStudy';
import { applyOverrides, realRoots } from './overrides';
import { PERSONAS } from './personas';
import { playRace, type RaceRecord } from './play';
import { STYLES } from './styles';
import { TARGETS, type Summaries } from './targets';

export const STUDY_PERSONAS = [...PERSONAS, ...STYLES];
export const STUDY_WINDS = studyWinds();
export interface StudyJob {
  course: RaceRecord['course'];
  wind: string;
  mode: 1 | 2 | 'free-chase';
  persona: RaceRecord['persona'];
  seed: number;
}
export type StudyArgs =
  | { kind: 'run'; seeds: number; shard: number; shards: number; out: string; mini?: boolean }
  | { kind: 'merge'; files: string[] }
  | { kind: 'benchmark' };
const positive = (s: string | undefined): number => {
  if (!s || !/^\d+$/.test(s) || !Number.isSafeInteger(+s) || +s < 1)
    throw Error('Expected a positive integer');
  return +s;
};
export function parseStudyArgs(args: string[]): StudyArgs {
  if (args[0] === '--benchmark' && args.length === 1) return { kind: 'benchmark' };
  if (args[0] === '--merge') {
    const files = args.slice(1);
    if (!files.length || files.some((f) => f.startsWith('--')))
      throw Error('--merge needs JSON files only');
    return { kind: 'merge', files };
  }
  let seeds = 200,
    shard = 1,
    shards = 1,
    out = '';
  let mini = false;
  const seen = new Set<string>();
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i]!,
      value = args[i + 1];
    if (seen.has(flag) || !value || value.startsWith('--'))
      throw Error(`Missing or repeated option: ${flag}`);
    seen.add(flag);
    if (flag === '--mini' && value === 'true') mini = true;
    else if (flag === '--out') out = value;
    else if (flag === '--seeds') seeds = positive(value);
    else if (flag === '--shard') {
      const parts = value.split('/');
      if (parts.length !== 2) throw Error('Use --shard i/n (one-based)');
      shard = positive(parts[0]);
      shards = positive(parts[1]);
      if (shard > shards) throw Error('Shard index exceeds count');
    } else throw Error(`Unknown option: ${flag}`);
  }
  if (!out) throw Error('--out is required');
  return { kind: 'run', seeds, shard, shards, out, ...(mini && { mini }) };
}
export function studyJobs(seeds: number, shard: number, shards: number, mini = false): StudyJob[] {
  const jobs: StudyJob[] = [];
  for (let seed = shard; seed <= seeds; seed += shards)
    for (const course of mini ? (['slice', 'winters'] as const) : COURSE_IDS)
      for (const wind of STUDY_WINDS)
        for (const mode of [2, 1, 'free-chase'] as const)
          for (const persona of mini
            ? (['attacker', 'competent', 'first-timer'] as const)
            : STUDY_PERSONAS)
            jobs.push({ seed, course, wind: wind.name, mode, persona });
  return jobs;
}
/** Synchronous per-race scope using the balance lab's existing override plumbing. */
export function withLeaderRule<T>(mode: 1 | 2, run: () => T): T {
  const roots = realRoots(),
    saved = GAME.pickups.leaderTakes;
  applyOverrides([`GAME.pickups.leaderTakes=${mode}`], roots);
  try {
    return run();
  } finally {
    applyOverrides([`GAME.pickups.leaderTakes=${saved}`], roots);
  }
}
export interface StudyMove {
  formedAt: number;
  initialSize: number;
  riders: string[];
  endedAt: number | null;
  end: 'caught' | 'race' | 'finish' | 'censored';
  survived: boolean;
  maxGap: number;
}
/** All gap/time/move observations stop at the first legal physical finish, not player finish.
 * Moves use the existing once-per-second detector even when course tactics are off.
 * Survival means a member of that still-live move was among the first legal crossings.
 * Cup eligibility is measured post-movement, exactly as cupBars; matches count through settlement.
 */
export function createLeaderObserver(initial?: Race) {
  let state: MoveState = initial
    ? stepMove(NO_MOVE, readRace(initial), Math.floor(initial.time))
    : NO_MOVE;
  let open: StudyMove | undefined;
  let stopped = false,
    leaderClearSeconds = 0,
    clearLeaderPickups = 0,
    largestLeaderGap = 0,
    chaseSeconds = 0;
  const moves: StudyMove[] = [];
  // An arranged scenario starts with a known move, before the first observation tick.
  if (initial && state.move) {
    open = {
      formedAt: initial.time,
      initialSize: state.move.riders.length,
      riders: [...state.move.riders],
      endedAt: null,
      end: 'censored',
      survived: false,
      maxGap: state.move.gap,
    };
    moves.push(open);
  }
  const burns: Record<string, number> = {};
  return {
    observe(before: Race, after: Race) {
      for (const e of after.events) {
        if (e.type === 'attack' && before.riders[e.rider]?.finishTime === null) {
          const id = after.riders[e.rider]!.profile.id;
          burns[id] = (burns[id] ?? 0) + 1;
        }
      }
      if (stopped) return;
      const finishers = after.riders.filter(
        (r) => r.finishTime !== null && !r.penalty.disqualified,
      );
      if (finishers.length) {
        stopped = true;
        const crossing = Math.min(...finishers.map((r) => r.finishTime!));
        const dt = Math.max(0, Math.min(after.time, crossing) - before.time);
        // The finish is inside this step. Use its opening state for the fractional interval;
        // post-movement cup events occur after the crossing and are outside this window.
        const line = before.riders.filter((r) => r.finishTime === null).sort((a, b) => b.s - a.s);
        if (line[0] && line[1]) {
          const gap = (line[0].s - line[1].s) / Math.max(line[0].v, GAME.minHoldSpeed);
          largestLeaderGap = Math.max(largestLeaderGap, gap);
          if (gap >= GAME.pickups.leaderClear) leaderClearSeconds += dt;
        }
        if (before.allocation.roles.includes('chase')) chaseSeconds += dt;
        if (open) {
          const first = Math.min(...finishers.map((r) => r.finishTime!));
          open.survived = finishers.some(
            (r) => r.finishTime === first && open!.riders.includes(r.profile.id),
          );
          open.end = 'finish';
          open.endedAt = first;
        }
        return;
      }
      const dt = Math.max(0, after.time - before.time);
      // Match cupBars' roster tie-breaking and unfinished-rider definition.
      const line = after.riders
        .map((r, i) => ({ r, i }))
        .filter((x) => x.r.finishTime === null)
        .sort((a, b) => b.r.s - a.r.s);
      const front = line[0],
        next = line[1];
      if (front && next) {
        const gap = (front.r.s - next.r.s) / Math.max(front.r.v, GAME.minHoldSpeed);
        largestLeaderGap = Math.max(largestLeaderGap, gap);
        if (gap >= GAME.pickups.leaderClear) {
          leaderClearSeconds += dt;
          clearLeaderPickups += after.events.filter(
            (e) => e.type === 'pickup' && e.rider === front.i,
          ).length;
        }
      }
      if (after.allocation.roles.includes('chase')) chaseSeconds += dt;
      const tick = Math.floor(after.time);
      if (tick <= state.tick) return;
      const prior = state.move;
      state = stepMove(state, readRace(after), tick);
      if (!state.move) {
        if (open) {
          open.end = state.ended?.how ?? 'caught';
          open.endedAt = after.time;
          open = undefined;
        }
      } else {
        if (!prior) {
          open = {
            formedAt: after.time,
            initialSize: state.move.riders.length,
            riders: [],
            endedAt: null,
            end: 'censored',
            survived: false,
            maxGap: 0,
          };
          moves.push(open);
        }
        if (open) {
          open.riders = [...state.move.riders];
          open.maxGap = Math.max(open.maxGap, state.move.gap);
        }
      }
    },
    result() {
      return {
        leaderClearSeconds,
        clearLeaderPickups,
        largestLeaderGap,
        chaseSeconds,
        moves,
        burns,
      };
    },
  };
}
export interface StudyRow extends StudyJob {
  winner: { kind: 'player' | 'AI'; id: string; persona?: RaceRecord['persona'] };
  winnerMatchesBurnt: number;
  finishTime: number | null;
  winningMargin: number | null;
  record: RaceRecord;
  observation: ReturnType<ReturnType<typeof createLeaderObserver>['result']>;
}
export function runStudyRace(job: StudyJob): StudyRow {
  const wind = STUDY_WINDS.find((w) => w.name === job.wind);
  if (!wind) throw Error(`Unknown wind ${job.wind}`);
  const observer = createLeaderObserver();
  const record = withLeaderRule(job.mode === 'free-chase' ? 1 : job.mode, () =>
    playRace({
      ...job,
      ...(job.mode === 'free-chase' && { leaderFree: true }),
      wind: wind.wind,
      onStep: observer.observe,
    }),
  );
  const observation = observer.result();
  const first = record.places[0],
    second = record.places[1];
  const player = record.winnerId === record.ids[0];
  const real = (id: string) => !record.projected.includes(id);
  return {
    ...job,
    record,
    observation,
    winner: {
      kind: player ? 'player' : 'AI',
      id: record.winnerId,
      ...(player ? { persona: job.persona } : {}),
    },
    winnerMatchesBurnt: observation.burns[record.winnerId] ?? 0,
    finishTime: first && real(first.id) ? first.totalTime : null,
    winningMargin:
      first?.totalTime != null && second?.totalTime != null && real(first.id) && real(second.id)
        ? second.totalTime - first.totalTime
        : null,
  };
}
export interface StudyFile {
  version: 1;
  mini?: boolean;
  fingerprint: string;
  seeds: number;
  shard: number;
  shards: number;
  rows: StudyRow[];
}
function validateRow(row: StudyRow): void {
  const fail = () => {
    throw Error('Malformed or inconsistent race');
  };
  const number = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const optional = (v: unknown) => v === null || number(v);
  const r = row.record,
    o = row.observation;
  if (
    !r ||
    !o ||
    r.seed !== row.seed ||
    r.course !== row.course ||
    r.persona !== row.persona ||
    !Number.isInteger(r.place) ||
    r.place < 1 ||
    !Array.isArray(r.ids) ||
    !r.ids.includes(r.winnerId) ||
    !Array.isArray(r.places) ||
    r.places[0]?.id !== r.winnerId ||
    !Array.isArray(r.projected) ||
    typeof r.timedOut !== 'boolean' ||
    !optional(row.finishTime) ||
    !optional(row.winningMargin) ||
    !number(row.winnerMatchesBurnt) ||
    !row.winner ||
    row.winner.id !== r.winnerId ||
    row.winner.kind !== (r.winnerId === r.ids[0] ? 'player' : 'AI') ||
    (row.winner.kind === 'player' && row.winner.persona !== row.persona)
  )
    fail();
  const first = r.places[0],
    second = r.places[1];
  const real = (id: string) => !r.projected.includes(id);
  const finish = first && real(first.id) ? first.totalTime : null;
  const margin =
    first?.totalTime != null && second?.totalTime != null && real(first.id) && real(second.id)
      ? second.totalTime - first.totalTime
      : null;
  if (row.finishTime !== finish || row.winningMargin !== margin) fail();
  for (const k of [
    'leaderClearSeconds',
    'clearLeaderPickups',
    'largestLeaderGap',
    'chaseSeconds',
  ] as const)
    if (!number(o[k])) fail();
  if (
    !o.burns ||
    !Object.values(o.burns).every((v) => number(v) && Number.isInteger(v)) ||
    row.winnerMatchesBurnt !== (o.burns[r.winnerId] ?? 0) ||
    !Array.isArray(o.moves)
  )
    fail();
  for (const m of o.moves) {
    if (
      !number(m.formedAt) ||
      !number(m.maxGap) ||
      !optional(m.endedAt) ||
      !Number.isInteger(m.initialSize) ||
      m.initialSize < 1 ||
      m.initialSize >= r.ids.length / 2 ||
      !Array.isArray(m.riders) ||
      !m.riders.length ||
      !m.riders.every((id) => r.ids.includes(id)) ||
      typeof m.survived !== 'boolean' ||
      !['caught', 'race', 'finish', 'censored'].includes(m.end) ||
      (m.survived && m.end !== 'finish') ||
      (m.endedAt === null) !== (m.end === 'censored')
    )
      fail();
  }
  // Reject nonfinite numbers anywhere in the full record before JSON can turn them into null.
  const walk = (v: unknown): void => {
    if (typeof v === 'number' && !Number.isFinite(v)) fail();
    if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(row);
}
const key = (j: StudyJob) => `${j.seed}/${j.course}/${j.wind}/${j.mode}/${j.persona}`;
/** Require complete, disjoint shards and identical source fingerprints. Never silently pool duplicates. */
export function mergeStudy(files: StudyFile[]): StudyRow[] {
  const first = files[0];
  if (!first) throw Error('No study files');
  const seen = new Set<number>();
  const rows: StudyRow[] = [];
  for (const f of files) {
    if (
      f.version !== 1 ||
      f.fingerprint !== first.fingerprint ||
      f.seeds !== first.seeds ||
      !!f.mini !== !!first.mini ||
      f.shards !== first.shards
    )
      throw Error('Incompatible study metadata');
    for (const n of [f.seeds, f.shard, f.shards]) positive(String(n));
    if (f.shard > f.shards || seen.has(f.shard)) throw Error('Invalid or duplicate shard');
    seen.add(f.shard);
    const expected = new Set(studyJobs(f.seeds, f.shard, f.shards, f.mini).map(key));
    for (const row of f.rows) {
      if (!expected.delete(key(row))) throw Error('Unexpected or duplicate race');
      validateRow(row);
    }
    if (expected.size) throw Error('Incomplete shard');
    rows.push(...f.rows);
  }
  if (seen.size !== first.shards) throw Error('Missing shards');
  return rows.sort((a, b) => key(a).localeCompare(key(b)));
}
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const percent = (xs: StudyRow[], test: (r: StudyRow) => boolean) =>
  xs.length
    ? `${((100 * xs.filter(test).length) / xs.length).toFixed(1)}% (n=${xs.length})`
    : 'not run';
export function renderStudy(rows: StudyRow[]): string {
  return COURSE_IDS.map((course) => {
    const arms = [2, 1, 'free-chase'].map((mode) =>
      rows.filter((r) => r.course === course && r.mode === mode),
    );
    const text = [
      `\n${course}${COURSES_WITH_TARGETS.includes(course) ? '' : ' — targets not calibrated for this course; reference comparisons only'}`,
      '| Metric | Mode 2 shipped | Mode 1 off | Free + chase | Target / status |',
      '| --- | --- | --- | --- | --- |',
    ];
    const add = (name: string, values: string[], target = 'No matching target — INFO') =>
      text.push(`| ${name} | ${values.join(' | ')} | ${target} |`);
    for (const [name, persona, place] of [
      ['Attacker win rate', 'attacker', 1],
      ['Competent podium rate', 'competent', 3],
      ['Novice podium rate', 'first-timer', 3],
    ] as const)
      add(
        name,
        arms.map((rs) =>
          percent(
            rs.filter((r) => r.persona === persona),
            (r) =>
              r.record.status === 'finished' &&
              !r.record.projected.includes(r.record.ids[0]!) &&
              r.record.place <= place,
          ),
        ),
      );
    add(
      'Break survival (surviving / resolved moves)',
      arms.map((rs) => {
        const all = rs.flatMap((r) => r.observation.moves);
        const moves = all.filter((m) => m.end !== 'censored');
        const censored = all.length - moves.length;
        return moves.length
          ? `${((100 * moves.filter((m) => m.survived).length) / moves.length).toFixed(1)}% (${moves.filter((m) => m.survived).length}/${moves.length}); ${censored} censored`
          : `not observed; ${censored} censored`;
      }),
    );
    add(
      'Mean winning margin, 1st–2nd (s)',
      arms.map((rs) => {
        const xs = rs.flatMap((r) => (r.winningMargin === null ? [] : [r.winningMargin]));
        return `${mean(xs)?.toFixed(3) ?? 'not measured'} (n=${xs.length})`;
      }),
    );
    add(
      'Timed out / projected races',
      arms.map(
        (rs) =>
          `${rs.filter((r) => r.record.timedOut || r.record.projected.length > 0).length}/${rs.length}`,
      ),
    );
    for (const [label, pick] of [
      ['Clear leader seconds', (r: StudyRow) => r.observation.leaderClearSeconds],
      ['Clear leader cups', (r: StudyRow) => r.observation.clearLeaderPickups],
      ['Largest leader gap (s)', (r: StudyRow) => r.observation.largestLeaderGap],
      ['Winner matches burnt', (r: StudyRow) => r.winnerMatchesBurnt],
      ['Seconds with at least one chaser assigned', (r: StudyRow) => r.observation.chaseSeconds],
      ['Winner finish time (s)', (r: StudyRow) => r.finishTime],
    ] as const)
      add(
        `${label}, mean`,
        arms.map((rs) => {
          const values = rs.flatMap((r) => {
            const v = pick(r);
            return v === null ? [] : [v];
          });
          return `${mean(values)?.toFixed(3) ?? 'not measured'} (n=${values.length})`;
        }),
      );
    for (const size of ['solo', 'small'] as const)
      add(
        `${size} move counts: formed / survived / censored`,
        arms.map((rs) => {
          const moves = rs
            .flatMap((r) => r.observation.moves)
            .filter((m) => (size === 'solo' ? m.initialSize === 1 : m.initialSize > 1));
          return `${moves.length} / ${moves.filter((m) => m.survived).length} / ${moves.filter((m) => m.end === 'censored').length}`;
        }),
      );
    for (const persona of STUDY_PERSONAS)
      add(
        `${persona}: win / podium / mean place`,
        arms.map((rs) => {
          const group = rs.filter((r) => r.persona === persona);
          const placed = (r: StudyRow, n: number) =>
            r.record.status === 'finished' &&
            !r.record.projected.includes(r.record.ids[0]!) &&
            r.record.place <= n;
          return `${percent(group, (r) => placed(r, 1))} / ${percent(group, (r) => placed(r, 3))} / ${mean(group.map((r) => r.record.place))?.toFixed(2) ?? 'not run'}`;
        }),
      );
    const summaries: Summaries[] = arms.map((rs) => ({
      personas: Object.fromEntries(
        PERSONAS.flatMap((p) => {
          const records = rs.filter((r) => r.persona === p).map((r) => r.record);
          return records.length ? [[p, summarizePersona(records)]] : [];
        }),
      ),
      scenarios: {},
      pooledField: null,
    }));
    for (const id of [
      'skill.competentWins',
      'degen.cuphunter',
      'close.margin',
      'first.finish',
      'first.within8',
      'first.notLast',
    ]) {
      const target = TARGETS.find((t) => t.id === id)!;
      const measured = summaries.map((s, i) =>
        arms[i]!.some((r) => r.record.timedOut || r.record.projected.length)
          ? null
          : target.measure(s),
      );
      add(
        target.label,
        measured.map((m) => m?.measured ?? 'not run'),
        `${target.target}; ${measured.map((m) => (!m ? 'SKIP (incomplete races or no data)' : `${m.pass ? 'PASS' : 'MISS'}${target.info || !COURSES_WITH_TARGETS.includes(course) ? ' (INFO reference only)' : ''}`)).join(' / ')}`,
      );
    }
    text.push(
      'Winds and personas pooled equally. Survival uses the existing move detector (solo or fewer than half the field), independent of whether tactics are enabled. Thresholds are descriptive point estimates, not significance tests.',
    );
    return text.join('\n');
  }).join('\n');
}
