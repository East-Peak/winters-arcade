import { describe, expect, it } from 'vitest';
import { BROKEN_BIKE_HEAD, BROKEN_BIKE_KIT, brokenBikeRider } from './brokenBike';
import { FRIEND_HEAD_SCALE, friendHead } from './friendHead';
import { DEFAULT_STYLE } from './look';
import { boundsOf, verticesOfColor } from './props/propHarness';
import { PropBuilder } from './props/propKit';
import { headLump, rigFor } from './riderRound';

const rig = rigFor(DEFAULT_STYLE);
const box = (g: { boundingBox: unknown; computeBoundingBox(): void }) => {
  g.computeBoundingBox();
  return g.boundingBox as {
    min: { x: number; y: number; z: number };
    max: { x: number; y: number; z: number };
  };
};
/** The friend head as hung (scale and lift), and the rider's bare head as hung, in torso-space meters. */
function heads() {
  const f = friendHead(rig);
  const own = box(f.lump.build());
  const bare = box(headLump({ jersey: 0, shorts: 0, helmet: 0 }, rig).build());
  return {
    friend: {
      w: (own.max.x - own.min.x) * f.scale,
      h: (own.max.y - own.min.y) * f.scale,
      chin: own.min.y * f.scale + f.lift,
      mid: ((own.max.z + own.min.z) / 2) * f.scale,
    },
    generic: {
      w: (bare.max.x - bare.min.x) * rig.head,
      h: (bare.max.y - bare.min.y) * rig.head,
      chin: bare.min.y * rig.head,
      mid: ((bare.max.z + bare.min.z) / 2) * rig.head,
    },
  };
}

describe("the broken-bike rider's friend head", () => {
  it("is a bobblehead: 1.6 to 1.8 times the rider's head in width and height", () => {
    const { friend, generic } = heads();
    for (const k of [friend.w / generic.w, friend.h / generic.h]) {
      expect(k).toBeGreaterThan(1.6);
      expect(k).toBeLessThan(1.8);
    }
    expect(FRIEND_HEAD_SCALE).toBeCloseTo(1.7, 6);
  });

  it("hangs on the same neck point: its chin is where the rider's is, so it sinks no deeper below the shoulders", () => {
    const { friend, generic } = heads();
    expect(Math.abs(friend.chin - generic.chin)).toBeLessThan(0.01);
    // Centred on the same front-back line, within a hand's width.
    expect(Math.abs(friend.mid - generic.mid)).toBeLessThan(0.06);
  });

  it('is up to about 500 triangles, flat colors only', () => {
    const g = friendHead(rig).lump.build();
    expect(g.getIndex()!.count / 3).toBeLessThanOrEqual(680);
    expect(g.getAttribute('uv')).toBeUndefined();
  });

  it('builds the three variants of the rider, the photo head the default on this branch', () => {
    expect(BROKEN_BIKE_HEAD).toBe('photo');
    for (const head of ['generic', 'friend', 'photo'] as const) {
      const b = new PropBuilder();
      brokenBikeRider(b, head);
      expect(b.triangleCount, head).toBeGreaterThan(900);
      expect(b.triangleCount, head).toBeLessThanOrEqual(5500);
    }
  });

  it('takes the helmet off: it lies on the ground about half a metre from his feet, away from the road', () => {
    const own = new PropBuilder();
    brokenBikeRider(own, 'friend');
    const helmet = verticesOfColor(own, BROKEN_BIKE_KIT.cap).map((i) => {
      const p = own.build().getAttribute('position');
      return { x: p.getX(i), y: p.getY(i) };
    });
    expect(helmet.length).toBeGreaterThan(20);
    // On the ground, on the far side from the road (+x), not on his head.
    expect(Math.max(...helmet.map((v) => v.y))).toBeLessThan(0.9);
    expect(Math.min(...helmet.map((v) => v.x))).toBeGreaterThan(0.2);
    const worn = new PropBuilder();
    brokenBikeRider(worn, 'generic');
    const up = verticesOfColor(worn, BROKEN_BIKE_KIT.cap);
    const pos = worn.build().getAttribute('position');
    expect(Math.min(...up.map((i) => pos.getY(i)))).toBeGreaterThan(2);
    expect(boundsOf(own).max.y).toBeGreaterThan(2);
  });
});
