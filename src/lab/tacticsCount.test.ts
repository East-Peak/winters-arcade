import { describe, expect, it } from 'vitest';
import type { Allocation, Role } from '../game/allocation';
import { createTacticsCounter, withWillingness } from './tacticsCount';
import { rosterFor, ROSTER } from '../game/roster';
import { courseDefinition } from '../track/courses';

const at = (tick: number, roles: Role[]): Allocation => ({
  tick,
  roles,
  since: roles.map(() => 0),
  rest: roles.map(() => 0),
  passed: roles.map(() => 0),
  sitUp: -1,
  bunchS: -1,
  members: roles.map(() => false),
});
const R = 'ride';
const C = 'chase';

describe('counting what the bunch does', () => {
  it('counts each entry into a working job, and the seconds spent in one', () => {
    const counter = createTacticsCounter();
    counter.update(at(1, [R, R, R]));
    counter.update(at(2, [R, C, R]));
    counter.update(at(3, [R, C, C]));
    counter.update(at(4, [R, R, C]));
    counter.update(at(5, [R, C, R]));
    const done = counter.result();
    expect(done.entries).toBe(3);
    expect(done.seconds).toBe(5);
    expect(done.byRider).toEqual([0, 2, 1]);
  });

  it('counts the bridges and the blocks apart from the chases', () => {
    const counter = createTacticsCounter();
    counter.update(at(0, [R, R, R, R]));
    counter.update(at(1, [R, 'bridge', R, R]));
    counter.update(at(2, [R, 'bridge', 'block', C]));
    counter.update(at(3, [R, R, 'block', C]));
    counter.update(at(4, [R, 'bridge', R, R]));
    const done = counter.result();
    expect(done.entries).toBe(4);
    expect(done.bridges).toBe(2);
    expect(done.blocks).toBe(1);
    expect(done.chases).toBe(1);
  });

  it('counts a change from one working job straight to another as an entry too', () => {
    const counter = createTacticsCounter();
    counter.update(at(0, [R, R]));
    counter.update(at(1, [C, R]));
    counter.update(at(2, ['block', R]));
    counter.update(at(3, [R, R]));
    const done = counter.result();
    expect(done.entries).toBe(2);
    expect(done.chases).toBe(1);
    expect(done.blocks).toBe(1);
    expect(done.byRider).toEqual([2, 0]);
  });

  it('ignores the same tick seen again, and does not count a job already under way at the first tick', () => {
    const counter = createTacticsCounter();
    counter.update(at(1, [C, R]));
    counter.update(at(1, [C, R]));
    counter.update(at(2, [C, C]));
    expect(counter.result().entries).toBe(1);
    expect(counter.result().seconds).toBe(3);
  });

  it('finds the most entries one rider made in any rolling minute', () => {
    const counter = createTacticsCounter();
    // Rider 0 goes to work for a second every ten seconds: seven entries in 61 s.
    for (let tick = 1; tick <= 70; tick++) counter.update(at(tick, [tick % 10 === 0 ? C : R]));
    const done = counter.result();
    expect(done.entries).toBe(7);
    expect(done.maxPerMinute).toBe(6);
  });

  it('says when the first job was given, in ticks from the first one seen', () => {
    const counter = createTacticsCounter();
    counter.update(at(4, [R]));
    counter.update(at(5, [R]));
    counter.update(at(9, [C]));
    expect(counter.result().firstAfter).toBe(5);
    expect(createTacticsCounter().result().firstAfter).toBeNull();
  });
});

describe('the lab’s willingness arms', () => {
  const roster = rosterFor(courseDefinition('winters'), ROSTER);
  const willing = (mode: 'set' | 'zero' | 'all') =>
    withWillingness(roster, mode).map((r) => r.tactics?.willing);

  it('leaves the hand-set numbers alone, or sets every computer rider to nothing or to everything', () => {
    expect(willing('set')).toEqual(roster.map((r) => r.tactics?.willing));
    expect(willing('zero')).toEqual([undefined, 0, 0, 0, 0, 0]);
    expect(willing('all')).toEqual([undefined, 1, 1, 1, 1, 1]);
  });

  it('changes nothing but willingness', () => {
    const all = withWillingness(roster, 'all');
    all.forEach((r, i) => {
      expect({ ...r.tactics, willing: 0 }).toEqual({ ...roster[i]?.tactics, willing: 0 });
    });
  });
});
