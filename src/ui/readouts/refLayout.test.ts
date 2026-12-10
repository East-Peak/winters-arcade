import { expect, it } from 'vitest';
import { refLayout } from './refLayout';
it.each([
  [320, 116],
  [844, 62],
])('keeps the 28px phone eye inside the top bar at %s', (right, bottom) => {
  expect(refLayout(right!, true, bottom!)).toEqual({
    left: right! - 36,
    top: bottom! - 32,
    width: 28,
    height: 28,
  });
});
it('places the desktop eye beside the moto origin', () => {
  expect(refLayout(1383, false, 157)).toEqual({ left: 64, top: -12, width: 24, height: 24 });
});
