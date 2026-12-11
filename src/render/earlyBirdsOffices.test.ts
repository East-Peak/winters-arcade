import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadWidthTrack } from '../courseDraft/widthFiles';
import { registerCourseLook, registerUrbanCorners } from './defaultLook';
import { planRoadside } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { createTerrainField } from './terrainField';
import { surfaceAt } from './terrainMesh';
import { roadClear, boxesOverlap } from './urbanPlan';

const read = (file: string) =>
  JSON.parse(readFileSync(`courses-src/early-birds/out/${file}.json`, 'utf8'));
const track = loadWidthTrack(new URL('../../courses-src/early-birds/', import.meta.url));
registerCourseLook(track.course.id, { ...read('look'), frontage: read('frontage') });
registerUrbanCorners(track.course.id, read('game').corners);
const field = createTerrainField(track);
const plan = planRoadside(track, field, sceneryFor(track.course), 1.5);
const offices = plan.placements.filter(
  (p) => p.building?.frontage === 'commercial/office-park' || p.prop === 'officeBlock',
);
const lots = plan.placements.filter((p) => offices.includes(p) || p.prop === 'officeParking');
const distance = (a: number, b: number) =>
  Math.min(Math.abs(a - b), track.length - Math.abs(a - b));

it('gives Early Birds offices one or two stories and bounded footprints', () => {
  expect(offices.length).toBeGreaterThan(20);
  for (const p of offices) {
    expect(p.building).toBeDefined();
    expect(p.building!.height).toBeGreaterThanOrEqual(5);
    expect(p.building!.height + 0.2).toBeLessThanOrEqual(9);
    expect(p.building!.width).toBeLessThanOrEqual(40);
    expect(p.building!.depth).toBeLessThanOrEqual(40);
  }
});
it('covers most 50-meter frontage lots on both sides, including every corner', () => {
  for (const side of [-1, 1]) {
    let covered = 0,
      total = 0;
    for (let s = 25; s < track.length; s += 50) {
      total++;
      if (lots.some((p) => Math.sign(p.lateral) === side && distance(p.s, s) <= 25)) covered++;
    }
    expect(covered / total).toBeGreaterThanOrEqual(0.85);
  }
  for (const corner of read('game').corners)
    expect(lots.some((p) => distance(p.s, corner.gameM) < 25)).toBe(true);
});
it('seats every office and parking footprint on a solid pad above the drawn terrain', () => {
  for (const p of lots) {
    expect(p.lotPad).toBeDefined();
    const pad = p.lotPad!;
    for (let x = -pad.width / 2; x <= pad.width / 2; x += 2)
      for (let z = -pad.depth / 2; z <= pad.depth / 2; z += 2) {
        const y = surfaceAt(
          field,
          p.x + x * Math.cos(p.yaw) + z * Math.sin(p.yaw),
          p.z - x * Math.sin(p.yaw) + z * Math.cos(p.yaw),
        );
        expect(p.y).toBeGreaterThanOrEqual(y);
        expect(p.y - pad.drop).toBeLessThanOrEqual(y);
      }
  }
});
it('keeps lots clear of the full road ribbon and each other', () => {
  const boxes = lots.map((p) => ({
    ...p,
    hx: p.building ? p.building.width / 2 + 0.02 : 15,
    hz: p.building ? p.building.depth / 2 + 0.02 : 4,
  }));
  for (const p of boxes) {
    expect(roadClear(track, p, 0.15)).toBe(true);
    for (const q of boxes) if (p !== q) expect(boxesOverlap(p, q)).toBe(false);
  }
});

it('keeps street trees and lamps along the campus frontage', () => {
  expect(plan.placements.filter((p) => p.prop === 'yardTree').length).toBeGreaterThanOrEqual(12);
  expect(plan.placements.filter((p) => p.prop === 'lampPost').length).toBeGreaterThanOrEqual(30);
});
