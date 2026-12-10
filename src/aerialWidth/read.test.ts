import { describe, expect, it } from 'vitest';
import { mergeRead, readSummary, type WidthRow } from './read';
const row = (
  source: WidthRow['source'],
  startM: number,
  endM: number,
  widthM: number | null,
): WidthRow => ({
  source,
  startM,
  endM,
  widthM,
  offsetM: null,
  confidence: widthM === null ? 0 : 0.7,
});
describe('visual width evidence', () => {
  it('splits exact owner boundaries, including explicit unknown corrections', () => {
    const result = mergeRead(
      [row('aerial', 0, 100, 4)],
      [row('aerial-read', 0, 100, 10)],
      [row('reference-lap', 0, 100, 9)],
      [row('owner', 12.3, 18.7, null)],
      100,
    );
    expect(result.map((r) => [r.startM, r.endM, r.widthM, r.source])).toEqual([
      [0, 12.3, 10, 'aerial-read'],
      [12.3, 18.7, null, 'owner'],
      [18.7, 100, 10, 'aerial-read'],
    ]);
  });
  it('falls back to qualified automatic then reference, but respects a visual veto', () => {
    const result = mergeRead(
      [row('aerial', 0, 50, 8)],
      [{ ...row('aerial-read', 0, 25, null), withhold: true }, row('aerial-read', 25, 100, null)],
      [row('reference-lap', 0, 100, 9)],
      [],
      100,
    );
    expect(result.map((r) => [r.widthM, r.source])).toEqual([
      [null, 'aerial-read'],
      [8, 'aerial'],
      [9, 'reference-lap'],
    ]);
  });
  it('preserves evidence, is deterministic, and emits unknown for gaps', () => {
    const read = [
      { ...row('aerial-read', 25, 50, 6), method: 'inferred' as const, crop: 'crop.png' },
    ];
    const before = JSON.stringify(read);
    const result = mergeRead([], read, [], [], 100);
    expect(mergeRead([], read, [], [], 100)).toEqual(result);
    expect(JSON.stringify(read)).toBe(before);
    expect(result.map((r) => r.widthM)).toEqual([null, 6, null]);
    expect(result[1]?.crop).toBe('crop.png');
  });
  it('weights coverage and median by route length, never counts reference as measured', () => {
    const result = readSummary(
      [
        row('aerial', 0, 5, 3),
        { ...row('aerial-read', 5, 85, 10), method: 'measured' },
        { ...row('aerial-read', 85, 95, 8), method: 'inferred' },
        row('reference-lap', 95, 100, 9),
      ],
      100,
    );
    expect(result.coverage).toEqual({ measured: 85, inferred: 10, unknown: 5 });
    expect(result.medianWidthM).toBe(10);
    expect(result.minWidthM).toBe(3);
  });
  it('rejects overlapping, unsorted, non-finite, out-of-range or mislabeled evidence', () => {
    for (const bad of [
      [row('aerial-read', 0, 60, 8), row('aerial-read', 50, 70, 9)],
      [row('owner', 0, 25, 9)],
      [row('aerial-read', 0, 101, 8)],
      [row('aerial-read', 0, 25, NaN)],
    ])
      expect(() => mergeRead([], bad, [], [], 100)).toThrow();
    expect(() => mergeRead([], [], [], [], 0)).toThrow();
  });
});

it('pinch candidates use owner-resolved evidence and retain crop links', async () => {
  const { readPinches } = await import('./read');
  const visual = [
    { ...row('aerial-read', 0, 25, 5), crop: 'first.png' },
    { ...row('aerial-read', 25, 100, 10), crop: 'second.png' },
  ];
  const resolved = mergeRead([], visual, [], [row('owner', 0, 25, 10)], 100);
  expect(readPinches(resolved, 10).some((r) => r.widthM === 5)).toBe(false);
  expect(readPinches(visual, 10)[0]?.crop).toBe('first.png');
});
