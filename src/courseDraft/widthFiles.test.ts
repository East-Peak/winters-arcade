import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadWidthTrack, verifyWidthRoute, verifyWidthInputs } from './widthFiles';
import type { WidthSource } from './roadWidth';
import { roadWidthAt } from '../track/roadWidth';
const dir = new URL('../../courses-src/cats-hill-classic/', import.meta.url);
const source = JSON.parse(readFileSync(new URL('width.json', dir), 'utf8')) as WidthSource;
const bytes = readFileSync(new URL('route.gpx', dir));
const frame = JSON.parse(readFileSync(new URL('course.json', dir), 'utf8'));
it('verifies route bytes and the start/direction/units frame independently of claimed hashes', () => {
  expect(verifyWidthRoute(source, bytes, frame)).toEqual(source.route);
  expect(() => verifyWidthRoute(source, Buffer.from('changed route'), frame)).toThrow(/route/);
  expect(() => verifyWidthRoute(source, bytes, { ...frame, units: 'meters' })).toThrow(/frame/);
});
it('loads the opted-in inspection track from real course files without changing normal registry', () => {
  const track = loadWidthTrack(dir, 3);
  expect(track.widthProfile).toBeDefined();
  expect(roadWidthAt(track, 0).width).toBe(10);
  expect(track.course.laps).toBe(3);
});

it('rejects stale compiled mapping when course sections change without moving the route', () => {
  const game = JSON.parse(readFileSync(new URL('out/game.json', dir), 'utf8'));
  const courseBytes = readFileSync(new URL('course.json', dir));
  expect(() => verifyWidthInputs(game.inputs, bytes, courseBytes)).not.toThrow();
  expect(() =>
    verifyWidthInputs(game.inputs, bytes, Buffer.from(JSON.stringify({ ...frame, sections: [] }))),
  ).toThrow(/compiled course/);
  expect(() => verifyWidthInputs(game.inputs, Buffer.from('changed'), courseBytes)).toThrow(
    /compiled route/,
  );
});
