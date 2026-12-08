import type { Analysis } from './analysis';
import type { LabOptions } from './cli';
import type { PersonaSummary, ScenarioSummary } from './metrics';
import { PERSONAS, type PersonaId } from './personas';
import { SCENARIOS } from './scenarios';
import {
  ENFORCED_TARGETS,
  failingEnforced,
  invalidEnforced,
  openPinProblems,
  openPinReport,
  unmeasuredEnforced,
  type TargetResult,
} from './targets';

export type Align = 'l' | 'r';

/** A plain-text table: header, a rule, rows; columns padded to their widest cell. */
export function renderTable(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  align: readonly Align[] = [],
): string {
  const widths = headers.map((h, c) => Math.max(h.length, ...rows.map((r) => (r[c] ?? '').length)));
  const line = (cells: readonly string[]): string =>
    cells
      .map((cell, c) =>
        align[c] === 'r' ? cell.padStart(widths[c] ?? 0) : cell.padEnd(widths[c] ?? 0),
      )
      .join('  ')
      .trimEnd();
  return [line(headers), widths.map((w) => '-'.repeat(w)).join('  '), ...rows.map(line)].join('\n');
}

const num = (x: number | undefined, digits = 1): string =>
  x === undefined || !Number.isFinite(x) ? '–' : x.toFixed(digits);
const pc = (x: number | undefined): string =>
  x === undefined || !Number.isFinite(x) ? '–' : (x * 100).toFixed(1);
/** A change in a rate, in percentage points. */
const points = (x: number): string => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}`;
const signed = (x: number | undefined): string =>
  x === undefined || !Number.isFinite(x) ? '–' : `${x >= 0 ? '+' : ''}${x.toFixed(2)}`;

function section(title: string, body: string): string {
  return `\n== ${title} ==\n${body}\n`;
}

export interface ReportInput {
  readonly options: LabOptions;
  readonly analysis: Analysis;
  readonly targets: readonly TargetResult[];
  /** Printed at the end if given: wall-clock seconds and how it was run. */
  readonly timing?: string;
}

function targetsTable(targets: readonly TargetResult[]): string {
  const rows = targets.map((t) => [t.status, t.id, t.label, t.measured, t.target]);
  const table = renderTable(['result', 'id', 'measure', 'measured', 'target'], rows);
  const count = (s: string) => targets.filter((t) => t.status === s).length;
  const missing = failingEnforced(targets);
  const unmeasured = unmeasuredEnforced(targets);
  const invalid = invalidEnforced(targets);
  const moved = count('PASS*');
  const notes = targets.flatMap((t) => (t.note ? [`${t.id}: ${t.note}`] : []));
  return [
    table,
    ...(notes.length ? ['', ...notes] : []),
    '',
    `${count('PASS')} PASS, ${moved ? `${moved} PASS on a moved target, ` : ''}${count('MISS')} MISS, ${count('SKIP')} not run, ${count('INFO')} info-only.`,
    `--check enforces ${ENFORCED_TARGETS.length} ids (ENFORCED_TARGETS in src/lab/targets.ts); enforced misses now: ${missing.length}${missing.length ? ` (${missing.map((m) => m.id).join(', ')})` : ''}.`,
    ...openPinReport(targets).flatMap((line) => ['', line]),
    ...openPinProblems(targets).flatMap((p) => ['', `PIN FAILS --check: ${p.text}`]),
    ...invalid.flatMap((p) => ['', `--check FAILS: ${p.text}`]),
    ...(unmeasured.length
      ? [
          `--check also fails on enforced targets that were not measured (${unmeasured.length}): ${unmeasured.map((m) => m.id).join(', ')}.`,
        ]
      : []),
  ].join('\n');
}

function personaRows(analysis: Analysis): [PersonaId, PersonaSummary][] {
  return PERSONAS.flatMap((id) => {
    const s = analysis.summaries.personas[id];
    return s ? [[id, s] as [PersonaId, PersonaSummary]] : [];
  });
}

function personaTables(analysis: Analysis): string {
  const rows = personaRows(analysis);
  if (rows.length === 0) return 'no personas run';
  const outcomes = renderTable(
    [
      'persona',
      'n',
      'win %',
      'podium %',
      'last %',
      'finish %',
      'P1 %',
      'P2',
      'P3',
      'P4',
      'P5',
      'P6',
      'gap med s',
      'gap p90 s',
      '≤8 s %',
    ],
    rows.map(([id, s]) => [
      id,
      String(s.n),
      pc(s.winRate),
      pc(s.podiumRate),
      pc(s.lastRate),
      pc(s.finishRate),
      ...s.placeRate.map(pc),
      num(s.gapMedian, 2),
      num(s.gapP90, 2),
      pc(s.within8Rate),
    ]),
    ['l', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
  );
  const shape = renderTable(
    [
      'persona',
      'lead chg med',
      'lead chg mean',
      '1st-3rd med s',
      'bunch s',
      'solo s',
      'off back s',
    ],
    rows.map(([id, s]) => [
      id,
      num(s.leadChangesMedian, 1),
      num(s.leadChangesMean, 2),
      num(s.marginMedian, 2),
      num(s.secBunch),
      num(s.secSolo),
      num(s.secOff),
    ]),
    ['l', 'r', 'r', 'r', 'r', 'r', 'r'],
  );
  const actions = renderTable(
    [
      'persona',
      'boosts',
      'cups',
      'bottles taken %',
      'busts',
      'DQ %',
      'bale hits',
      'shoulder s',
      'draft s',
      'push s',
    ],
    rows.map(([id, s]) => [
      id,
      num(s.boostsPlayer, 2),
      num(s.cupsPlayer, 2),
      pc(s.bottleRate),
      num(s.bustsMean, 2),
      pc(s.dqRate),
      num(s.balesMean, 2),
      num(s.shoulderMean, 1),
      num(s.draftMean, 1),
      num(s.pushMean, 1),
    ]),
    ['l', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
  );
  const diag = renderTable(
    [
      'persona',
      'finish time s',
      'push s',
      'boost s',
      'draft s',
      'held s',
      'Legs summit',
      'Legs line',
      'place summit',
      'place kite',
    ],
    rows.map(([id, s]) => [
      id,
      num(s.timeMean, 2),
      num(s.pushMean, 1),
      num(s.boostSecMean, 1),
      num(s.draftMean, 1),
      num(s.heldMean, 1),
      num(s.legsSummitMean, 2),
      num(s.legsLineMean, 2),
      num(s.placeSummitMean, 2),
      num(s.placeKiteMean, 2),
    ]),
    ['l', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
  );
  const lz = analysis.summaries.personas.competent?.leadZones;
  const leadLine = lz
    ? `Competent lead changes per race by place: feed ${num(lz.feed, 2)}, climb ${num(lz.climb, 2)}, descent ${num(lz.descent, 2)}, last 400 m ${num(lz.last400, 2)}`
    : '';
  const ai = analysis.ids.filter((id) => id !== 'you');
  const aiUse = renderTable(
    ['persona run (boosts / cups per AI rider)', ...ai],
    rows.map(([id, s]) => [
      id,
      ...ai.map((r) => `${num(s.boostsByRider[r], 1)} / ${num(s.cupsByRider[r], 2)}`),
    ]),
    ['l', ...ai.map((): Align => 'r')],
  );
  const pooled = analysis.summaries.pooledField;
  const winners = renderTable(
    ['who wins when the player does not (%)', 'races', ...ai],
    [
      ...rows.map(([id, s]) => [
        id,
        String(s.nonPlayerWinRaces),
        ...ai.map((r) => pc(s.aiWinShare[r])),
      ]),
      ...(pooled
        ? [['pooled: first-timer+casual+competent+expert', '', ...ai.map((r) => pc(pooled[r]))]]
        : []),
    ],
    ['l', 'r', ...ai.map((): Align => 'r')],
  );
  return [
    'Outcomes (place = classification with penalties; a DQ is last)',
    outcomes,
    '',
    'Race shape (lead changes: debounced 0.5 s, counted until the first rider crosses the line)',
    shape,
    '',
    "The player's actions and mishaps (per race, means)",
    actions,
    '',
    'Diagnostics (means; place = rank on the road, 1 = in front)',
    diag,
    leadLine,
    '',
    'AI riders: boosts burnt / cups taken per race, in each persona run',
    aiUse,
    '',
    winners,
  ].join('\n');
}

function scenarioTables(analysis: Analysis): string {
  const get = (id: string): ScenarioSummary | undefined => analysis.summaries.scenarios[id];
  const of = (group: string) =>
    SCENARIOS.filter((s) => s.group === group).flatMap((s) => {
      const sum = get(s.id);
      return sum ? [{ scenario: s, sum }] : [];
    });
  const parts: string[] = [];

  const drops = of('drop');
  if (drops.length) {
    parts.push(
      'Dropped (competent bot; set back X s behind the tail of its group when it first reaches the place; gap = finish behind the MEDIAN of the group it was dropped from, printed as a diagnostic; recovered = finished legally no later than the lower-80th-percentile finish of that group + 1.5 s, fewer than two valid reference finishers counts as not recovered)',
      renderTable(
        [
          'scenario',
          'n',
          'gap set s',
          'bunch size',
          'alone %',
          'gap to bunch med s',
          'p90 s',
          'recovered to the rear of the original group %',
          'thin ref races',
          'old median ≤1.5 s %',
          'podium %',
          'win %',
          'mean place',
          'cost vs undisturbed s',
        ],
        drops.map(({ scenario, sum }) => [
          scenario.label,
          String(sum.n),
          num(sum.drop?.setGapMean, 2),
          num(sum.drop?.groupSizeMean, 1),
          pc(sum.drop?.aloneRate),
          num(sum.drop?.gapMedian, 2),
          num(sum.drop?.gapP90, 2),
          pc(sum.drop?.recoveredRate),
          String(sum.drop?.refThinRaces ?? '-'),
          pc(sum.drop?.backWithinRate),
          pc(sum.podiumRate),
          pc(sum.winRate),
          num(sum.placeMean, 2),
          signed(sum.costMean),
        ]),
        ['l', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
      ),
      '',
    );
  }
  const incidents = of('incident');
  if (incidents.length) {
    parts.push(
      'Incidents (one per race; cost = paired finish-time difference, penalty seconds included)',
      renderTable(
        [
          'scenario',
          'pairs',
          'cost mean s',
          'median',
          'p90',
          'podium %',
          'win %',
          'DQ %',
          'busts',
          'bale hits',
          'by rules / forced / missed',
        ],
        incidents.map(({ scenario, sum }) => [
          scenario.label,
          String(sum.pairs),
          signed(sum.costMean),
          signed(sum.costMedian),
          signed(sum.costP90),
          pc(sum.podiumRate),
          pc(sum.winRate),
          pc(sum.dqRate),
          num(sum.bustsMean, 2),
          num(sum.balesMean, 2),
          `${sum.incidentRef} / ${sum.incidentForced} / ${sum.incidentMissed}`,
        ]),
        ['l', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
      ),
      '',
    );
  }
  const ablations = of('ablation');
  if (ablations.length) {
    const base = analysis.baseline;
    parts.push(
      'Ablations (competent bot without a mechanic; cost = paired finish-time difference vs the undisturbed race)',
      renderTable(
        [
          'scenario',
          'pairs',
          'cost mean s',
          'median',
          'p90',
          'podium %',
          'win %',
          'Δ podium',
          'Δ win',
          'draft s',
          'push s',
          'boosts',
          'cups',
        ],
        [
          ...(base
            ? [
                [
                  '(undisturbed competent)',
                  String(base.n),
                  '',
                  '',
                  '',
                  pc(base.podiumRate),
                  pc(base.winRate),
                  '',
                  '',
                  num(base.draftMean, 1),
                  num(base.pushMean, 1),
                  num(base.boostsPlayer, 2),
                  num(base.cupsPlayer, 2),
                ],
              ]
            : []),
          ...ablations.map(({ scenario, sum }) => [
            scenario.label,
            String(sum.pairs),
            signed(sum.costMean),
            signed(sum.costMedian),
            signed(sum.costP90),
            pc(sum.podiumRate),
            pc(sum.winRate),
            base ? points(sum.podiumRate - base.podiumRate) : '',
            base ? points(sum.winRate - base.winRate) : '',
            num(sum.draftMean, 1),
            num(sum.pushMean, 1),
            num(sum.boostsMean, 2),
            num(sum.cupsMean, 2),
          ]),
        ],
        ['l', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
      ),
    );
  }
  return parts.length ? parts.join('\n') : 'no scenarios run';
}

export function renderReport({ options, analysis, targets, timing }: ReportInput): string {
  const header = [
    'Winters Arcade balance lab',
    `races      ${options.races} per persona and per scenario`,
    `seed       ${options.seed}`,
    `only       ${options.only}${options.personas ? `   personas ${options.personas.join(',')}` : ''}`,
    `overrides  ${options.set.length ? options.set.join('  ') : 'none'}`,
  ].join('\n');
  return [
    `${header}\n`,
    section('TARGETS', targetsTable(targets)),
    section('PERSONAS', personaTables(analysis)),
    section('SCENARIOS', scenarioTables(analysis)),
    timing ? `\n${timing}\n` : '',
  ].join('');
}
