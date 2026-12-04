import { type BufferGeometry, Vector3 } from 'three';
import { Lump } from '../lump';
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

/** How a cow holds its head: up, looking about, or down on the grass. */
export type CattlePose = 'standing' | 'grazing';

/** The height of a cow's back, metres: its head is above this standing, below it grazing. */
export const BACK_LINE = 1.4;

/** The neck's pivot, in the cow's facing-z frame: the head and the neck's front swing about it. */
const NECK = new Vector3(0, 1.2, 0.65);
const TURN = 1.0;

type V3 = [number, number, number];

/**
 * One station of the barrel, along x (forward): the back's height, and the half height and half width of
 * the round body there. A pole (radius 0) closes each end.
 */
const BARREL: readonly [x: number, top: number, ry: number, rz: number][] = [
  [-0.93, 1.3, 0, 0],
  [-0.88, 1.3, 0.2, 0.18],
  [-0.7, 1.38, 0.38, 0.36],
  [-0.3, 1.34, 0.4, 0.4],
  [0.1, 1.36, 0.41, 0.4],
  [0.45, BACK_LINE, 0.4, 0.36],
  [0.72, 1.36, 0.3, 0.28],
  [0.82, 1.2, 0, 0],
];

function build(id: CattleId, near: boolean, pose: CattlePose): Lump {
  const lump = new Lump();
  const { body, face, belly } = COATS[id];
  const sides = near ? 9 : 6;
  const lat = near ? 3 : 2;
  const leg = near ? 6 : 4;
  // The barrel: a round body, the back's line rising to the withers and the hips, a belly clear of the grass.
  lump.loft(
    BARREL.map(([x, top, ry, rz]) => ({
      c: [x, top - ry, 0] as V3,
      u: [0, ry, 0] as V3,
      v: [0, 0, rz] as V3,
      color: body,
    })),
    near ? 9 : 6,
  );
  // The paler belly under the barrel.
  blob(lump, [-0.1, 0.62, 0], [0.55, 0.14, 0.27], belly, sides, 2);
  // The neck, thick at the shoulder, and the head: a skull, a muzzle and (near) two ears. Up, the head is
  // carried above the back; grazing, the neck drops and the muzzle is by the grass.
  const up = pose === 'standing';
  const neck: V3[] = up
    ? [
        [0.62, 1.22, 0],
        [0.92, 1.4, 0],
        [1.1, 1.46, 0],
      ]
    : [
        [0.62, 1.2, 0],
        [0.98, 0.98, 0],
        [1.2, 0.7, 0],
      ];
  stick(lump, neck[0]!, neck[1]!, 0.22, body, sides);
  stick(lump, neck[1]!, neck[2]!, 0.16, body, sides);
  const skull: V3 = up ? [1.26, 1.42, 0] : [1.32, 0.52, 0];
  const nose: V3 = up ? [1.45, 1.3, 0] : [1.42, 0.2, 0];
  blob(lump, skull, up ? [0.21, 0.14, 0.125] : [0.15, 0.22, 0.125], face, sides, lat);
  blob(lump, nose, [0.11, 0.09, 0.1], face, sides, lat);
  blob(lump, [nose[0] + 0.06, nose[1] - 0.01, 0], [0.04, 0.06, 0.07], NOSE, 6, 2);
  if (near) {
    for (const z of [-1, 1] as const) {
      // Ears out to the sides, a little back from the eyes.
      blob(
        lump,
        [skull[0] - 0.1, skull[1] + (up ? 0.1 : 0.12), z * 0.2],
        [0.05, 0.035, 0.1],
        face,
        6,
        2,
      );
      blob(
        lump,
        [skull[0] + 0.08, skull[1] + (up ? 0.04 : 0.1), z * 0.1],
        [0.025, 0.025, 0.025],
        0x111111,
        5,
        2,
      );
    }
  }
  // Four legs set under the body: the fore legs straight down from the shoulder with a knee, the hind legs
  // angled back to the hock and down; the hooves small and dark.
  for (const z of [-0.2, 0.2]) {
    stick(lump, [0.5, 0.95, z], [0.53, 0.5, z], 0.105, body, leg);
    stick(lump, [0.53, 0.5, z], [0.5, near ? 0.1 : 0, z], 0.065, body, leg);
    if (near) blob(lump, [0.5, 0.05, z], [0.085, 0.065, 0.075], HOOF, 6, 2);
    stick(lump, [-0.7, 1.0, z], [-0.84, 0.5, z], 0.125, body, leg);
    stick(lump, [-0.84, 0.5, z], [-0.74, near ? 0.1 : 0, z], 0.065, body, leg);
    if (near) blob(lump, [-0.73, 0.05, z], [0.085, 0.065, 0.075], HOOF, 6, 2);
  }
  // The tail hangs from the rump.
  stick(lump, [-0.92, 1.28, 0], [-0.98, 0.7, 0], 0.03, body, 4);
  if (near) blob(lump, [-0.98, 0.62, 0], [0.05, 0.1, 0.05], HOOF, 6, 2);
  return lump;
}

const smooth01 = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** A cow of coat `id` and `pose`: the near model's head turns (motion kind 3), the far one's is still. */
export function cattleLump(
  id: CattleId,
  near: boolean,
  pose: CattlePose = 'standing',
): { build(): BufferGeometry } {
  const lump = facingZ(build(id, near, pose));
  return {
    build: () => {
      const g = lump.build();
      if (!near) return g;
      return withMotion(g, 3, (v) => {
        // The neck bends from its base; the head and muzzle swing furthest.
        const w = smooth01((v.z - 0.7) / 0.4);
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
