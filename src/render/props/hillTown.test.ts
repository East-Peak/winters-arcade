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
    expect(countColor(b, [0xa94c3d, 0xb6d1d7, 0xf0e4c9, 0x8d4334][v]!)).toBeGreaterThan(10);
    expect(b.triangleCount).toBeLessThan(1400);
  }
});
it('keeps every storefront paint and roof inside its planning envelope', async () => {
  const { HILL_TOWN_SIZES } = await import('./hillTownSizes');
  for (let v = 0; v < 12; v++) {
    const b = new PropBuilder();
    hillTownProps.find((p) => p.id === 'hillTownStore')!.build(b, v);
    expect(boundsOf(b).max.y).toBeLessThanOrEqual(HILL_TOWN_SIZES.hillTownStore![1]);
  }
});
it('keeps costume barrier variants within the reserved footprint at both LODs', () => {
  for (const variant of [1, 2, 3]) {
    const b = new PropBuilder();
    hillTownProps.find((p) => p.id === 'hillTownBarrier')!.build(b, variant);
    const bounds = boundsOf(b);
    expect(Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z))).toBeLessThanOrEqual(1.25);
    expect(Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x))).toBeLessThanOrEqual(2.5);
  }
});
it('keeps the waving pickaxe in the panel footprint throughout its motion', async () => {
  const { goldFigure } = await import('./goldPeople');
  const { posedAt } = await import('./motionKit');
  const { PERSON_SCALE } = await import('../personBody');
  for (const weight of [0, 0.5, 1]) {
    const positions = posedAt(goldFigure('pick'), weight);
    for (let i = 0; i < positions.length; i += 3) {
      expect(Math.abs(positions[i]! * PERSON_SCALE)).toBeLessThan(2.5);
      expect(Math.abs(-positions[i + 2]! * PERSON_SCALE - 0.55)).toBeLessThan(1.25);
    }
  }
});
