import { expect, it } from 'vitest';
import { loadTrack } from '../track/courses';
import { toWorld } from '../track/query';
import type { StreetBox } from './urbanPlan';
import { reserveStreet, sidewalkContains } from './streetOccupancy';

const box = (x: number, z: number, yaw = 0): StreetBox => ({
  prop: 'rack',
  x,
  z,
  y: 0,
  s: 0,
  lateral: 6,
  yaw,
  hx: 1,
  hz: 0.9,
});
it('reserves rotated footprints with 15 cm clearance, skipping occupied candidates', () => {
  const occupied = [box(0, 0)];
  expect(reserveStreet(box(2.1, 0), occupied)).toBe(false);
  expect(reserveStreet(box(2.2, 0), occupied)).toBe(true);
  expect(occupied).toHaveLength(2);
  expect(reserveStreet(box(4.2, 0, Math.PI / 4), occupied)).toBe(false);
});
it('requires the whole footprint on the apron, including road and outer edges', () => {
  const track = loadTrack('slice');
  const p = toWorld(track, 100, 6);
  const yaw = Math.atan2(-Math.cos(p.heading), -Math.sin(p.heading));
  const at = (lateral: number) => ({
    ...box(p.x, p.z, yaw),
    ...toWorld(track, 100, lateral),
    s: 100,
    lateral,
  });
  expect(sidewalkContains(track, at(6))).toBe(true);
  expect(sidewalkContains(track, at(3.8))).toBe(false);
  expect(sidewalkContains(track, at(7.8))).toBe(false);
  expect(sidewalkContains(track, { ...at(6), hz: 3 })).toBe(false);
});
