import { type BufferGeometry, Vector3 } from 'three';
import { blobRings, Lump } from '../lump';
import { blob, stick } from '../vehicleKit';
import { facingZ } from './farmKit';
import { withMotion } from './motionKit';

/*
 * Range cattle, smooth, in life metres, facing +z (a cow is 2.2 m nose to tail and 1.4 m at the back). Three
 * coats: black, red-brown, and a red-brown with a white face. Near, the head carries the motion of kind 3: it
 * turns to the cow's +x side, toward the rider, as he comes up (the placement turns +x toward the road).
 */

export const CATTLE = ['cattle:angus', 'cattle:red', 'cattle:hereford'] as const;
export type CattleId = (typeof CATTLE)[number];

const COATS: Readonly<Record<CattleId, { body: number; face: number; belly: number }>> = {
  'cattle:angus': { body: 0x2a2523, face: 0x2a2523, belly: 0x332d2a },
  'cattle:red': { body: 0x7b3d24, face: 0x7b3d24, belly: 0x8a4a2c },
  'cattle:hereford': { body: 0x9a4a26, face: 0xece4d2, belly: 0xece4d2 },
};
const HOOF = 0x1c1a19;
const NOSE = 0xb98f86;

/** The neck's pivot, in the cow's facing-z frame: the head and the neck's front swing about it. */
const NECK = new Vector3(0, 1.08, 0.65);
const TURN = 1.0;

function build(id: CattleId, near: boolean): Lump {
  const lump = new Lump();
  const { body, face, belly } = COATS[id];
  const sides = near ? 9 : 6;
  const lat = near ? 3 : 2;
  // The barrel, a long ellipsoid, with the belly paler; the hip and the shoulder rounded on it.
  lump.loft(blobRings([-0.12, 0.98, 0], [0.9, 0.42, 0.37], near ? 5 : 3, body), near ? 12 : 8);
  // The belly, lower and paler, tucked under the barrel.
  blob(lump, [-0.1, 0.74, 0], [0.7, 0.2, 0.31], belly, sides, 2);
  blob(lump, [-0.7, 1.05, 0], [0.34, 0.36, 0.34], body, sides, lat);
  blob(lump, [0.5, 1.1, 0], [0.34, 0.34, 0.33], body, sides, lat);
  // The neck, thick, rising to the head carried low.
  stick(lump, [0.5, 1.1, 0], [0.98, 1.02, 0], 0.2, body, sides);
  // The head: a long wedge of a skull, the muzzle, two ears.
  blob(lump, [1.14, 0.97, 0], [0.24, 0.18, 0.15], face, sides, lat);
  blob(lump, [1.34, 0.88, 0], [0.13, 0.11, 0.11], face, sides, lat);
  blob(lump, [1.44, 0.86, 0], [0.04, 0.06, 0.08], NOSE, 6, 2);
  if (near) {
    for (const z of [-1, 1] as const) {
      blob(lump, [1.02, 1.12, z * 0.2], [0.05, 0.03, 0.11], face, 6, 2);
      blob(lump, [1.17, 1.07, z * 0.1], [0.025, 0.025, 0.025], 0x111111, 5, 2);
    }
  }
  // Four legs, a hoof dark; the tail hangs from the rump.
  for (const [x, z] of [
    [0.5, 0.22],
    [0.5, -0.22],
    [-0.7, 0.22],
    [-0.7, -0.22],
  ] as const) {
    stick(lump, [x, 0.7, z], [x, 0.12, z], 0.1, body, near ? 6 : 4);
    stick(lump, [x, 0.14, z], [x, 0.0, z], 0.075, HOOF, near ? 6 : 4);
  }
  stick(lump, [-0.98, 1.18, 0], [-1.04, 0.5, 0], 0.03, body, 4);
  if (near) blob(lump, [-1.04, 0.42, 0], [0.05, 0.1, 0.05], HOOF, 6, 2);
  return lump;
}

const smooth01 = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** A cow of coat `id`: the near model's head turns (motion kind 3), the far one's is still. */
export function cattleLump(id: CattleId, near: boolean): { build(): BufferGeometry } {
  const lump = facingZ(build(id, near));
  return {
    build: () => {
      const g = lump.build();
      if (!near) return g;
      return withMotion(g, 3, (v) => {
        // The neck bends from its base; the head and muzzle swing furthest.
        const w = smooth01((v.z - 0.62) / 0.4);
        if (w <= 0) return null;
        const rel = v.clone().sub(NECK);
        const a = TURN * w;
        const turned = new Vector3(
          rel.x * Math.cos(a) + rel.z * Math.sin(a),
          rel.y,
          -rel.x * Math.sin(a) + rel.z * Math.cos(a),
        );
        return turned.sub(rel);
      });
    },
  };
}
