import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runDraft } from './run';
import type { RoadFile } from './types';

const file = (path: string): Buffer => readFileSync(new URL(`../../${path}`, import.meta.url));
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

/**
 * The files the game builds Berkeley Hills from are checked in. They must be what the compiler
 * writes today from the route and the course file, byte for byte: if this fails, run
 * `npm run course:draft berkeley-hills` and commit what it writes.
 */
describe('the checked-in course files', () => {
  const course = file('courses-src/berkeley-hills/course.json');
  const route = file('courses-src/berkeley-hills/route.gpx');
  const out = runDraft({
    courseJson: JSON.parse(course.toString('utf8')) as unknown,
    route: { kind: 'gpx', text: route.toString('utf8') },
    hashes: { route: sha256(route), course: sha256(course) },
    baseline: {
      name: 'Winters (as shipped)',
      courseJson: JSON.parse(file('courses-src/winters/course.json').toString('utf8')) as unknown,
      road: JSON.parse(file('src/data/course-profile.json').toString('utf8')) as RoadFile,
    },
  });

  for (const name of ['game.json', 'road.json', 'draft.json', 'report.md', 'review.html']) {
    it(`${name} is what the compiler writes now`, () => {
      expect(file(`courses-src/berkeley-hills/out/${name}`).toString('utf8')).toBe(out[name]);
    });
  }
});

// Recompile in memory: never replace a checked-in artifact to make this proof pass.
describe.each(['berkeley-hills', 'pescadero'])('%s road compatibility', (id) => {
  it('regenerates byte-identical draft, game, road, report, and review files', () => {
    const course = file(`courses-src/${id}/course.json`);
    const route = file(`courses-src/${id}/route.gpx`);
    const output = runDraft({
      courseJson: JSON.parse(course.toString('utf8')) as unknown,
      route: { kind: 'gpx', text: route.toString('utf8') },
      hashes: { route: sha256(route), course: sha256(course) },
      baseline: {
        name: 'Winters (as shipped)',
        courseJson: JSON.parse(file('courses-src/winters/course.json').toString('utf8')) as unknown,
        road: JSON.parse(file('src/data/course-profile.json').toString('utf8')) as RoadFile,
      },
    });
    for (const name of ['draft.json', 'game.json', 'road.json', 'report.md', 'review.html']) {
      expect(Buffer.from(output[name]!)).toEqual(file(`courses-src/${id}/out/${name}`));
    }
  });
});
