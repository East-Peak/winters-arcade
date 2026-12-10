import { expect, it } from 'vitest';
import { readAerialWidthEvidence } from './aerialWidthEvidence';
import type { WidthRoute } from './roadWidth';
const route: WidthRoute = {
  id: 'fixture',
  sha256: 'a'.repeat(64),
  frameSha256: 'b'.repeat(64),
  direction: 'forward',
  startAnchor: 'line',
  lengthM: 100,
};
// Same additive schema as all-courses/out/aerial-read-width.json; no observations imported.
const fixture = () => ({
  schema: 1,
  course: 'fixture',
  route,
  status: 'review-required',
  samples: [],
  candidates: [],
  features: [],
  reference: [],
  automaticStretches: [],
  stretches: [],
  dressing: [],
  resolved: [
    {
      startM: 0,
      endM: 25,
      widthM: 10,
      offsetM: null,
      confidence: 0.7,
      source: 'aerial-read',
      method: 'measured',
      crop: 'crop.png',
    },
    {
      startM: 25,
      endM: 50,
      widthM: null,
      offsetM: null,
      confidence: 0,
      source: 'owner',
      method: 'unknown',
      withhold: true,
    },
    { startM: 50, endM: 100, widthM: 9, offsetM: null, confidence: 0.5, source: 'reference-lap' },
  ],
});
it('accepts aerial-read review schema, preserving withheld cells, provenance and unknown offsets', () => {
  const f = fixture(),
    out = readAerialWidthEvidence(f, route);
  expect(out).toEqual(f);
  expect(out.resolved[1]!.widthM).toBeNull();
  expect(out.resolved[0]!.offsetM).toBeNull();
  expect('knots' in out).toBe(false);
});
it('rejects stale identities and malformed or overlapping cells', () => {
  expect(() => readAerialWidthEvidence(fixture(), { ...route, sha256: 'c'.repeat(64) })).toThrow(
    /route/,
  );
  const f = fixture();
  f.resolved[1]!.startM = 24;
  expect(() => readAerialWidthEvidence(f, route)).toThrow(/interval/);
});
