import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { withRoadWidth, type WidthSource } from './roadWidth';
import { roadWidthAt } from '../track/roadWidth';
import { buildCompiledCourse, type CompiledGame } from '../track/courses/compiled';
import { realToGame } from './mapping';
import game from '../../courses-src/cats-hill-classic/out/game.json';
import road from '../../courses-src/cats-hill-classic/out/road.json';

const dir = new URL('../../courses-src/cats-hill-classic/', import.meta.url);
const source = () => JSON.parse(readFileSync(new URL('width.json', dir), 'utf8')) as WidthSource;
const sha = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const course = JSON.parse(readFileSync(new URL('course.json', dir), 'utf8'));
const identity = () => ({
  id: 'cats-hill-classic/route-v1',
  sha256: sha(readFileSync(new URL('route.gpx', dir))),
  frameSha256: sha(JSON.stringify([course.route, course.start, course.units])),
  direction: 'forward' as const,
  startAnchor: 'tait-start-line',
  lengthM: 1469,
});

it('binds Cats width estimates to the actual route and leaves registry tracks unchanged', () => {
  const base = buildCompiledCourse('cats-hill-classic', game as CompiledGame, road).build(3);
  const before = JSON.stringify(base);
  const profile = withRoadWidth(base, source(), identity());
  expect(JSON.stringify(base)).toBe(before);
  expect(base.widthProfile).toBeUndefined();
  for (const [real, width] of [
    [0, 10],
    [100, 10],
    [250, 9],
    [400, 10],
    [560, 7],
    [700, 7],
    [750, 7],
    [850, 10.5],
    [1100, 9],
    [1400, 10],
  ]) {
    expect(roadWidthAt(profile, realToGame(game.sectors, real!)).width).toBeCloseTo(width!, 10);
  }
  expect(source().knots.every((k) => k.basis === 'estimate' && k.confidence !== 'high')).toBe(true);
});

it('has one evidence-backed hill bottleneck and conservative symmetric edges', () => {
  const s = source();
  expect(s.knots.filter((k) => k.widthM === 7).map((k) => k.atM)).toEqual([
    533.45, 660, 735, 763.22,
  ]);
  expect(s.knots.every((k) => (k.offsetM ?? 0) === 0)).toBe(true);
  expect(s.knots.find((k) => k.atM === 660)?.confidence).toBe('low');
  expect(s.knots.find((k) => k.atM === 735)?.confidence).toBe('low');
});

it('uses explicit real corner anchors from the lap sheet, not its rounded game meters', () => {
  const positions = source().knots.map((k) => k.atM);
  for (const real of [216.47, 316.5, 533.45, 783.22, 995.31, 1320.19])
    expect(positions).toContain(real);
});
