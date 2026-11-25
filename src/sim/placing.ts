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

export function totalTime(f: Finisher): number | null {
  return f.finishTime === null ? null : f.finishTime + f.penaltySeconds;
}

/**
 * Finishers by total time ascending, then DNFs, then DQs (DQ wins over DNF).
 * Ties keep input order and receive consecutive places. DNF/DQ totalTime is null.
 */
export function rankFinishers(list: readonly Finisher[]): Placing[] {
  const tier = (f: Finisher): number => (f.disqualified ? 2 : f.finishTime === null ? 1 : 0);
  return list
    .map((f, index) => ({ f, index, time: totalTime(f) ?? 0 }))
    .sort(
      (a, b) =>
        tier(a.f) - tier(b.f) || (tier(a.f) === 0 ? a.time - b.time : 0) || a.index - b.index,
    )
    .map(({ f }, i) => {
      const status = f.disqualified ? 'dq' : f.finishTime === null ? 'dnf' : 'finished';
      return {
        id: f.id,
        place: i + 1,
        totalTime: status === 'finished' ? totalTime(f) : null,
        status,
      };
    });
}
