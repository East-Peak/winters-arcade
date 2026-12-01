import { describe, expect, it } from 'vitest';
import {
  awning,
  brickStorefront,
  lampPost,
  planter,
  roundedCornerBlock,
  schoolBuilding,
  startGantry,
  townProps,
} from './townBlocks';
import { boundsOf, countColor, describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP } from './propPalette';

describeProps('town', townProps);

const positions = (b: PropBuilder): [number, number, number][] => {
  const p = b.build().getAttribute('position');
  return Array.from({ length: p.count }, (_, i): [number, number, number] => [
    p.getX(i),
    p.getY(i),
    p.getZ(i),
  ]);
};

describe('brick storefront block', () => {
  it('is two stories of red-brown with arched windows and a cornice', () => {
    const b = new PropBuilder();
    brickStorefront(b);
    const box = boundsOf(b);
    expect(box.max.y).toBeGreaterThan(8.5);
    expect(box.max.y).toBeLessThan(10);
    expect(countColor(b, PROP.brick)).toBeGreaterThan(30);
    // five-triangle arched panes: more glass vertices than flat rectangles would give
    expect(countColor(b, PROP.glass)).toBeGreaterThanOrEqual(4 * 15);
    expect(countColor(b, PROP.trim)).toBeGreaterThan(0);
  });

  it('has striped awnings over the shop fronts', () => {
    const b = new PropBuilder();
    brickStorefront(b);
    expect(countColor(b, PROP.awningRed)).toBeGreaterThan(0);
    expect(countColor(b, PROP.awningCream)).toBeGreaterThan(0);
  });
});

describe('flat roofs', () => {
  it('both blocks have a dark roof inside the cornice, not a bare cream slab', () => {
    for (const build of [brickStorefront, roundedCornerBlock]) {
      const b = new PropBuilder();
      build(b);
      expect(countColor(b, PROP.roofGray)).toBeGreaterThan(0);
    }
  });
});

describe('rounded-corner block', () => {
  it('is tan and rounds off its front corner', () => {
    const b = new PropBuilder();
    roundedCornerBlock(b);
    expect(countColor(b, PROP.tan)).toBeGreaterThan(30);
    const box = boundsOf(b);
    const corner = positions(b).filter(
      ([x, y, z]) => x > box.max.x - 0.5 && z > box.max.z - 0.5 && y > 1,
    );
    expect(corner.length).toBe(0);
  });
});

describe('awning', () => {
  it('is plain stripes of two colors, eighteen triangles', () => {
    const b = new PropBuilder();
    awning(b, 4, PROP.awningGreen, PROP.awningCream);
    expect(b.triangleCount).toBe(18);
    expect(countColor(b, PROP.awningGreen)).toBeGreaterThan(0);
    expect(countColor(b, PROP.awningCream)).toBeGreaterThan(0);
    expect(b.build().getAttribute('uv')).toBeUndefined();
  });
});

describe('lamp post and planter', () => {
  it('a lamp post is black and about four meters tall', () => {
    const b = new PropBuilder();
    lampPost(b);
    expect(boundsOf(b).max.y).toBeGreaterThan(3.6);
    expect(boundsOf(b).max.y).toBeLessThan(4.6);
    expect(countColor(b, PROP.lampBlack)).toBeGreaterThan(20);
  });

  it('a planter holds a green shrub in a clay box', () => {
    const b = new PropBuilder();
    planter(b);
    expect(countColor(b, PROP.planterClay)).toBeGreaterThan(0);
    expect(countColor(b, PROP.leaf)).toBeGreaterThan(0);
  });
});

describe('school building', () => {
  const b = new PropBuilder();
  schoolBuilding(b);
  const box = boundsOf(b);
  const pos = positions(b);

  it('is one story and long, with a covered walk', () => {
    expect(box.max.x - box.min.x).toBeGreaterThan(28);
    // The walls and roof stay under 6.5 m; only the flagpole stands taller.
    const roof = pos.filter(([x, , z]) => Math.abs(x) < 16 && z < 8 && z > -6);
    expect(Math.max(...roof.map(([, y]) => y))).toBeLessThan(6.5);
  });

  it('has light walls and a long row of windows, so it reads as a school, not a shed', () => {
    expect(countColor(b, PROP.barnWhite)).toBeGreaterThan(20);
    expect(countColor(b, PROP.glass)).toBeGreaterThanOrEqual(8 * 6);
  });

  it('flies a flag on a pole 8 m or more high, and has a paved yard in front, toward the road', () => {
    expect(box.max.y).toBeGreaterThan(8);
    expect(countColor(b, PROP.concrete)).toBeGreaterThan(0);
    const yard = pos.filter(([, y, z]) => y < 0.2 && z > 8);
    expect(yard.length).toBeGreaterThan(3);
    expect(box.max.z).toBeGreaterThan(13);
  });
});

describe('start gantry', () => {
  it('clears a 7 m road with 5 m of headroom and carries a blank board', () => {
    const b = new PropBuilder();
    startGantry(b);
    for (const [x, y] of positions(b)) {
      if (Math.abs(x) < 3.5) expect(y).toBeGreaterThanOrEqual(5);
    }
    expect(boundsOf(b).max.x).toBeGreaterThan(4);
    expect(countColor(b, PROP.signWhite)).toBeGreaterThan(0);
  });
});
