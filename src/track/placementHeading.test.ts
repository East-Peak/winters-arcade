import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildCompiledCourse } from './courses/compiled';
import { sampleAt, toWorld } from './query';
import { wrapAngle } from './geometry';

const read = (id: string, file: string) =>
  JSON.parse(readFileSync(`courses-src/${id}/out/${file}.json`, 'utf8'));
const trackOf = (id: string) => {
  const compiled = buildCompiledCourse(id, read(id, 'game'), read(id, 'road'));
  return compiled.build(3);
};

describe.each([
  ['winters-criterium', 800, 850],
  ['cats-hill-classic', 1310, 1350],
] as const)('%s drawn placement', (id, start, end) => {
  const track = trackOf(id);
  it.each([-3.5, -2, 0, 2, 3.5])('advances without spinning or reversing at d=%s', (d) => {
    for (let s = start; s < end; s += 0.5) {
      const a = toWorld(track, s, d);
      const b = toWorld(track, s + 0.5, d);
      // scene.seat assigns yaw = -heading; FarPack uses that same actor matrix.
      expect(Math.abs(wrapAngle(b.heading - a.heading)), `yaw at ${s}`).toBeLessThan(
        (12.5 * Math.PI) / 180,
      );
      const c = sampleAt(track, s);
      const next = sampleAt(track, s + 0.5);
      expect(
        (b.x - a.x) * (next.x - c.x) + (b.z - a.z) * (next.z - c.z),
        `forward progress at ${s}`,
      ).toBeGreaterThan(0);
    }
  });
});

it('interpolates every compiled course heading along the short arc, including lap wraps', () => {
  for (const id of readdirSync('courses-src')) {
    if (!existsSync(`courses-src/${id}/out/game.json`)) continue;
    const game = read(id, 'game');
    if (!game.geometry) continue;
    const c = buildCompiledCourse(id, game, read(id, 'road'));
    const track = c.build(c.course.laps);
    const before = JSON.stringify(track);
    for (let i = 0; i < track.samples.length - 1; i++) {
      const a = track.samples[i]!;
      const b = track.samples[i + 1]!;
      const expected = a.heading + wrapAngle(b.heading - a.heading) / 2;
      const actual = toWorld(track, a.s + track.step / 2, 0);
      expect(Math.abs(wrapAngle(actual.heading - expected)), `${id} s=${a.s}`).toBeLessThan(1e-8);
    }
    if (track.course.loop) {
      for (const lap of [1, 2, 3]) {
        const a = toWorld(track, lap * track.length - 0.25, 0);
        const b = toWorld(track, lap * track.length + 0.25, 0);
        expect(Math.abs(wrapAngle(b.heading - a.heading)), `${id} lap ${lap}`).toBeLessThan(0.25);
      }
    }
    expect(JSON.stringify(track)).toBe(before);
  }
});
