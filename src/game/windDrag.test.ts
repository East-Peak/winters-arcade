import { describe, expect, it } from 'vitest';
import { CALM, type Wind } from '../sim';
import { courseDefinition, loadTrack } from '../track/courses';
import { realHeadingAt } from '../track/query';
import { GAME } from './config';
import { acceleration } from './dynamics';
import { createRace, stepRace } from './race';
import { rosterFor, ROSTER } from './roster';
import type { Race } from './types';

const t = GAME.dynamics;

describe('drag uses the air speed', () => {
  it('is the old equation, bit for bit, with no headwind', () => {
    for (const v of [0, 4.5, 12, 23.1, 40]) {
      for (const draft of [0, 0.4, 0.85]) {
        const old =
          (t.power * 1.1) / Math.max(v, t.powerFloorSpeed) -
          t.drag * (1 - draft) * v * v -
          (t.gravity * 0.03) / Math.hypot(1, 0.03) -
          t.rolling;
        expect(acceleration(v, 0.03, 1.1, draft)).toBe(old);
        expect(acceleration(v, 0.03, 1.1, draft, t, 0)).toBe(old);
      }
    }
  });
  it('is stronger into a headwind and weaker with a tailwind', () => {
    const calm = acceleration(20, 0, 1, 0);
    expect(acceleration(20, 0, 1, 0, t, 5)).toBeLessThan(calm);
    expect(acceleration(20, 0, 1, 0, t, -5)).toBeGreaterThan(calm);
  });
  it('never pushes: a tailwind faster than the rider adds no thrust', () => {
    const fast = acceleration(5, 0, 1, 0, t, -20);
    const none = acceleration(5, 0, 1, 0, t, -5);
    expect(fast).toBe(none);
  });
});

describe('a whole race in the wind', () => {
  const track = loadTrack('winters');
  const heading = (realHeadingAt(track, 26) * 180) / Math.PI;
  const ride = (wind: Wind, steps: number): Race => {
    let race = createRace(track, rosterFor(track.course, ROSTER), wind);
    for (let i = 0; i < steps; i++) race = stepRace(race, { steer: 0, action: false }, track);
    return race;
  };
  it('reads the real road heading: south-southeast out of town', () => {
    expect(heading).toBeGreaterThan(120);
    expect(heading).toBeLessThan(180);
  });
  it('takes the real heading of the road: a wind from dead ahead is a headwind there', () => {
    const calm = ride(CALM, 300).riders[0]?.v ?? 0;
    const head = ride({ from: heading, speed: 6 }, 300).riders[0]?.v ?? 0;
    const tail = ride({ from: heading + 180, speed: 6 }, 300).riders[0]?.v ?? 0;
    expect(head).toBeLessThan(calm - 0.3);
    expect(tail).toBeGreaterThan(calm + 0.3);
  });
  it('a wind straight across the road does not slow a rider alone on it', () => {
    const solo = (wind: Wind): number => {
      let race = createRace(track, rosterFor(track.course, ROSTER).slice(0, 1), wind);
      for (let i = 0; i < 300; i++) race = stepRace(race, { steer: 0, action: false }, track);
      return race.riders[0]?.v ?? 0;
    };
    expect(Math.abs(solo({ from: heading + 90, speed: 6 }) - solo(CALM))).toBeLessThan(0.05);
  });
  it('calm is the same as no wind at all', () => {
    const a = ride(CALM, 200);
    const b = ride({ from: 123, speed: 0 }, 200);
    expect(b.riders.map((r) => [r.s, r.d, r.v])).toEqual(a.riders.map((r) => [r.s, r.d, r.v]));
  });
});

describe('the wind can never beat pedaling', () => {
  it('keeps every rider above the easing floor on the steepest grade into the strongest headwind', () => {
    const course = courseDefinition('winters');
    const steepest = Math.max(...course.sectors.map((s) => s.maxGrade));
    const strongest = Math.max(...course.winds.map((o) => o.wind.speed));
    for (const profile of rosterFor(course, ROSTER)) {
      let v = 12;
      for (let i = 0; i < 20000; i++) {
        v = Math.max(0, v + acceleration(v, steepest, profile.strength, 0, t, strongest) * GAME.dt);
      }
      expect(v, profile.id).toBeGreaterThan(GAME.ease.minSpeed);
    }
  });
});
