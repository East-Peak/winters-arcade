/** A new leader must hold the front this long to count as a lead change, s. */
export const LEAD_HOLD = 0.5;

export interface LeadTracker {
  /** Feed the riders' distances along the road at race time `time`. */
  update(time: number, distances: readonly number[]): void;
  /** Stop counting (the first rider has crossed the line). */
  close(): void;
  readonly changes: number;
  /** The new leader's distance at each change. */
  readonly where: readonly number[];
}

/**
 * Lead changes: the leader is the rider furthest along; a different rider becomes the
 * leader only after holding the front for LEAD_HOLD seconds, so two riders side by side
 * do not flicker. The opening leader is not a change.
 */
export function createLeadTracker(): LeadTracker {
  let leader: number | null = null;
  let candidate = -1;
  let since = 0;
  let open = true;
  const where: number[] = [];
  const tracker = {
    changes: 0,
    where,
    close: () => {
      open = false;
    },
    update: (time: number, distances: readonly number[]) => {
      if (!open) return;
      let front = 0;
      distances.forEach((s, i) => {
        if (s > (distances[front] as number)) front = i;
      });
      if (leader === null) {
        leader = front;
        candidate = front;
      } else if (front === leader) candidate = front;
      else if (front !== candidate) {
        candidate = front;
        since = time;
      } else if (time - since >= LEAD_HOLD - 1e-9) {
        leader = front;
        tracker.changes++;
        where.push(distances[front] as number);
      }
    },
  };
  return tracker;
}
