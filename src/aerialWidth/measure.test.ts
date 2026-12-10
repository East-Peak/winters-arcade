import { describe, expect, it } from 'vitest';
import { measure, intervals, resolveObservation, type Raster } from './measure';
const rgb = [110, 110, 110, 110];
const grass = [65, 120, 50, 220];
function road(width = 10, offset = 0, kind = ''): Raster {
  const size = 401,
    pixelM = 0.25,
    data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const along = (y - 200) * pixelM,
        lateral = (x - 200) * pixelM;
      const w = kind === 'pinch' && Math.abs(along) < 4 ? 6 : width;
      let c = Math.abs(lateral - offset) <= w / 2 ? rgb : grass;
      if (kind === 'shadow' && Math.abs(lateral) < 8) c = [15, 15, 15, 20];
      if (kind === 'canopy' && Math.abs(lateral) < 3) c = grass;
      if (kind === 'median' && Math.abs(lateral) < 1) c = grass;
      data.set(c, (y * size + x) * 4);
    }
  return { width: size, height: size, data, pixelM };
}
const at = (s = 0) => ({ s, x: 200, y: 200 + s / 0.25, nx: 1, ny: 0 });
describe('aerial cross sections', () => {
  it('measures known pavement and signed center offset without accepting vegetation', () => {
    const r = measure(road(12, 2), at());
    expect(r.widthM).toBeCloseTo(12, 0);
    expect(r.offsetM).toBeCloseTo(2, 0);
    expect(r.confidence).toBeGreaterThanOrEqual(0.5);
  });
  it.each(['shadow', 'canopy'])('withholds %s instead of inventing edges', (kind) => {
    expect(measure(road(10, 0, kind), at()).widthM).toBeNull();
  });
  it('finds a short pinch and retains it in intervals', () => {
    const r = road(12, 0, 'pinch');
    const samples = [-10, -5, 0, 5, 10].map((s) => measure(r, at(s)));
    expect(samples[2]!.widthM).toBeCloseTo(6, 0);
    expect(intervals(samples, 15).some((s) => s.widthM !== null && s.widthM < 7)).toBe(true);
  });
  it('flags a median; it must not report both carriageways as one usable road', () => {
    const r = measure(road(16, 0, 'median'), at());
    expect(r.widthM).toBeNull();
    expect(r.reason).toBe('island-or-occlusion');
  });
  it('is deterministic and rejects missing/outside pixels', () => {
    expect(measure(road(), at())).toEqual(measure(road(), at()));
    expect(measure(road(), { ...at(), x: 0 }).widthM).toBeNull();
  });
  it('owner corrections outrank aerial; reference fills only unknown aerial', () => {
    const a = { widthM: 12, offsetM: 1, confidence: 0.7, source: 'aerial' as const };
    const r = { ...a, widthM: 9, source: 'reference-lap' as const };
    const o = { ...a, widthM: 8, source: 'owner' as const };
    expect(resolveObservation(a, r, o)).toEqual(o);
    expect(resolveObservation(a, r)).toEqual(a);
    expect(resolveObservation({ ...a, widthM: null }, r)).toEqual(r);
  });
});
it('does not call a short bright parked object a curb', () => {
  const r = road(12);
  for (let y = 193; y <= 207; y++)
    for (let x = 208; x <= 224; x++) r.data.set([220, 220, 220, 210], (y * r.width + x) * 4);
  const s = measure(r, at());
  expect(s.widthM === null || s.widthM >= 11).toBe(true);
});
