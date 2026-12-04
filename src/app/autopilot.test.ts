import { describe, expect, it } from 'vitest';
import { createRace } from '../game/race';
import { loadTrack } from '../track';
import { autopilot, putInFront } from './autopilot';

const track = loadTrack('winters');
const race = createRace(track);
const at = (s: number) => ({
  ...race,
  riders: race.riders.map((r, i) => (i === 0 ? { ...r, s } : r)),
});

describe('the demo rider', () => {
  it('holds its lane and never presses anything by default', () => {
    const c = autopilot(track, at(500));
    expect(c.action).toBe(false);
    expect(c.push).toBeFalsy();
  });

  it('with an attack asked for (a check aid), lights its boosts and pushes from that place on, and not before', () => {
    expect(autopilot(track, at(2299), 1.8, 2300).action).toBe(false);
    const c = autopilot(track, at(2301), 1.8, 2300);
    expect(c.action).toBe(true);
    expect(c.push).toBe(true);
  });
});

describe('the check aid that makes the move', () => {
  it('puts the player a few metres in front of the leader, at its speed, holding three boosts', () => {
    const r = {
      ...race,
      riders: race.riders.map((x, i) => (i === 1 ? { ...x, s: 2310, v: 21 } : x)),
    };
    const moved = putInFront(r);
    const me = moved.riders[0]!;
    expect(me.s).toBe(2316);
    expect(me.v).toBe(21);
    expect(me.effort.matches).toBe(3);
    expect(moved.riders.slice(1)).toEqual(r.riders.slice(1));
  });
});
