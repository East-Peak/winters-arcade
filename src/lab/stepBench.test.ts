import { describe, expect, it } from 'vitest';
import { allocateBench, paceBench, runWorkload, WORKLOADS } from './stepBench';

/*
 * Astra review, finding 8: the benchmark must run the expensive paths, and say it did. Each workload
 * reports how many steps a move was live, a chase or bridge was on, a block held the front, and a rider sat up.
 */
const STEPS = 3000;

describe('the benchmark workloads run the paths they are named for', () => {
  it('names an idle race, a live move with every tactical path in it, and a live move that is sat up on', () => {
    expect([...WORKLOADS]).toEqual(['idle', 'live', 'sitUp']);
  });

  it('idle: the ordinary race the benchmark always rode has no live move (the reference)', () => {
    const r = runWorkload('idle', STEPS);
    expect(r.live).toBe(0);
    expect(r.blocking).toBe(0);
    expect(r.sitting).toBe(0);
  });

  it('live: a move is live and the chase, the block and the sit-up all run on many steps', () => {
    const r = runWorkload('live', STEPS);
    expect(r.steps).toBe(STEPS);
    expect(r.live).toBeGreaterThan(STEPS / 3);
    expect(r.chasing).toBeGreaterThan(STEPS / 10);
    expect(r.blocking).toBeGreaterThan(STEPS / 10);
    expect(r.sitting).toBeGreaterThan(STEPS / 10);
  });

  it('sitUp: a move is live, nobody works, and a rider sits up on most steps', () => {
    const r = runWorkload('sitUp', STEPS);
    expect(r.live).toBeGreaterThan(STEPS / 3);
    expect(r.chasing).toBe(0);
    expect(r.blocking).toBe(0);
    expect(r.sitting).toBeGreaterThan(STEPS / 3);
  });

  it('a workload is the same race every time', () => {
    expect(runWorkload('live', 600)).toEqual(runWorkload('live', 600));
  });
});

describe('the pieces of a tactical tick and a step, timed apart', () => {
  it('the allocation of a live move can be run as a function, many times', () => {
    expect(allocateBench('live')(50)).toBeGreaterThan(0);
  });

  it('the pace the blocker and the sitting rider read can be run as a function, many times', () => {
    expect(paceBench('live')(50)).toBeGreaterThan(5);
  });
});
