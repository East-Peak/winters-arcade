import { describe, expect, it } from 'vitest';
import { TUNING } from '../../sim';
import { raceSeed } from '../plan';
import { playRace } from '../play';
import { runLeagueJob, tellRace, type LeagueJob } from './run';

const job = (over: Partial<LeagueJob> = {}): LeagueJob => ({
  course: 'slice',
  style: 'honest',
  from: 0,
  to: 3,
  seed: 1,
  set: [],
  ...over,
});

describe('a league job', () => {
  it('rides the lab’s own seeded races and scores each one', () => {
    const rows = runLeagueJob(job());
    expect(rows).toHaveLength(3);
    rows.forEach((q, i) => {
      const record = playRace({ seed: raceSeed(1, i), persona: 'honest' });
      expect(q).toMatchObject({ course: 'slice', style: 'honest', seed: record.seed });
      expect(q.place).toBe(record.place);
      expect(q.leadChanges).toBe(record.leadChanges);
    });
  }, 60_000);

  it('gives the same answer every time, whatever was ridden before it', () => {
    const first = runLeagueJob(job({ from: 1, to: 3 }));
    runLeagueJob(job({ style: 'attacker', set: ['TUNING.effort.attackPower=1.3'] }));
    expect(runLeagueJob(job({ from: 1, to: 3 }))).toEqual(first);
  }, 60_000);

  it('rides under its own tuning and leaves the game as it found it', () => {
    const shipped = TUNING.effort.fatigueFloor;
    const plain = runLeagueJob(job({ style: 'attacker', to: 6 }));
    const tired = runLeagueJob(
      job({ style: 'attacker', to: 6, set: ['TUNING.effort.fatigueFloor=0.6'] }),
    );
    expect(TUNING.effort.fatigueFloor).toBe(shipped);
    const places = (qs: typeof plain): number => qs.reduce((s, q) => s + q.place, 0);
    // A rider that empties its Legs all race is slower when empty Legs cost power.
    expect(places(tired)).toBeGreaterThan(places(plain));
  }, 60_000);

  it('takes the field size as a parameter', () => {
    const [q] = runLeagueJob(job({ to: 1, field: 9 }));
    expect(q?.field).toBe(9);
  }, 60_000);
});

describe('a variant of a style', () => {
  it('rides under its own policy on top of the job’s tuning, under its own name', () => {
    const plain = runLeagueJob(job({ style: 'attacker', to: 2 }));
    const keeps = runLeagueJob(
      job({ style: 'attacker', to: 2, as: 'attacker:keeps', policy: ['LAB.attackerReserve=0.9'] }),
    );
    expect(keeps.map((q) => q.style)).toEqual(['attacker:keeps', 'attacker:keeps']);
    expect(keeps.map((q) => q.seed)).toEqual(plain.map((q) => q.seed));
    expect(keeps).not.toEqual(plain.map((q) => ({ ...q, style: 'attacker:keeps' })));
    // Nothing of the policy is left behind.
    expect(runLeagueJob(job({ style: 'attacker', to: 2 }))).toEqual(plain);
  }, 60_000);
});

describe('telling one race', () => {
  it('rides that race again and returns its record, its trace and its score', () => {
    const told = tellRace(job({ style: 'attacker' }), 2);
    expect(told.record.seed).toBe(raceSeed(1, 2));
    expect(told.quality).toEqual(runLeagueJob(job({ style: 'attacker', from: 2, to: 3 }))[0]);
    expect(told.trace.samples.length).toBeGreaterThan(10);
  }, 60_000);
});
