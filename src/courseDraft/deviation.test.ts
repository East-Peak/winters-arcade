import { expect, it } from 'vitest';
import { centerlineDeviation } from './deviation';

it('measures lateral distance to segments, independent of sample spacing or distance anchors', () => {
  expect(
    centerlineDeviation(
      [
        { x: 0, z: 0 },
        { x: 10, z: 0 },
      ],
      [
        { x: 0, z: 3 },
        { x: 4, z: 3 },
        { x: 10, z: 3 },
      ],
    ).measured,
  ).toBeCloseTo(3);
});
it('measures both directions and samples segment interiors', () => {
  const line = [
    { x: 0, z: 0 },
    { x: 10, z: 0 },
  ];
  const v = [
    { x: 0, z: 0 },
    { x: 5, z: 5 },
    { x: 10, z: 0 },
  ];
  expect(centerlineDeviation(line, v).measured).toBeCloseTo(5);
  expect(centerlineDeviation(v, line).upperBound).toBeCloseTo(5.05);
});
it('finds a distant segment and tolerates repeated vertices', () => {
  const a = [
    { x: 0, z: 0 },
    { x: 0, z: 0 },
    { x: 1, z: 0 },
  ];
  const b = [
    { x: 0, z: 100 },
    { x: 1, z: 100 },
  ];
  expect(centerlineDeviation(a, b).measured).toBeCloseTo(100);
});
