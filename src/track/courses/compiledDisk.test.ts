import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { buildCompiledCourse } from './compiled';
import { validateCourse } from '../course';
import { buildTrack } from '../build';

const root = 'courses-src';
const ids = readdirSync(root).filter((id) =>
  ['game', 'road'].every((file) => existsSync(`${root}/${id}/out/${file}.json`)),
);
const read = (id: string, file: string) =>
  JSON.parse(readFileSync(`${root}/${id}/out/${file}.json`, 'utf8'));

it.each(ids)('builds real compiled output: %s', (id) => {
  const game = read(id, 'game');
  const road = read(id, 'road');
  const compiled = buildCompiledCourse(id, game, road);
  const track = compiled.build(compiled.course.laps);
  expect(track.length).toBeGreaterThan(0);
  expect(Number.isFinite(track.length)).toBe(true);
  expect(track.samples.length).toBeGreaterThan(1);
  expect(track.samples.every((s) => Object.values(s).every(Number.isFinite))).toBe(true);
  expect(track.realHeadings.every(Number.isFinite)).toBe(true);
  expect(() => validateCourse(track.course)).not.toThrow();
  for (const [i, sector] of track.course.sectors.entries()) {
    expect(sector.gameStart).toBe(i ? track.course.sectors[i - 1]!.gameEnd : 0);
    expect(sector.gameEnd).toBeGreaterThan(sector.gameStart);
    expect(sector.gameEnd).toBeLessThanOrEqual(track.length);
    expect(sector.realEndM).toBeGreaterThan(sector.realStartM);
  }
  // Exercise the base builder too; exact geometry may have a non-integral sample spacing.
  const base = buildTrack(road.points, { step: track.step, roadWidth: 7, course: compiled.course });
  expect(base.length).toBe(track.length);
  expect(base.samples.every((s) => Object.values(s).every(Number.isFinite))).toBe(true);
  expect(compiled.course.laps).toBe(
    game.kind === 'criterium' && game.shape !== 'out-and-back' ? 3 : 1,
  );
});
