import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileDraft } from './compile';
import { adaptDraft } from './adapt';
import { parseSource } from './source';
import { buildCompiledCourse } from '../track/courses/compiled';
import { geometryQuality } from './quality';
import type { RoadFile } from './types';

const root = new URL('../../courses-src/', import.meta.url);
const read = (id: string, path: string) =>
  JSON.parse(readFileSync(new URL(`${id}/${path}`, root), 'utf8'));
const ids = readdirSync(root).filter((id) => {
  return (
    existsSync(new URL(`${id}/out/game.json`, root)) &&
    (Boolean(read(id, 'out/game.json').geometry) ||
      read(id, 'out/game.json').kind === 'criterium' ||
      read(id, 'out/game.json').shape === 'out-and-back')
  );
});
describe.each(ids)('%s regenerated geometry', (id) => {
  it('has continuous forward joins, rideable corners and sufficiently dense samples', () => {
    const road = read(id, 'out/road.json') as RoadFile;
    const draft = compileDraft({
      source: parseSource(read(id, 'course.json')),
      road,
      hashes: { route: '', course: '' },
    });
    const game = adaptDraft(draft);
    expect(JSON.stringify(game.geometry)).toBe(JSON.stringify(read(id, 'out/game.json').geometry));
    const c = buildCompiledCourse(id, game, road);
    const track = c.build(c.course.laps);
    expect(geometryQuality(track, game.geometry).issues).toEqual([]);
    if (game.kind === 'criterium')
      for (const piece of game.geometry!.pieces) {
        const turn = Math.abs(piece.curvature * piece.length);
        if (turn < 1e-8 || turn >= (170 * Math.PI) / 180) continue;
        const cut = (1 - Math.cos(turn / 2)) / Math.abs(piece.curvature);
        expect(cut).toBeLessThanOrEqual(track.roadWidth / 2 + 1e-8);
        expect(1 / Math.abs(piece.curvature)).toBeGreaterThanOrEqual(4.5 - 1e-8);
      }
    for (let i = 1; i < track.samples.length; i++)
      expect(Math.abs(track.samples[i]!.heading - track.samples[i - 1]!.heading)).toBeLessThan(
        Math.PI,
      );
  });
});

it('runs the all-course geometry gate in both ordinary and release checks', () => {
  const scripts = JSON.parse(
    readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
  ).scripts;
  for (const name of ['check', 'verify', 'test:courses'])
    expect(scripts[name]).toContain('npm run check:geometry');
});
