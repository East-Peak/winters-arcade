import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { buildCompiledCourse } from '../track/courses/compiled';
import { createRace, stepRace } from './race';
import { sixRiders } from './testScene';
import { loadTrack } from '../track/courses';
import { autopilot } from '../app/autopilot';
import { fieldPlan } from './field';
import { rosterFor } from './roster';
import { courseRules } from './courseRules';
import type { Race } from './types';

const read = (f: string) =>
  JSON.parse(readFileSync(`courses-src/cats-hill-classic/out/${f}.json`, 'utf8'));
const cats = buildCompiledCourse('cats-hill-classic', read('game'), read('road')).build(1);
it.each([-1, 0, 1])(
  'keeps a criterium player on tarmac with steering %s, including corner drift',
  (steer) => {
    let race = createRace(cats, sixRiders(cats));
    for (let i = 0; i < 3600; i++) {
      race = stepRace(race, { steer, action: false }, cats);
      for (const rider of race.riders) {
        expect(Math.abs(rider.d)).toBeLessThanOrEqual(cats.roadWidth / 2 - 0.25);
        expect(rider.offRoad).toBe(false);
      }
    }
  },
);
it('keeps the title autopilot and displaced AI riders on the criterium road', () => {
  let race = createRace(cats, sixRiders(cats));
  race = { ...race, riders: race.riders.map((r, i) => ({ ...r, d: i % 2 ? -5 : 5 })) };
  for (let i = 0; i < 600; i++) {
    race = stepRace(race, autopilot(cats, race), cats);
    expect(race.riders.every((r) => Math.abs(r.d) <= cats.roadWidth / 2 - 0.25)).toBe(true);
  }
});
it('preserves the shipped road-race shoulder behavior', () => {
  const track = loadTrack('slice');
  let race = createRace(track, sixRiders(track));
  for (let i = 0; i < 300; i++) race = stepRace(race, { steer: 1, action: false }, track);
  expect(race.riders[0]!.d).toBeGreaterThan(track.roadWidth / 2);
  expect(race.riders[0]!.offRoad).toBe(true);
});

// Exercise every compiled criterium, including corners away from the start grid.
const criteriums = readdirSync('courses-src').flatMap((id) => {
  const path = `courses-src/${id}/out`;
  if (!existsSync(`${path}/game.json`) || !existsSync(`${path}/road.json`)) return [];
  const read = (file: string) => JSON.parse(readFileSync(`${path}/${file}.json`, 'utf8'));
  const course = buildCompiledCourse(id, read('game'), read('road'));
  return courseRules(course.course).kind === 'criterium' ? [course] : [];
});
it.each(criteriums.map((course) => [course.course.id, course] as const))(
  'keeps 12/30/40 riders inside the curbs throughout %s',
  (_id, course) => {
    const track = course.build(1);
    const edge = track.roadWidth / 2 - 0.25;
    for (const size of [12, 30, 40]) {
      const start = createRace(track, rosterFor(track.course, fieldPlan(size, { megaPack: true })));
      expect(start.riders.every((r) => Math.abs(r.d) <= edge)).toBe(true);
      for (let s = 0; s < track.length; s += 25) {
        let race: Race = {
          ...start,
          riders: start.riders.map((r, i) => ({
            ...r,
            s: s + i * 0.2,
            d: i % 2 ? -edge - 1 : edge + 1,
            v: 18,
            offRoad: true,
          })),
        };
        for (const steer of [-1, 0, 1]) {
          race = stepRace(race, { steer, action: false }, track);
          expect(race.riders.every((r) => Math.abs(r.d) <= edge && !r.offRoad)).toBe(true);
        }
      }
    }
  },
);
