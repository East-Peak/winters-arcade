import type { Vector3 } from 'three';

/**
 * Work that can wait for after the first frame, done in thin slices: each job is a few small units
 * (a prototype built, say) and one finishing step (a tile merged), taken nearest the rider first,
 * a slice stopping when its time is spent. A slice runs over its budget by at most one unit.
 */
export interface BakeJob {
  /** Where the work will be seen: the nearest ahead of the rider goes first. */
  readonly centre: Vector3;
  /** Goes before every job that is not (a far model, which a near one stands on). */
  readonly early?: boolean;
  /** The small steps (each one prototype's build). */
  readonly units: readonly (() => void)[];
  /** The last step, after all the units. */
  readonly finish: () => void;
}

/** Behind the rider, a job waits this much longer than one the same distance ahead, metres. */
const BEHIND = 300;

export class Bakery {
  private readonly queue: { job: BakeJob; done: number }[];
  private jobCount: number;
  /** The longest single unit (or finish) run so far, ms: a slice can run over its budget by this much. */
  longestUnitMs = 0;
  /** Which it was: `unit 3 of 12` or `finish of 12`, with the job's centre, for a trace. */
  longestWas = '';

  /** How many jobs there have been (those added later included). */
  get total(): number {
    return this.jobCount;
  }

  constructor(
    jobs: readonly BakeJob[],
    private readonly now: () => number = () => performance.now(),
  ) {
    this.queue = jobs.map((job) => ({ job, done: 0 }));
    this.jobCount = jobs.length;
  }

  /** More jobs, to be taken with the rest. */
  add(jobs: readonly BakeJob[]): void {
    for (const job of jobs) this.queue.push({ job, done: 0 });
    this.jobCount += jobs.length;
  }

  /** Jobs not yet finished within `range` metres (in the plan) of `from`. */
  pendingWithin(from: Vector3, range: number): number {
    return this.queue.filter(
      (e) => Math.hypot(e.job.centre.x - from.x, e.job.centre.z - from.z) <= range,
    ).length;
  }

  /** Jobs not yet finished. */
  get pending(): number {
    return this.queue.length;
  }

  /** The job to work on: the nearest to `from`, those behind `forward` after those ahead. */
  private next(from: Vector3, forward: Vector3 | null): number {
    let best = 0;
    let bestKey = Infinity;
    for (let i = 0; i < this.queue.length; i++) {
      const c = this.queue[i]!.job.centre;
      let key = Math.hypot(c.x - from.x, c.z - from.z);
      if (forward && (c.x - from.x) * forward.x + (c.z - from.z) * forward.z < 0) key += BEHIND;
      if (this.queue[i]!.job.early) key -= 1e6;
      if (key < bestKey) {
        bestKey = key;
        best = i;
      }
    }
    return best;
  }

  /** Works until `budgetMs` is spent or nothing is left; returns the time used, ms. */
  step(budgetMs: number, from: Vector3, forward: Vector3 | null = null): number {
    const start = this.now();
    while (this.queue.length > 0 && this.now() - start < budgetMs) {
      const i = this.next(from, forward);
      const entry = this.queue[i]!;
      const unit = entry.job.units[entry.done];
      const [began, index] = [this.now(), entry.done];
      if (unit) {
        unit();
        entry.done++;
      } else {
        entry.job.finish();
        this.queue.splice(i, 1);
      }
      const took = this.now() - began;
      if (took > this.longestUnitMs) {
        this.longestUnitMs = took;
        const [n, c] = [entry.job.units.length, entry.job.centre];
        this.longestWas = `${unit ? `unit ${index} of ${n}` : `finish of ${n}`} at ${Math.round(c.x)},${Math.round(c.z)}`;
      }
    }
    return this.now() - start;
  }
}
