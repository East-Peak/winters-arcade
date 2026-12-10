import { drawAt } from './chance';
import { clamp } from './dynamics';
import { cluster, paceOf } from './raceRead';
import type { Rider } from './types';

export const parseCooperation = (params: URLSearchParams): boolean =>
  params.get('cooperation') === '1';
export interface WorkIncentives {
  gap: number;
  trend: number;
  workers: number;
  size: number;
  legs: number;
  matches: number;
  allyAhead: boolean;
  remaining: number;
  reciprocity: number;
  ahead: boolean;
  /** Shared uncertainty, alongside each rider’s own work/sit die. */
  confidence?: number;
}
/** Shared incentives, not rider personalities. No strength or power changes. */
export function workProbability(x: WorkIncentives): number {
  const urgency = x.ahead ? 0.18 - x.gap * 0.025 - x.trend * 0.18 : x.gap * 0.045 + x.trend * 0.18;
  const company = x.workers === 0 ? -0.15 : 0.16 - (0.12 * x.workers) / x.size;
  return (
    (x.confidence ?? 1) *
    clamp(
      0.6 +
        urgency +
        company +
        0.45 * (x.reciprocity - 0.5) +
        0.3 * (x.legs - 0.5) +
        Math.min(x.matches, 2) * 0.025 -
        (x.allyAhead ? 0.65 : 0) -
        (x.remaining < 350 ? 0.25 : 0),
      0.02,
      0.95,
    )
  );
}
export interface PullGroup {
  readonly riders: readonly number[];
  readonly queue: readonly number[];
  readonly puller: number;
  readonly since: number;
  readonly pulled: number;
  readonly stalled: number;
  readonly gap: number;
  readonly trend: number;
}
export interface Cooperation {
  readonly key: number;
  readonly tick: number;
  readonly time: number;
  readonly decided: number;
  readonly work: readonly boolean[];
  readonly groups: readonly PullGroup[];
  /** Lifetime and decaying actual exposed pulling seconds, in roster order. */
  readonly pulls: readonly number[];
  readonly recent: readonly number[];
  readonly lastPull: readonly number[];
  readonly opportunities: readonly number[];
  readonly defect: readonly boolean[];
}
export function newCooperation(seed: number, count: number): Cooperation {
  return {
    key: (seed ^ 0x636f6f70) >>> 0,
    tick: -1,
    time: 0,
    decided: -3,
    work: Array(count).fill(false),
    groups: [],
    lastPull: Array(count).fill(-Infinity),
    pulls: Array(count).fill(0),
    recent: Array(count).fill(0),
    opportunities: Array(count).fill(0),
    defect: Array(count).fill(false),
  };
}

/** Per-step exposure; work/sit is committed for at least three seconds, pulls for eight.
 * Groups inherit the queue with greatest overlap so merging/splitting cannot create duplicate pullers.
 * `probability` is the physical lab's intervention; the game always uses the shared incentives.
 */
export function stepCooperation(
  prev: Cooperation,
  riders: readonly Rider[],
  time: number,
  finish: number,
  probability: (x: WorkIncentives) => number = workProbability,
): Cooperation {
  const tick = Math.floor(time + 1e-6);
  if (time === prev.time && prev.tick >= 0) return prev;
  const dt = prev.tick < 0 ? 0 : Math.min(1, time - prev.time);
  const live = riders
    .map((r, i) => ({ ...r, index: i }))
    .filter((r) => r.finishTime === null && !r.penalty.disqualified)
    .sort((a, b) => b.s - a.s);
  const local = cluster(live, paceOf);
  const lastPull = [...prev.lastPull];
  const pulls = [...prev.pulls],
    recent = prev.recent.map((n) => n * Math.exp(-dt / 30));
  const opportunities = prev.opportunities.map((n) => n * Math.exp(-dt / 30));
  // Exposure is physical, not a job credit. A solo rider also pays for its own work.
  for (const group of local) {
    const front = group[0]!;
    for (const r of group) {
      if (
        r.s >= front.s - 2 &&
        r.draft < 0.1 &&
        r.pushing &&
        !r.easing &&
        r.effort.attackTimeLeft <= 0
      ) {
        lastPull[r.index] = time;
        pulls[r.index] = (pulls[r.index] ?? 0) + dt;
        recent[r.index] = (recent[r.index] ?? 0) + dt;
      }
    }
  }
  // Every companion owes a fair share of an active rotation, even one who never volunteers.
  // Otherwise permanent sitters would stay "untried" forever. Stalls add no new debt.
  for (const group of prev.groups)
    if (group.puller >= 0)
      for (const i of group.riders)
        opportunities[i] = (opportunities[i] ?? 0) + dt / group.riders.length;
  const decide = tick - prev.decided >= 3;
  const work = [...prev.work],
    defect = riders.map(() => false);
  const groups = local.map((line, g): PullGroup => {
    const ids = line.map((r) => r.index);
    const old = [...prev.groups]
      .sort(
        (a, b) =>
          b.riders.filter((i) => ids.includes(i)).length -
          a.riders.filter((i) => ids.includes(i)).length,
      )
      .find((p) => p.riders.some((i) => ids.includes(i)));
    const front = line[0]!;
    const next = local[g === 0 ? 1 : g - 1];
    const gap = next ? Math.abs(front.s - next[0]!.s) / paceOf(front) : 0;
    const trend =
      dt > 0 && old
        ? (old.trend ?? 0) * Math.exp(-dt / 3) + ((gap - old.gap) / dt) * (1 - Math.exp(-dt / 3))
        : 0;
    const workers = ids.filter((i) => prev.work[i]).length;
    if (decide)
      for (const r of line) {
        const others = ids.filter((i) => i !== r.index);
        // Untried companions start neutral; unpaid fair-share opportunities cost trust,
        // and later actual work pays it back. Player opportunities use the same queue.
        const reciprocity = others.length
          ? others.reduce(
              (sum, i) => sum + Math.min(1, ((recent[i] ?? 0) + 2) / ((opportunities[i] ?? 0) + 4)),
              0,
            ) / others.length
          : 0.5;
        const allyAhead =
          g > 0 &&
          r.profile.ally !== undefined &&
          live.some((o) => o.profile.ally === r.profile.ally && o.s > front.s + paceOf(front));
        const p = probability({
          gap,
          trend,
          workers,
          size: ids.length,
          legs: r.effort.legs,
          matches: r.effort.matches,
          allyAhead,
          remaining: finish - r.s,
          reciprocity,
          ahead: g === 0,
          // A shared 15-second cue permits collective hesitation in a large group;
          // independent coins alone make at least one volunteer almost certain.
          confidence:
            drawAt(prev.key ^ 0x6d6f6f64, Math.floor(tick / 15), Math.min(...ids)) < 0.3 ? 0 : 1,
        });
        work[r.index] = r.effort.legs > 0.15 && drawAt(prev.key, tick, r.index) < p;
        defect[r.index] =
          g === 0 &&
          ids.length > 1 &&
          next !== undefined &&
          !work[r.index] &&
          finish - r.s < 600 &&
          r.effort.matches > 0 &&
          drawAt(prev.key ^ 0x646566, tick, r.index) < 0.12;
      }
    // Once accepted, finish the actual pull before rolling work/sit again. Re-rolling
    // mid-approach every three seconds otherwise strands volunteers behind the front.
    if (
      old &&
      ids.includes(old.puller) &&
      old.pulled < 8 &&
      tick - old.since < 16 &&
      riders[old.puller]!.effort.legs > 0.15
    ) {
      work[old.puller] = true;
      defect[old.puller] = false;
    }
    let queue = (old?.queue ?? []).filter((i) => ids.includes(i) && work[i]);
    for (const i of ids) if (work[i] && !queue.includes(i)) queue.push(i);
    const stalled = queue.length ? 0 : (old?.stalled ?? 0) + dt;
    // A short trial after at least six stalled seconds; its independent draw cannot perturb decisions.
    if (
      !queue.length &&
      stalled >= 6 &&
      decide &&
      drawAt(prev.key ^ 0x747279, tick, ids[0]!) < 0.3
    ) {
      const eligible = ids.filter((i) => riders[i]!.effort.legs > 0.2);
      const trial =
        eligible[Math.floor(drawAt(prev.key ^ 0x747269, tick, ids[0]!) * eligible.length)];
      if (trial !== undefined) {
        work[trial] = true;
        queue = [trial];
      }
    }
    let since = old?.since ?? tick;
    let pulled =
      (old?.pulled ?? 0) +
      (old && old.puller >= 0 ? (pulls[old.puller] ?? 0) - (prev.pulls[old.puller] ?? 0) : 0);
    const restedFirst = (candidates: number[]) =>
      [...candidates].sort((a, b) => lastPull[a]! - lastPull[b]! || riders[b]!.s - riders[a]!.s);
    if (queue[0] !== old?.puller) {
      queue = restedFirst(queue);
      since = tick;
      pulled = 0;
    } else if ((pulled >= 8 || tick - since >= 16) && queue.length > 1) {
      const next = restedFirst(queue.slice(1))[0]!;
      queue = [next, ...queue.filter((i) => i !== next)];
      since = tick;
      pulled = 0;
    }
    return { riders: ids, queue, puller: queue[0] ?? -1, since, pulled, stalled, gap, trend };
  });
  return {
    ...prev,
    tick,
    time,
    decided: decide ? tick : prev.decided,
    work,
    groups,
    pulls,
    recent,
    lastPull,
    opportunities,
    defect,
  };
}
