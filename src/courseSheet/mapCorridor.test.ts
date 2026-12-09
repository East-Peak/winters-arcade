import { expect, it } from 'vitest';
import { corridorBounds, corridorContains } from './mapCorridor';
it('selects crossing segments with both vertices outside the corridor', () => {
  expect(
    corridorContains(
      [
        [38, -122],
        [38, -121.99],
      ],
      30,
      [
        [
          [37.9, -121.995],
          [38.1, -121.995],
        ],
      ],
    ),
  ).toBe(true);
  expect(
    corridorContains(
      [
        [38, -122],
        [38, -121.99],
      ],
      30,
      [
        [
          [39, -121.995],
          [39.1, -121.995],
        ],
      ],
    ),
  ).toBe(false);
});
it('includes point members in relation proximity', () => {
  expect(
    corridorContains(
      [
        [38, -122],
        [38, -121.99],
      ],
      30,
      [[[38, -122]]],
    ),
  ).toBe(true);
});
it('uses the existing extractor envelope formula at the equator', () => {
  const pad = ((1000 / 6371000) * 180) / Math.PI;
  const b = corridorBounds(
    [
      [0, 0],
      [0, 0.01],
    ],
    1000,
  );
  expect(b[1]).toBeCloseTo(-0.005 - pad, 12);
  expect(b[3]).toBeCloseTo(0.005 + pad, 12);
  expect(b[0]).toBeLessThan(-pad);
  expect(b[2]).toBeGreaterThan(0.01 + pad);
});
