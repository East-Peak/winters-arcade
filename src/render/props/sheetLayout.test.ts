import { describe, expect, it } from 'vitest';
import { bestRowWidth, packRows, ROAD_GAP, ROAD_WIDTH } from './sheetLayout';

const item = (id: string, w: number, d: number, h = 2) => ({ id, w, d, h });

describe('packRows', () => {
  it('starts a new row when the next item would overflow', () => {
    const layout = packRows([item('a', 10, 3), item('b', 10, 3), item('c', 10, 3)], 25);
    expect(layout.rows.length).toBe(2);
    expect(layout.items.filter((i) => i.z < 10).length).toBe(2);
  });

  it('never overlaps two items in a row', () => {
    const layout = packRows([item('a', 10, 3), item('b', 8, 5), item('c', 1, 1)], 100);
    const [a, b, c] = layout.items;
    expect(a && b && c).toBeTruthy();
    expect((b?.x ?? 0) - (b?.w ?? 0) / 2).toBeGreaterThan((a?.x ?? 0) + (a?.w ?? 0) / 2);
    expect((c?.x ?? 0) - 0.5).toBeGreaterThan((b?.x ?? 0) + (b?.w ?? 0) / 2);
  });

  it('leaves a 7 m road strip in front of every row', () => {
    const layout = packRows([item('a', 10, 3), item('b', 10, 6)], 12);
    const [r0, r1] = layout.rows;
    expect(r0 && r1).toBeTruthy();
    expect((r1?.back ?? 0) - (r0?.front ?? 0)).toBeGreaterThanOrEqual(ROAD_GAP + ROAD_WIDTH);
  });

  it('puts the deepest item in a row at the row, centering shallower ones on the same middle', () => {
    const layout = packRows([item('a', 4, 2), item('b', 4, 10)], 100);
    const [a, b] = layout.items;
    expect(a?.z).toBeCloseTo(b?.z ?? 0, 5);
  });
});

describe('bestRowWidth', () => {
  it('is at least the widest item', () => {
    const items = [item('a', 30, 3), item('b', 5, 3), item('c', 5, 3)];
    expect(bestRowWidth(items)).toBeGreaterThanOrEqual(30);
  });
});
