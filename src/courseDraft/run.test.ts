import { shapeInput } from '../test/courseShapes';
import { toGpx } from '../courseRoute/route';
import { courseRing } from '../courseRing/courseRing';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { courseDefinition } from '../track/courses';

const wintersCourse = courseDefinition('winters');
import { CORNER_DEG, findCorners } from './corners';
import { runDraft } from './run';
import type { RoadFile } from './types';

const read = (name: string) =>
  readFileSync(new URL('../../courses-src/' + name, import.meta.url), 'utf8');
const berkeley = {
  courseJson: JSON.parse(read('berkeley-hills/course.json')) as unknown,
  route: { kind: 'gpx', text: read('berkeley-hills/route.gpx') } as const,
  hashes: { route: 'r', course: 'c' },
};

describe('runDraft on Berkeley Hills', () => {
  const out = runDraft(berkeley);

  it('writes the six files, named', () => {
    expect(Object.keys(out).sort()).toEqual([
      'draft.json',
      'game.json',
      'report.md',
      'review.html',
      'ring.json',
      'road.json',
    ]);
  });

  it('writes a road in the shape the game reads, a point every 100 m', () => {
    const road = JSON.parse(out['road.json'] as string);
    expect(Object.keys(road)).toEqual(['length_m', 'step_m', 'points']);
    expect(road.step_m).toBe(100);
    expect(road.points[1].m).toBe(100);
    expect(Object.keys(road.points[0])).toEqual(['lat', 'lon', 'm', 'ele']);
  });

  it('writes ring data from the compiled road', () => {
    const road = JSON.parse(out['road.json'] as string) as RoadFile;
    expect(JSON.parse(out['ring.json'] as string)).toEqual(courseRing(road.points));
  });

  it('writes the game data the course in the game is built from', () => {
    const game = JSON.parse(out['game.json'] as string);
    expect(game.about.promoter).toBe('Berkeley Bicycle Club');
    expect(game.sectors).toEqual(JSON.parse(out['draft.json'] as string).sectors);
    expect(game.decisive).toEqual({ piece: 'finish' });
  });

  it('writes the same bytes on every run', () => {
    expect(runDraft(berkeley)).toEqual(out);
  });

  it('ends every file with a newline', () => {
    for (const text of Object.values(out)) expect(text.endsWith('\n')).toBe(true);
  });

  it('notes in the report that the KOM moved off the finish, instead of flagging a collision', () => {
    expect(out['report.md']).toContain('## Notes');
    expect(out['report.md']).toMatch(/The KOM is on Mama Bear/);
    expect(out['report.md']).not.toMatch(/KOM \(.*within 100 m of the finish/);
  });

  it('names the course in the report and the page', () => {
    expect(out['report.md']).toContain('Berkeley Hills Road Race');
    expect(out['review.html']).toContain('Map data © OpenStreetMap contributors');
  });
});

describe('runDraft on the shipped Winters course', () => {
  const wintersJson = JSON.parse(read('winters/course.json')) as { shipped: unknown };
  const road = JSON.parse(
    readFileSync(new URL('../data/course-profile.json', import.meta.url), 'utf8'),
  ) as RoadFile;
  const baseline = { name: 'Winters (as shipped)', courseJson: wintersJson, road };
  const out = runDraft({
    courseJson: wintersJson,
    route: { kind: 'road', road },
    hashes: { route: 'r', course: 'c' },
    baseline,
  });

  it('keeps the written-down course equal to the one the game ships', () => {
    const shipped = JSON.parse(
      JSON.stringify({ sectors: wintersCourse.sectors, pieces: wintersCourse.pieces }),
    );
    expect(wintersJson.shipped).toEqual(shipped);
  });

  it('writes the comparison, the report and the page, and no road file', () => {
    expect(Object.keys(out).sort()).toEqual([
      'compare.md',
      'draft.json',
      'report.md',
      'review.html',
      'ring.json',
    ]);
    expect(out['compare.md']).toContain('## Reading');
    expect(out['review.html']).not.toContain('OpenStreetMap');
  });

  it('puts the shipped Winters figures beside the draft in the report', () => {
    expect(out['report.md']).toContain('| Lap length, game metres | 5');
    expect(out['report.md']).toContain('| 6000 |');
  });

  it('keeps the KOM on Cantelow for Winters, where the finish is not on a summit, and places two primes', () => {
    const draft = JSON.parse(out['draft.json'] as string) as {
      pieces: { kind: string; label?: string }[];
    };
    expect(draft.pieces.find((p) => p.kind === 'kom')?.label).toBe('KOM · CANTELOW');
    expect(draft.pieces.filter((p) => p.kind === 'prime')).toHaveLength(2);
  });

  it('places the Cantelow pads, which sit among the corners of the climb', () => {
    const draft = JSON.parse(out['draft.json'] as string) as {
      pieces: { kind: string; id: string }[];
      skipped: string[];
    };
    expect(draft.pieces.filter((p) => p.kind === 'pad').map((p) => p.id)).toContain('pad-climb');
    expect(draft.skipped.join('\n')).not.toMatch(/pad-climb|pad-1/);
  });

  it('finds the same corners on Winters as the finder alone: no gentle bend is a corner', () => {
    const draft = JSON.parse(out['draft.json'] as string) as { corners: unknown[] };
    const alone = findCorners(road).filter((c) => c.atM < road.length_m);
    expect(draft.corners).toHaveLength(alone.length);
    expect(alone.every((c) => Math.abs(c.turnDeg) >= CORNER_DEG)).toBe(true);
  });

  it('sets Berkeley beside Winters as shipped', () => {
    const berkeleyOut = runDraft({ ...berkeley, baseline });
    expect(berkeleyOut['report.md']).toContain('Winters (as shipped)');
    expect(berkeleyOut['report.md']).toContain('| Lap length, game metres | 5230 | 6000 |');
  });

  it('gives the race lengths for 1, 2 and 3 times up Papa Bear, the finish being short of the lap line', () => {
    const text = runDraft({ ...berkeley, baseline })['report.md'] as string;
    const draft = JSON.parse(runDraft(berkeley)['draft.json'] as string) as {
      lapGameM: number;
      finish: { gameM: number };
    };
    const at = (n: number) => (n - 1) * draft.lapGameM + draft.finish.gameM;
    expect(text).toContain('## Race lengths');
    for (const n of [1, 2, 3]) {
      expect(text).toContain(`| ${n} ${n === 1 ? 'time' : 'times'} up Papa Bear | ${at(n)} |`);
    }
  });

  it('counts laps, not climbs, for Winters, whose finish is on no summit', () => {
    expect(out['report.md']).toMatch(/\| 2 laps \| \d+ \| \d+:\d\d \|/);
  });

  it('states the densities and how they were fitted in the report', () => {
    const text = runDraft({ ...berkeley, baseline })['report.md'] as string;
    expect(text).toContain('## How sector lengths are set');
    expect(text).toMatch(/Climb and kicker: 0\.121 game metres per real metre/);
    expect(text).toMatch(/Cantelow climb/);
    expect(text).toMatch(/floor of 100 game metres/);
    expect(text).toMatch(/decisive 500, named 300, kicker 150/);
    expect(text).toMatch(/gameLengthM/);
    // The engine reading: no real minimum, only a positive span in whole steps.
    expect(text).toMatch(/engine.*5 m step/i);
  });

  it('lists every sector a floor lengthened, with its density length beside it', () => {
    const text = runDraft({ ...berkeley, baseline })['report.md'] as string;
    expect(text).toContain('Lengthened by a floor:');
    expect(text).toContain('Papa Bear and the finish: 190 by density, 500 as a decisive climb');
    expect(text).toContain('Mama Bear: 140 by density, 300 as a named climb');
    expect(text).toContain('Baby Bear: 100 by density, 150 as a named kicker');
    expect(text).not.toMatch(/Castro Ranch Road: \d+ by density/);
  });

  it('lengthens only the feed sector on Winters, where Cantelow is already 800', () => {
    const text = out['report.md'] as string;
    expect(text).toContain('Feed zone: 100 by density, 300 as a feed piece');
    expect(text).not.toMatch(/Cantelow climb: \d+ by density/);
  });

  it('refuses a baseline that has no shipped course', () => {
    const bare = { ...baseline, courseJson: { ...wintersJson, shipped: undefined } };
    expect(() => runDraft({ ...berkeley, baseline: bare })).toThrow(/no shipped course/);
  });
});

it('measures an implicit criterium closing edge just like an explicit closing point', () => {
  const { source, route } = shapeInput('criterium', { length: 1000, corners: 4 });
  const compile = (points: typeof route) =>
    runDraft({
      courseJson: source,
      route: { kind: 'gpx', text: toGpx(points) },
      hashes: { route: 'same-for-comparison', course: 'c' },
    });
  expect(compile(route.slice(0, -1))).toEqual(compile(route));
});
