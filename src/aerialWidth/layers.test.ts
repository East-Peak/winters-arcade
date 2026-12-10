import { expect, it } from 'vitest';
import { resolveLayers, findFeatures } from './layers';
const a = {
  startM: 0,
  endM: 20,
  widthM: 12,
  offsetM: 1,
  confidence: 0.7,
  source: 'aerial' as const,
};
it('splits sub-sample owner corrections precisely, preserving explicit unknown', () => {
  const owner = { ...a, startM: 7, endM: 8, widthM: null, offsetM: null, source: 'owner' as const };
  const rows = resolveLayers([a], [], [owner], 20);
  expect(rows.map((s) => [s.startM, s.endM, s.widthM, s.source])).toEqual([
    [0, 7, 12, 'aerial'],
    [7, 8, null, 'owner'],
    [8, 20, 12, 'aerial'],
  ]);
});
it('reference fills unknown without widening boundaries or adding metadata', () => {
  const r = {
    ...a,
    startM: 2,
    endM: 18,
    widthM: 9,
    offsetM: null,
    source: 'reference-lap' as const,
  };
  const result = resolveLayers([{ ...a, widthM: null }], [r], [], 20);
  expect(result.map((r) => [r.startM, r.endM, r.widthM])).toEqual([
    [0, 2, null],
    [2, 18, 9],
    [18, 20, null],
  ]);
});
it('rejects overlapping, out-of-range, nonfinite and mislabelled corrections', () => {
  const o = { ...a, source: 'owner' as const };
  for (const rows of [[o, o], [{ ...o, widthM: NaN }], [{ ...o, endM: 21 }], [a]])
    expect(() => resolveLayers([a], [], rows, 20)).toThrow();
});
it('retains a one-sample pinch and a median/occlusion candidate', () => {
  const s = Array.from({ length: 17 }, (_, i) => ({
    s: i * 5,
    widthM: i === 8 ? 6 : 12,
    reason: 'supported-edges',
  }));
  expect(findFeatures(s).some((f) => f.atM === 40 && f.kind === 'pinch-candidate')).toBe(true);
  expect(findFeatures([{ s: 0, widthM: null, reason: 'island-or-occlusion' }])[0]!.kind).toBe(
    'island-or-occlusion',
  );
});
it('withholds isolated spectral edges from resolved evidence but retains raw short pinches', async () => {
  const { qualify } = await import('./layers');
  const samples = [0, 5, 10, 15, 20, 25, 30].map((s) => ({
    s,
    widthM: s === 15 ? 6 : 12,
    offsetM: 0,
    leftM: s === 15 ? -3 : -6,
    rightM: s === 15 ? 3 : 6,
    confidence: 0.55,
    source: 'aerial' as const,
    reason: 'supported-edges',
    vegetationShare: 0,
    shadowShare: 0,
  }));
  const known = qualify(samples, 35);
  expect(known[3]!.widthM).toBeNull();
  expect(samples[3]!.widthM).toBe(6);
  expect(known[1]!.widthM).toBe(12);
  expect(known[1]!.confidence).toBeGreaterThan(samples[1]!.confidence);
});
it('includes support at the exact 1.2 m tolerance despite binary rounding', async () => {
  const { qualify } = await import('./layers');
  const a = {
    s: 0,
    widthM: 8.2,
    offsetM: 0,
    leftM: -4.1,
    rightM: 4.1,
    confidence: 0.55,
    source: 'aerial' as const,
    reason: 'supported-edges',
    vegetationShare: 0,
    shadowShare: 0,
  };
  expect(qualify([a, { ...a, s: 5, offsetM: 1.2, leftM: -2.9, rightM: 5.3 }], 10)[0]!.widthM).toBe(
    8.2,
  );
});
