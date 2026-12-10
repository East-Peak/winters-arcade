import { expect, it } from 'vitest';
import { packDimensions, pinchDelay, SustainedPasses } from './widthStudy';
it('measures physical pack extent and nonoverlapping row width', () => {
  expect(
    packDimensions([
      { s: 10, d: -2 },
      { s: 10, d: 2 },
      { s: 5, d: 0 },
    ]),
  ).toEqual({ length: 7.3, width: 4.5, row: 2 });
});
it('uses entry-order back quartile and subtracts leader transit time', () => {
  expect(pinchDelay([1, 2, 3, 4], [4, 5, 6, 10])).toBe(3);
  expect(pinchDelay([1, 2, 3, 4], [4, 5, 6, null])).toBeNull();
});
it('counts only order changes sustained a second and records their location', () => {
  const passes = new SustainedPasses(2);
  passes.observe(0, [{ s: 1 }, { s: 0 }]);
  passes.observe(0.1, [{ s: 1 }, { s: 2 }]);
  passes.observe(0.5, [{ s: 3 }, { s: 2 }]);
  expect(passes.passes).toHaveLength(0);
  passes.observe(1, [{ s: 3 }, { s: 4 }]);
  passes.observe(2.1, [{ s: 4 }, { s: 5 }]);
  expect(passes.passes).toEqual([4]);
});

it('ignores order swaps after either rider finishes', () => {
  const passes = new SustainedPasses(2);
  passes.observe(0, [{ s: 1 }, { s: 0 }]);
  passes.observe(1, [{ s: 1, finishTime: 1 }, { s: 2 }]);
  passes.observe(3, [{ s: 2, finishTime: 1 }, { s: 3 }]);
  expect(passes.passes).toEqual([]);
});

it('interpolates the whole pack at a pinch crossing, not the nearest whole second', async () => {
  const { crossingPack } = await import('./widthStudy');
  const snapshot = crossingPack(
    10,
    [
      { s: 9, d: 0 },
      { s: 7, d: 1 },
    ],
    [
      { s: 11, d: 2 },
      { s: 9, d: 3 },
    ],
    0,
  );
  expect(snapshot).toEqual({ fraction: 0.5, length: 4.3, width: 1.5, row: 2 });
});

it('uses course-specific real-meter pinch and attack stations, keeping the Cats protocol', async () => {
  const { widthStudyProtocol } = await import('./widthStudy');
  expect(widthStudyProtocol('cats-hill-classic').pinches).toEqual([
    [196.47, 236.47],
    [513.45, 553.45],
    [975.31, 1015.31],
  ]);
  expect(widthStudyProtocol('oakland-grand-prix').pinches).toEqual([[450, 525]]);
  expect(widthStudyProtocol('nevada-city').pinches).toEqual([
    [400, 475],
    [1025, 1100],
    [1200, 1275],
  ]);
  expect(() => widthStudyProtocol('unsupported')).toThrow(/protocol/);
});
