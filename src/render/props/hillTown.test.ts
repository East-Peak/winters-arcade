import { expect, it } from 'vitest';
import { hillTownProps } from './hillTown';
import { describeProps, boundsOf, countColor } from './propHarness';
import { PropBuilder } from './propKit';
describeProps('hill town', hillTownProps);
it('keeps balcony, posts and false fronts inside a two-story envelope in all four paints', () => {
  for (let v = 0; v < 4; v++) {
    const b = new PropBuilder();
    hillTownProps.find((p) => p.id === 'hillTownStore')!.build(b, v);
    expect(boundsOf(b).max.y).toBeGreaterThan(7);
    expect(boundsOf(b).max.z).toBeCloseTo(5, 1);
    expect(countColor(b, [0xa95743, 0xf0e4c9, 0xc49a55, 0x879b7a][v]!)).toBeGreaterThan(10);
    expect(b.triangleCount).toBeLessThan(350);
  }
});
