export interface Finisher {
  readonly id: string;
  /** null = did not finish. */
  readonly finishTime: number | null;
  readonly penaltySeconds: number;
  readonly disqualified: boolean;
}

export interface Placing {
  readonly id: string;
  readonly place: number;
  readonly totalTime: number | null;
  readonly status: 'finished' | 'dnf' | 'dq';
}

const isFiniteTime = (f: Finisher): boolean =>
  f.finishTime !== null && Number.isFinite(f.finishTime) && Number.isFinite(f.penaltySeconds);

export function totalTime(f: Finisher): number | null {
  return isFiniteTime(f) ? (f.finishTime as number) + f.penaltySeconds : null;
}

/**
 * Finishers by total time ascending, then DNFs (including non-finite times), then
 * DQs (DQ wins over DNF). Equal totals: fewer penalty seconds first, then input
 * order. Places are consecutive. DNF/DQ totalTime is null.
 */
export function rankFinishers(list: readonly Finisher[]): Placing[] {
  const status = (f: Finisher): Placing['status'] =>
    f.disqualified ? 'dq' : isFiniteTime(f) ? 'finished' : 'dnf';
  const tier = { finished: 0, dnf: 1, dq: 2 } as const;
  return list
    .map((f, index) => ({ f, index, status: status(f), time: totalTime(f) ?? 0 }))
    .sort(
      (a, b) =>
        tier[a.status] - tier[b.status] ||
        (a.status === 'finished'
          ? a.time - b.time || a.f.penaltySeconds - b.f.penaltySeconds
          : 0) ||
        a.index - b.index,
    )
    .map(({ f, status }, i) => ({
      id: f.id,
      place: i + 1,
      totalTime: status === 'finished' ? totalTime(f) : null,
      status,
    }));
}
