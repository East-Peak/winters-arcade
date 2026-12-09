import { occurrences } from '../track/course';
import { courseDefinition, DEFAULT_COURSE_ID } from '../track/courses';
import type { RaceRecord } from './play';

/** Linear-interpolated quantile of an unsorted list; NaN for an empty one. */
export function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  const a = sorted[lo] as number;
  const b = sorted[hi] as number;
  return a + (b - a) * (at - lo);
}

const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? NaN : xs.reduce((s, x) => s + x, 0) / xs.length;
const rate = (n: number, of: number): number => (of === 0 ? NaN : n / of);

/** "Within 8 s of the winner" — the first-timer's measure of feeling in it. */
export const IN_IT_SECONDS = 8;

export interface PersonaSummary {
  readonly n: number;
  /** Share of races finishing 1st…6th (a DQ takes the last place). */
  readonly placeRate: readonly number[];
  readonly winRate: number;
  readonly podiumRate: number;
  readonly lastRate: number;
  /** Reached the line without being disqualified. */
  readonly finishRate: number;
  readonly dqRate: number;
  /** Seconds behind the winner (finishers only): median and 90th percentile. */
  readonly gapMedian: number;
  readonly gapP90: number;
  /** Share of ALL races (a DQ counts as outside) finishing within 8 s of the winner. */
  readonly within8Rate: number;
  readonly leadChangesMedian: number;
  readonly leadChangesMean: number;
  /** Median seconds from first to third place. */
  readonly marginMedian: number;
  readonly secBunch: number;
  readonly secSolo: number;
  readonly secOff: number;
  readonly boostsPlayer: number;
  readonly cupsPlayer: number;
  readonly bottleRate: number;
  readonly bustsMean: number;
  readonly balesMean: number;
  readonly baleRate: number;
  readonly shoulderMean: number;
  readonly draftMean: number;
  readonly pushMean: number;
  /** Seconds per race held up behind a rider (within 2.3 m ahead, 0.5 m across). */
  readonly heldMean: number;
  /** Mean finish time (finishers), seconds with a boost alight, Legs at the summit and the line. */
  readonly timeMean: number;
  readonly boostSecMean: number;
  readonly legsSummitMean: number;
  readonly legsLineMean: number;
  /** Mean place on the road at the summit and at the red kite. */
  readonly placeSummitMean: number;
  readonly placeKiteMean: number;
  /** Lead changes per race, by where they happen. */
  readonly leadZones: LeadZones;
  /** Mean boosts burnt and cups taken per rider, keyed by rider id (player included). */
  readonly boostsByRider: Readonly<Record<string, number>>;
  readonly cupsByRider: Readonly<Record<string, number>>;
  /** Of the races the player did not win, the share each AI rider won. */
  readonly aiWinShare: Readonly<Record<string, number>>;
  /** Races the player did not win, and wins per AI rider among them. */
  readonly aiWins: Readonly<Record<string, number>>;
  readonly nonPlayerWinRaces: number;
}

export interface LeadZones {
  readonly feed: number;
  readonly climb: number;
  readonly descent: number;
  readonly last400: number;
}

/** Lead changes per race in landmark-defined zones; absent zones are not counted. */
function leadZones(records: readonly RaceRecord[]): LeadZones {
  const course = courseDefinition(records[0]?.course ?? DEFAULT_COURSE_ID);
  const feedEnd = occurrences(course, 'feed')[0]?.end;
  const summit = occurrences(course, 'kom')[0]?.at;
  const kite = occurrences(course, 'kite')[0]?.at;
  const zones = { feed: 0, climb: 0, descent: 0, last400: 0 };
  for (const at of records.flatMap((r) => r.leadChangeS)) {
    if (feedEnd !== undefined && at < feedEnd) zones.feed++;
    else if (summit !== undefined && at < summit) zones.climb++;
    else if (summit !== undefined && kite !== undefined && at < kite) zones.descent++;
    else if (kite !== undefined && at >= kite) zones.last400++;
  }
  const n = Math.max(1, records.length);
  return {
    feed: zones.feed / n,
    climb: zones.climb / n,
    descent: zones.descent / n,
    last400: zones.last400 / n,
  };
}

function perRider(records: readonly RaceRecord[], pick: (r: RaceRecord) => readonly number[]) {
  const out: Record<string, number> = {};
  const ids = records[0]?.ids ?? [];
  ids.forEach((id, i) => {
    out[id] = mean(records.map((r) => pick(r)[i] ?? 0));
  });
  return out;
}

/** Wins by each AI rider over the races the player did not win, pooled over `groups`. */
function aiWinCounts(groups: readonly (readonly RaceRecord[])[]): {
  wins: Record<string, number>;
  races: number;
} {
  const wins: Record<string, number> = {};
  let races = 0;
  const ids = groups.flat()[0]?.ids ?? [];
  for (const id of ids) if (id !== 'you') wins[id] = 0;
  for (const r of groups.flat()) {
    if (r.winnerId === 'you') continue;
    races++;
    wins[r.winnerId] = (wins[r.winnerId] ?? 0) + 1;
  }
  return { wins, races };
}

function shares(wins: Record<string, number>, races: number): Record<string, number> {
  return Object.fromEntries(Object.entries(wins).map(([id, w]) => [id, rate(w, races)]));
}

/** Of the races the player did not win, what share each AI rider won, over several persona runs together. */
export function pooledFieldShares(
  groups: readonly (readonly RaceRecord[])[],
): Record<string, number> {
  const { wins, races } = aiWinCounts(groups);
  return shares(wins, races);
}

export function summarizePersona(records: readonly RaceRecord[]): PersonaSummary {
  const n = records.length;
  const count = (f: (r: RaceRecord) => boolean) => records.filter(f).length;
  const placeRate = [1, 2, 3, 4, 5, 6].map((p) =>
    rate(
      count((r) => r.place === p),
      n,
    ),
  );
  const gaps = records.flatMap((r) => (r.gapToWinner === null ? [] : [r.gapToWinner]));
  const { wins, races } = aiWinCounts([records]);
  return {
    n,
    placeRate,
    winRate: rate(
      count((r) => r.place === 1),
      n,
    ),
    podiumRate: rate(
      count((r) => r.place <= 3),
      n,
    ),
    lastRate: rate(
      count((r) => r.place === 6),
      n,
    ),
    finishRate: rate(
      count((r) => r.status === 'finished'),
      n,
    ),
    dqRate: rate(
      count((r) => r.status === 'dq'),
      n,
    ),
    gapMedian: quantile(gaps, 0.5),
    gapP90: quantile(gaps, 0.9),
    within8Rate: rate(
      count((r) => r.gapToWinner !== null && r.gapToWinner <= IN_IT_SECONDS),
      n,
    ),
    leadChangesMedian: quantile(
      records.map((r) => r.leadChanges),
      0.5,
    ),
    leadChangesMean: mean(records.map((r) => r.leadChanges)),
    marginMedian: quantile(
      records.flatMap((r) => (r.margin13 === null ? [] : [r.margin13])),
      0.5,
    ),
    secBunch: mean(records.map((r) => r.secBunch)),
    secSolo: mean(records.map((r) => r.secSolo)),
    secOff: mean(records.map((r) => r.secOff)),
    boostsPlayer: mean(records.map((r) => r.boosts[0] ?? 0)),
    cupsPlayer: mean(records.map((r) => r.cups[0] ?? 0)),
    bottleRate: rate(
      count((r) => r.bottle),
      n,
    ),
    bustsMean: mean(records.map((r) => r.busts)),
    balesMean: mean(records.map((r) => r.bales)),
    baleRate: rate(
      count((r) => r.bales > 0),
      n,
    ),
    shoulderMean: mean(records.map((r) => r.shoulderSec)),
    draftMean: mean(records.map((r) => r.draftSec)),
    pushMean: mean(records.map((r) => r.pushSec)),
    heldMean: mean(records.map((r) => r.heldSec)),
    timeMean: mean(records.flatMap((r) => (r.totalTime === null ? [] : [r.totalTime]))),
    boostSecMean: mean(records.map((r) => r.boostSec)),
    legsSummitMean: mean(records.map((r) => r.legsSummit)),
    legsLineMean: mean(records.map((r) => r.legsLine)),
    placeSummitMean: mean(records.filter((r) => r.placeSummit > 0).map((r) => r.placeSummit)),
    placeKiteMean: mean(records.filter((r) => r.placeKite > 0).map((r) => r.placeKite)),
    leadZones: leadZones(records),
    boostsByRider: perRider(records, (r) => r.boosts),
    cupsByRider: perRider(records, (r) => r.cups),
    aiWinShare: shares(wins, races),
    aiWins: wins,
    nonPlayerWinRaces: races,
  };
}

export interface DropSummary {
  /** Median seconds behind the median of the group it was dropped from, at the line (races where it was measured). */
  readonly gapMedian: number;
  readonly gapP90: number;
  /** Share finishing within 1.5 s of that group's median: the OLD reading, printed as a diagnostic, not enforced. */
  readonly backWithinRate: number;
  /**
   * Share that recovered to the rear of the original group: finished legally no later than the
   * reference group's lower-80th-percentile finish plus 1.5 s. This is what `back.*` enforces.
   */
  readonly recoveredRate: number;
  /** Drops whose reference had fewer than two valid finishers (counted as not recovered). */
  readonly refThinRaces: number;
  /** Riders in the group the player was dropped from (player included), and in the reference group. */
  readonly groupSizeMean: number;
  readonly refSizeMean: number;
  /** Share of drops where the player was already alone, so the nearest other group was the reference. */
  readonly aloneRate: number;
  /** The gap actually set at the drop, mean seconds (a check on the placement). */
  readonly setGapMean: number;
}

export interface ScenarioSummary {
  readonly n: number;
  /** Races where both this and the undisturbed race finished: the pairs the cost is over. */
  readonly pairs: number;
  /** Paired finish-time difference (scenario minus undisturbed, penalties included), s. */
  readonly costMean: number;
  readonly costMedian: number;
  readonly costP90: number;
  readonly winRate: number;
  readonly podiumRate: number;
  readonly placeMean: number;
  readonly dqRate: number;
  readonly bustsMean: number;
  readonly balesMean: number;
  /** Mean use of each mechanic by the player in this scenario, to show an ablation held. */
  readonly draftMean: number;
  readonly pushMean: number;
  readonly boostsMean: number;
  readonly cupsMean: number;
  /** Incidents: how many were caused through the rules, and how many had to be forced. */
  readonly incidentRef: number;
  readonly incidentForced: number;
  readonly incidentMissed: number;
  readonly drop?: DropSummary;
}

/** `base` and `scenario` are the same seeds in the same order: pairing is by index. */
export function summarizeScenario(
  base: readonly RaceRecord[],
  scenario: readonly RaceRecord[],
): ScenarioSummary {
  const n = scenario.length;
  const costs: number[] = [];
  scenario.forEach((r, i) => {
    const b = base[i];
    if (b && r.totalTime !== null && b.totalTime !== null) costs.push(r.totalTime - b.totalTime);
  });
  const count = (f: (r: RaceRecord) => boolean) => scenario.filter(f).length;
  const drops = scenario.flatMap((r) => (r.drop ? [r.drop] : []));
  const measured = drops.filter((d) => d.bunchGap !== null);
  const summary: ScenarioSummary = {
    n,
    pairs: costs.length,
    costMean: mean(costs),
    costMedian: quantile(costs, 0.5),
    costP90: quantile(costs, 0.9),
    winRate: rate(
      count((r) => r.place === 1),
      n,
    ),
    podiumRate: rate(
      count((r) => r.place <= 3),
      n,
    ),
    placeMean: mean(scenario.map((r) => r.place)),
    dqRate: rate(
      count((r) => r.status === 'dq'),
      n,
    ),
    bustsMean: mean(scenario.map((r) => r.busts)),
    balesMean: mean(scenario.map((r) => r.bales)),
    draftMean: mean(scenario.map((r) => r.draftSec)),
    pushMean: mean(scenario.map((r) => r.pushSec)),
    boostsMean: mean(scenario.map((r) => r.boosts[0] ?? 0)),
    cupsMean: mean(scenario.map((r) => r.cups[0] ?? 0)),
    incidentRef: count((r) => r.incident?.how === 'ref'),
    incidentForced: count((r) => r.incident?.how === 'forced'),
    incidentMissed: count((r) => r.incident !== undefined && r.incident.how === 'none'),
  };
  if (drops.length === 0) return summary;
  return {
    ...summary,
    drop: {
      gapMedian: quantile(
        measured.map((d) => d.bunchGap as number),
        0.5,
      ),
      gapP90: quantile(
        measured.map((d) => d.bunchGap as number),
        0.9,
      ),
      // A race where the bunch could not be measured (a DQ) did not get back.
      backWithinRate: rate(drops.filter((d) => d.backWithin).length, drops.length),
      recoveredRate: rate(drops.filter((d) => d.recovered).length, drops.length),
      refThinRaces: drops.filter((d) => d.refThin).length,
      groupSizeMean: mean(drops.map((d) => d.groupSize)),
      refSizeMean: mean(drops.map((d) => d.refSize)),
      aloneRate: rate(drops.filter((d) => d.refKind !== 'own').length, drops.length),
      setGapMean: mean(drops.map((d) => d.gapSeconds)),
    },
  };
}
