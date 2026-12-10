import { expect, it } from 'vitest';
import { Mesh, Color } from 'three';
import { compileShape } from '../test/courseShapes';
import { buildRoad } from './roadMesh';
import { PALETTE } from './palette';
it.each(['criterium', 'out-and-back'] as const)(
  'paints center lines only on open roads: %s',
  (shape) => {
    const { track } = compileShape(shape);
    const road = buildRoad(track, []),
      yellow = new Color(PALETTE.yellowLine);
    let count = 0;
    road.traverse((p) => {
      if (p instanceof Mesh) {
        const c = p.geometry.getAttribute('color');
        for (let i = 0; i < c.count; i++)
          if (
            Math.abs(c.getX(i) - yellow.r) < 0.001 &&
            Math.abs(c.getY(i) - yellow.g) < 0.001 &&
            Math.abs(c.getZ(i) - yellow.b) < 0.001
          )
            count++;
        p.geometry.dispose();
      }
    });
    expect(count > 0).toBe(shape !== 'criterium');
  },
);
