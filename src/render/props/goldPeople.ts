import { BufferGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildFigure, lookOf, PERSON_SCALE, POSES } from '../personBody';
import { MOTION_WAVE } from '../reaction';
import { withTurns } from './motionKit';
import { PropBuilder, slab, tube } from './propKit';
import type { Vec3 } from '../meshBuilder';

export type GoldRole = 'pan' | 'pick' | 'dress' | 'crouch';
const cache = new Map<string, BufferGeometry>();
export const GOLD = 0xffc83d;
export function goldPan(b: PropBuilder, x: number, y: number, z: number, radius = 0.36) {
  b.cone([x, y, z], radius * 0.8, radius, 0.07, 10, 0x44494b);
  b.cone([x, y + 0.071, z], radius * 0.85, radius * 0.85, 0.01, 10, 0xffdf57);
  for (const [dx, dz] of [
    [-0.07, 0.02],
    [0.08, 0.06],
    [0, -0.09],
  ])
    b.cone([x + dx!, y + 0.085, z + dz!], 0.055, 0.025, 0.055, 5, GOLD);
}
/** Costume and hand-held props share the body's indexed figure and motion range. */
export function goldFigure(role: GoldRole, far = false): BufferGeometry {
  const key = `${role}/${far}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const crouch = role === 'crouch',
    dress = role === 'dress',
    pick = role === 'pick';
  const pose = pick
    ? POSES.cheering
    : {
        ...POSES.standing,
        pitch: crouch ? -0.45 : 0.03,
        drop: crouch ? 0.4 : 0.02,
        arms: [
          { rel: [-0.02, -0.22, -0.42] as Vec3, hint: [-1, 0, 0] as Vec3 },
          { rel: [0.02, -0.22, -0.42] as Vec3, hint: [1, 0, 0] as Vec3 },
        ] as const,
      };
  const { cap: _cap, ...look } = lookOf(dress ? 2 : 0);
  void _cap;
  const body = buildFigure(
    pose,
    {
      ...look,
      jersey: dress ? 0x8b5774 : pick ? 0x247ed1 : 0xe43d2f,
      trousers: 0x574532,
      long: true,
      shoe: 0x352a24,
      glasses: 'none',
      sunglasses: false,
      hoodie: false,
    },
    // Chase-scale costumes carry the silhouette; keep their underlying bodies economical.
    { far: far || !dress },
  );
  const b = new PropBuilder(),
    h = body.joints.head;
  // Broad slouch brim and creased crown, or a pale bonnet framing the face.
  if (dress) {
    b.cone([h.x, h.y + 0.05, h.z + 0.035], 0.24, 0.2, 0.2, 8, 0xf2e4c8);
    tube(b, [-0.22, h.y - 0.05, h.z - 0.12], [0, h.y - 0.24, h.z - 0.17], 0.025, 0xf2e4c8);
    tube(b, [0.22, h.y - 0.05, h.z - 0.12], [0, h.y - 0.24, h.z - 0.17], 0.025, 0xf2e4c8);
    b.cone([0, 0.07, 0], 0.4, 0.19, h.y - 0.65, 10, 0x8b5774);
  } else {
    b.cone([h.x, h.y + 0.13, h.z], 0.48, 0.46, 0.045, 10, 0x82623c);
    b.cone([h.x, h.y + 0.16, h.z], 0.2, 0.14, 0.2, 7, 0x82623c);
    b.cone([h.x, h.y - 0.34, h.z - 0.19], 0.09, 0.23, 0.37, 7, 0x8b8982);
    const shoulders = body.joints.shoulders;
    for (const side of [-1, 1]) {
      const shoulder = shoulders[side < 0 ? 0 : 1];
      tube(
        b,
        [side * 0.12, shoulder!.y - 0.42, -0.18],
        [side * 0.13, shoulder!.y, -0.17],
        0.045,
        0x292c2b,
      );
    }
  }
  for (const foot of body.joints.feet)
    slab(
      b,
      [foot.x - 0.085, 0, foot.z - 0.13],
      [foot.x + 0.085, 0.19, foot.z + 0.1],
      0x352a24,
      true,
    );
  const fixed = b.buildBase();
  const tool = new PropBuilder();
  if (pick) {
    const hand = body.joints.hands[1];
    tube(tool, [hand.x, hand.y - 0.4, hand.z], [hand.x, hand.y + 0.45, hand.z], 0.035, 0x8a613a);
    tube(
      tool,
      [hand.x - 0.34, hand.y + 0.38, hand.z],
      [hand.x + 0.34, hand.y + 0.45, hand.z],
      0.045,
      0x555c60,
    );
  } else if (!dress) {
    const hands = body.joints.hands;
    goldPan(
      tool,
      (hands[0].x + hands[1].x) / 2,
      (hands[0].y + hands[1].y) / 2 - 0.04,
      (hands[0].z + hands[1].z) / 2,
    );
  }
  const held = tool.buildBase();
  for (const g of [fixed, held])
    g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
  const g = mergeGeometries([body.geometry, fixed, held])!;
  const count = body.geometry.getAttribute('position').count + fixed.getAttribute('position').count;
  const result =
    pick && !far
      ? withTurns(g, MOTION_WAVE, [
          {
            range: body.joints.arms[1],
            pivot: body.joints.shoulders[1],
            turn: new Vector3(0, 0, 0.35),
          },
          {
            range: [count, g.getAttribute('position').count],
            pivot: body.joints.shoulders[1],
            turn: new Vector3(0, 0, 0.35),
          },
        ])
      : g;
  cache.set(key, result);
  return result;
}
export function goldPerson(b: PropBuilder, role: GoldRole) {
  b.tag = 'people';
  b.placeFigure(
    () => goldFigure(role),
    PERSON_SCALE,
    () => goldFigure(role, true),
  );
}
