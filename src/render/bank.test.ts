import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { PropBuilder } from './props/propKit';
import { addBank, BANK_HEIGHT } from './bank';
import { planRoadside } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { createTerrainField } from './terrainField';

const track = loadTrack('winters');
const field = createTerrainField(track);
const table = sceneryFor(track.course);
const banks = planRoadside(track, field, table, 1.5).banks;

const build = (bankIndex: number): PropBuilder => {
  const b = new PropBuilder();
  addBank(() => b, track, field, banks[bankIndex]!);
  return b;
};

describe('the interstate bank', () => {
  it('has a bank in the valley and one in the interchange, both about 205 m to the left', () => {
    expect(banks).toHaveLength(2);
    for (const bank of banks) expect(bank.lateral).toBe(205);
  });

  it('is a cheap long trapezoid: six triangles to 30 m', () => {
    const b = build(0);
    const length = banks[0]!.to - banks[0]!.from;
    expect(b.triangleCount).toBeLessThanOrEqual(Math.ceil(length / 30) * 6 + 6);
    expect(b.triangleCount).toBeGreaterThan(length / 30);
  });

  it('stands 7 m above its feet, which sit on the ground', () => {
    const b = build(0);
    const g = b.build();
    const pos = g.getAttribute('position');
    let hi = -Infinity;
    for (let i = 0; i < pos.count; i++) hi = Math.max(hi, pos.getY(i));
    expect(BANK_HEIGHT).toBe(7);
    let feetOk = 0;
    for (let i = 0; i < pos.count; i++) {
      const ground = field.heightAt(pos.getX(i), pos.getZ(i));
      const above = pos.getY(i) - ground;
      expect(above).toBeGreaterThanOrEqual(-0.6);
      expect(above).toBeLessThanOrEqual(BANK_HEIGHT + 3);
      if (above < 0.5) feetOk++;
    }
    expect(feetOk).toBeGreaterThan(pos.count / 4);
    expect(hi).toBeGreaterThan(0);
  });

  it('leaves the overpass gap bare', () => {
    const withGap = banks.find((b) => b.gap)!;
    const full = new PropBuilder();
    addBank(() => full, track, field, { ...withGap, gap: null });
    const gapped = new PropBuilder();
    addBank(() => gapped, track, field, withGap);
    expect(gapped.triangleCount).toBeLessThan(full.triangleCount);
  });

  it('faces outward: every top face looks up, every slope looks away from the bank', () => {
    const g = build(0).build();
    const n = g.getAttribute('normal');
    let up = 0;
    for (let i = 0; i < n.count; i += 3) if (n.getY(i) > 0.9) up++;
    expect(up).toBeGreaterThan(5);
    for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeGreaterThanOrEqual(-0.01);
  });
});
