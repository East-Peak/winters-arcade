import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Bakery, bakesThisFrame, LONG_FRAME_MS, MAX_SKIPPED_FRAMES, type BakeJob } from './bakery';

/** A clock the work itself moves: each unit costs what it says. */
function world(costs: number[][], finishCost = 1) {
  let clock = 0;
  const log: string[] = [];
  const jobs: BakeJob[] = costs.map((units, i) => ({
    centre: new Vector3(i * 100, 0, 0),
    units: units.map((cost, k) => () => {
      clock += cost;
      log.push(`${i}.${k}`);
    }),
    finish: () => {
      clock += finishCost;
      log.push(`${i}!`);
    },
  }));
  return { bakery: new Bakery(jobs, () => clock), log, now: () => clock };
}

describe('the bakery', () => {
  const heavy = 5;
  const costs = Array.from({ length: 12 }, () => [2, heavy, 3, 2]);

  it('never runs a slice over its budget by more than one unit', () => {
    const { bakery } = world(costs);
    for (let guard = 0; guard < 500 && bakery.pending > 0; guard++) {
      const used = bakery.step(8, new Vector3(0, 0, 0));
      expect(used).toBeLessThanOrEqual(8 + heavy);
    }
    expect(bakery.pending).toBe(0);
  });

  it('bakes everything within the slices the total work and the budget say', () => {
    const { bakery, now } = world(costs);
    let slices = 0;
    while (bakery.pending > 0) {
      bakery.step(8, new Vector3(0, 0, 0));
      slices++;
      expect(slices).toBeLessThan(60);
    }
    // Total work 12 x (2 + 5 + 3 + 2 + 1) = 156 ms: at 8 ms a slice (a bit over), no more than 156 / 8 + 12 slices.
    expect(now()).toBe(156);
    expect(slices).toBeLessThanOrEqual(156 / 8 + 12);
  });

  it('takes the nearest job first, and those behind the rider after those ahead', () => {
    const { bakery, log } = world([[1], [1], [1]]);
    // The rider stands at x = 100: job 1 is on him, job 0 behind and job 2 ahead.
    bakery.step(1000, new Vector3(100, 0, 0), new Vector3(1, 0, 0));
    expect(log.filter((l) => l.endsWith('!'))).toEqual(['1!', '2!', '0!']);
  });

  it('reports the longest unit or finish it has run, so a check can see what a slice can overrun by', () => {
    const { bakery } = world(costs, 1);
    expect(bakery.longestUnitMs).toBe(0);
    bakery.step(1000, new Vector3(0, 0, 0));
    expect(bakery.longestUnitMs).toBe(heavy);
    expect(bakery.longestWas).toMatch(/^unit 1 of 4 at /);
  });

  it('does nothing when nothing is left', () => {
    const { bakery } = world([]);
    expect(bakery.step(8, new Vector3())).toBe(0);
  });
});

describe('the bakery as the budget check reads it', () => {
  it('counts the jobs still to bake near a point, and all of them, and how many there were', () => {
    const { bakery } = world([[1], [1], [1]]);
    expect(bakery.total).toBe(3);
    expect(bakery.pending).toBe(3);
    // Jobs at x = 0, 100 and 200: two are within 150 m of x = 100.
    expect(bakery.pendingWithin(new Vector3(100, 0, 0), 150)).toBe(3);
    expect(bakery.pendingWithin(new Vector3(0, 0, 0), 150)).toBe(2);
    bakery.step(1000, new Vector3(0, 0, 0));
    expect(bakery.pendingWithin(new Vector3(0, 0, 0), 1e9)).toBe(0);
  });
});

describe('a bakery given more jobs later', () => {
  it('counts them in its total, and bakes them with the rest, nearest first', () => {
    const { bakery, log } = world([[1], [1]]);
    expect(bakery.total).toBe(2);
    const extra: BakeJob = {
      centre: new Vector3(50, 0, 0),
      units: [() => log.push('x.0')],
      finish: () => log.push('x!'),
    };
    bakery.add([extra]);
    expect(bakery.total).toBe(3);
    expect(bakery.pending).toBe(3);
    bakery.step(1000, new Vector3(50, 0, 0));
    expect(log[0]).toBe('x.0');
    expect(bakery.pending).toBe(0);
  });
});

describe('when a frame leaves room for baking', () => {
  it('bakes after a frame that came in time, and skips one that ran long', () => {
    expect(bakesThisFrame(16.7, 0)).toBe(true);
    expect(bakesThisFrame(LONG_FRAME_MS, 0)).toBe(true);
    expect(bakesThisFrame(33.4, 0)).toBe(false);
    expect(bakesThisFrame(50, 2)).toBe(false);
  });

  it('never starves: of any run of long frames, at least one in every few bakes', () => {
    let skipped = 0;
    let baked = 0;
    for (let frame = 0; frame < 400; frame++) {
      if (bakesThisFrame(120, skipped)) {
        baked++;
        skipped = 0;
      } else skipped++;
    }
    expect(MAX_SKIPPED_FRAMES).toBeLessThanOrEqual(4);
    expect(baked).toBe(Math.floor(400 / (MAX_SKIPPED_FRAMES + 1)));
  });

  it('bakes a frame with no gap to judge (the first one after a load)', () => {
    expect(bakesThisFrame(0, 0)).toBe(true);
  });
});
