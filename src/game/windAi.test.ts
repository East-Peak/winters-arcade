import { describe, expect, it } from 'vitest';
import { shelterOf, type Wind } from '../sim';
import { loadTrack } from '../track/courses';
import { realHeadingAt } from '../track/query';
import { think } from './brain';
import { comesThrough } from './brain/comesThrough';
import { viewOf } from './brain/view';
import { GAME } from './config';
import { createRace, stepRace } from './race';
import { rosterFor } from './roster';
import type { Race, Rider } from './types';

const track = loadTrack('winters');
const LEAD_S = 500;
const heading = realHeadingAt(track, LEAD_S);

const crossWind = (speed: number, towardRight: boolean): Wind => ({
  from: ((((heading * 180) / Math.PI + (towardRight ? -90 : 90)) % 360) + 360) % 360,
  speed,
});

const roster = rosterFor(track.course);
/** The leader: a rider who never drafts, so he never sits on anyone's wheel. */
const LEADER = roster.findIndex((p, i) => i > 0 && !p.drafts);
/** The wheel-followers, in roster order (never the player). */
const drafters = roster.map((p, i) => ({ p, i })).filter(({ p, i }) => i > 0 && p.drafts);
const [A, B] = drafters.map(({ i }) => i) as [number, number];

/**
 * A line on the long flat: the leader at 20 m/s in lane `lead`; two wheel-followers behind him,
 * `gap` m apart, straight behind one another; the player and the rest far back.
 */
function line(wind: Wind, lead = 1.3, gap = 4): Race {
  const base = createRace(track, undefined, wind);
  const riders = base.riders.map((r, i): Rider => {
    if (i === LEADER) return { ...r, s: LEAD_S, d: lead, v: 20 };
    if (i === A) return { ...r, s: LEAD_S - gap, d: lead, v: 20 };
    if (i === B) return { ...r, s: LEAD_S - 2 * gap, d: lead, v: 20 };
    return { ...r, s: 60 - i * 12, d: 2, v: 12 };
  });
  return { ...base, riders };
}

const hold = { steer: 0, action: false } as const;

describe('computer riders ride the shelter', () => {
  it('aim downwind of the wheel, not straight behind it', () => {
    const right = line(crossWind(4, true));
    expect(think(A, right, track).control.steer).toBeGreaterThan(0.1);
    const left = line(crossWind(4, false), 2.5, 6);
    expect(think(A, left, track).control.steer).toBeLessThan(-0.1);
  });

  it('are straight behind in calm air, as ever', () => {
    const calm = line({ from: 0, speed: 0 });
    const wheel = viewOf(A, calm, track)?.wheel;
    expect(wheel?.lane).toBe(wheel?.d);
    expect(Math.abs(think(A, calm, track).control.steer)).toBeLessThan(0.05);
  });

  it('pick only shelter they can reach: no spot off the road', () => {
    const off = viewOf(A, line(crossWind(5, true), 3.2, 6), track)?.wheel;
    expect(off).not.toBeNull();
    expect(off?.lane).toBeNull();
    const reachable = viewOf(A, line(crossWind(5, true), 1.5, 6), track)?.wheel;
    const shear = shelterOf(20, 0, 5).shear;
    expect(reachable?.lane).toBeCloseTo(1.5 + shear * 6, 6);
  });

  it('hold the echelon: still sheltered seven seconds on, and the wheel is not chopped and changed', () => {
    let race = line(crossWind(5, true));
    const sheltered = new Map<number, number>();
    const counted = new Map<number, number>();
    const switches = new Map<number, number>();
    const last = new Map<number, number | undefined>();
    for (let i = 0; i < 420; i++) {
      race = stepRace(race, hold, track);
      if (i < 120) continue;
      for (const k of [A, B]) {
        // Not while it is the rider's turn to come through: that is the rotation, not the shelter.
        if (!comesThrough(k, race, false)) {
          counted.set(k, (counted.get(k) ?? 0) + 1);
          if ((race.riders[k] as Rider).draft > 0) sheltered.set(k, (sheltered.get(k) ?? 0) + 1);
        }
        const w = (race.riders[k] as Rider).brain.memory.wheel;
        if (last.has(k) && last.get(k) !== w) switches.set(k, (switches.get(k) ?? 0) + 1);
        last.set(k, w);
      }
    }
    for (const k of [A, B]) {
      expect((sheltered.get(k) ?? 0) / (counted.get(k) ?? 1), `rider ${k}`).toBeGreaterThan(0.8);
    }
    expect([...switches.values()].every((n) => n <= 3)).toBe(true);
  });

  it('do not ride through the wheel that shelters them', () => {
    // The follower arrives faster than the wheel, already in the swung shelter, a metre to the side.
    const base = line(crossWind(5, true), 1.3, 5);
    const race0 = {
      ...base,
      riders: base.riders.map((r, i) => (i === A ? { ...r, d: 2.4, v: 23 } : r)),
    };
    let race: Race = race0;
    let closest = Infinity;
    for (let i = 0; i < 240; i++) {
      race = stepRace(race, hold, track);
      const me = race.riders[A] as Rider;
      closest = Math.min(closest, (race.riders[LEADER] as Rider).s - me.s);
    }
    expect(closest).toBeGreaterThan(GAME.bump.length - 0.1);
  });
});
