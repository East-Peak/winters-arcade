import { DoubleSide, Mesh, MeshLambertMaterial, Raycaster, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { createRider, type RiderActor } from './actors';
import { KITS } from './palette';
import { pedalPoint } from './legIk';
import { labDefaults, POSES, riderView } from '../riderlab/labState';
import { CRANK, GRIPS, HIP, BRACKET, SHIN, THIGH } from './riderRound';
import { poseRider } from './riderPose';
import { silhouette } from './silhouette';

const round = (kit = 1, player = false): RiderActor => createRider(kit, player, 'round');

function triangles(actor: RiderActor): number {
  let n = 0;
  actor.root.traverse((node) => {
    // Rider and bike only: the shadow blob and the wake strip are drawn with basic materials.
    if (!(node instanceof Mesh) || !(node.material instanceof MeshLambertMaterial)) return;
    const g = node.geometry;
    n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return n;
}

/** Position of an object in the lean group's space. */
function inLean(actor: RiderActor, object: Object3D): Vector3 {
  actor.root.updateMatrixWorld(true);
  return actor.lean.worldToLocal(object.getWorldPosition(new Vector3()));
}

describe('the round rider model: budget and shading', () => {
  it('rider plus bike is between 400 and 1,000 triangles, for every kit', () => {
    for (let kit = 0; kit < KITS.length; kit++) {
      const n = triangles(round(kit, kit === 0));
      expect(n).toBeGreaterThanOrEqual(400);
      expect(n).toBeLessThanOrEqual(1000);
    }
  });

  it('is smooth-shaded: no flat-shaded Lambert material, and normals are shared per vertex', () => {
    const actor = round();
    let lambert = 0;
    actor.root.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      if (node.material instanceof MeshLambertMaterial) {
        lambert++;
        expect(node.material.flatShading).toBe(false);
      }
      const g = node.geometry;
      if (node.material instanceof MeshLambertMaterial && g.index) {
        // Indexed: faces share vertices, so the normals are smooth rather than faceted.
        expect(g.index.count / 3).toBeGreaterThan(g.getAttribute('position').count / 3);
      }
    });
    expect(lambert).toBeGreaterThan(3);
  });

  it('wears the kit: jersey, shorts and helmet colors are in the vertex colors', () => {
    const kit = KITS[3]!;
    const found = new Set<string>();
    round(3).root.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const c = node.geometry.getAttribute('color');
      if (!c) return;
      for (let i = 0; i < c.count; i++) {
        found.add([c.getX(i), c.getY(i), c.getZ(i)].map((v) => v.toFixed(3)).join(','));
      }
    });
    const key = (hex: number): string => {
      const color = new MeshLambertMaterial({ color: hex }).color;
      return [color.r, color.g, color.b].map((v) => v.toFixed(3)).join(',');
    };
    expect(found.has(key(kit.jersey))).toBe(true);
    expect(found.has(key(kit.shorts))).toBe(true);
    expect(found.has(key(kit.helmet))).toBe(true);
  });
});

describe('the round rider model: what the game drives', () => {
  it('keeps the pivots body language drives', () => {
    const actor = round();
    expect(actor.legs).toHaveLength(2);
    for (const leg of actor.legs) {
      expect(leg.parent?.position.y).toBeCloseTo(HIP[0]);
      expect(leg.parent?.position.z).toBeCloseTo(HIP[1]);
    }
    expect(actor.torso.position.y).toBeCloseTo(1.04);
    expect(actor.torso.rotation.x).toBeCloseTo(-0.95);
    expect(actor.lean.scale.x).toBeCloseTo(1.3);
  });

  it('still carries the player marker, the shadow and a wake', () => {
    const player = round(0, true);
    expect(player.lean.getObjectByName('marker')).toBeDefined();
    expect(player.wake.visible).toBe(false);
    expect(round(1).wake.visible).toBe(true);
    expect(round(1).root.children.length).toBeGreaterThanOrEqual(3);
  });

  it('offers a pedal hook the scene calls with the crank angle', () => {
    expect(typeof round().pedal).toBe('function');
  });
});

describe('the round rider legs pedal', () => {
  const sweep = [0, 0.5, 1.2, 2, Math.PI, 4, 5, 6.1];

  it('puts each foot on its pedal, 180 degrees apart', () => {
    const actor = round();
    const joints = actor.joints!;
    for (const angle of sweep) {
      actor.pedal!(angle);
      for (const side of [0, 1] as const) {
        const [y, z] = pedalPoint(angle + side * Math.PI, BRACKET, CRANK);
        const pedal = inLean(actor, joints.pedals[side]);
        expect(pedal.y).toBeCloseTo(y, 5);
        expect(pedal.z).toBeCloseTo(z, 5);
        // The ankle sits just above and behind the pedal axle (foot length), same side.
        const ankle = inLean(actor, joints.ankles[side]);
        expect(ankle.y - pedal.y).toBeGreaterThan(0.04);
        expect(ankle.y - pedal.y).toBeLessThan(0.14);
        expect(ankle.z - pedal.z).toBeGreaterThan(0);
        expect(Math.sign(ankle.x)).toBe(Math.sign(pedal.x));
      }
    }
  });

  it('keeps thigh and shin lengths and bends the knee forward', () => {
    const actor = round();
    const joints = actor.joints!;
    for (const angle of sweep) {
      actor.pedal!(angle);
      for (const side of [0, 1] as const) {
        const hip = inLean(actor, actor.legs[side].parent!);
        const knee = inLean(actor, joints.knees[side]);
        const ankle = inLean(actor, joints.ankles[side]);
        expect(hip.distanceTo(knee)).toBeCloseTo(THIGH, 4);
        expect(knee.distanceTo(ankle)).toBeCloseTo(SHIN, 4);
        const t = (knee.y - hip.y) / (ankle.y - hip.y);
        const lineZ = hip.z + t * (ankle.z - hip.z);
        expect(knee.z).toBeLessThanOrEqual(lineZ + 1e-6);
      }
    }
  });

  it('bends the near-top knee more than the bottom one', () => {
    const actor = round();
    const reach = (angle: number): number => {
      actor.pedal!(angle);
      return inLean(actor, actor.joints!.ankles[0]).distanceTo(
        inLean(actor, actor.legs[0].parent!),
      );
    };
    expect(reach(0)).toBeLessThan(reach(Math.PI));
  });

  it('turns the crank and the wheels with the pedal angle', () => {
    const actor = round();
    const wheelBefore = actor.joints!.wheels[0].rotation.x;
    actor.pedal!(1);
    actor.pedal!(2);
    expect(actor.joints!.wheels[0].rotation.x).not.toBeCloseTo(wheelBefore);
    expect(actor.joints!.crank.rotation.x).toBeCloseTo(-2);
  });
});

describe('the round rider is as big as the default on screen', () => {
  // From behind and above, about as the chase camera sees the bunch.
  const look = new Vector3(0, -0.4, -0.92).normalize();
  const rider = (actor: RiderActor) => {
    const parts: Object3D[] = [actor.torso, actor.legs[0].parent!, actor.legs[1].parent!];
    if (actor.joints) parts.push(...actor.joints.knees, ...actor.joints.ankles);
    return silhouette(parts, look);
  };

  it('stands within 10% of the default rider in height and 12% in covered area', () => {
    const a = rider(createRider(1, false));
    const b = rider(round());
    expect(Math.abs(b.height / a.height - 1)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(b.area / a.area - 1)).toBeLessThanOrEqual(0.12);
  });

  it('is no wider across the shoulders than 40% over the default (so it is not a blob)', () => {
    expect(rider(round()).width / rider(createRider(1, false)).width).toBeLessThanOrEqual(1.4);
  });
});

describe('the round rider holds together in every pose through the whole stroke', () => {
  const sweep = (n: number): number[] => Array.from({ length: n }, (_, i) => (i / n) * Math.PI * 2);
  /** Every lab pose at `n` crank angles, with the body language clock at a few different moments. */
  function* poses(n: number): Generator<{ pose: string; actor: RiderActor; angle: number }> {
    const actor = round();
    for (const pose of POSES) {
      for (const [k, angle] of sweep(n).entries()) {
        const view = riderView({ ...labDefaults(), pose: pose.id, crank: angle });
        poseRider(actor, view, 0.37 + k * 0.29, 0);
        actor.root.updateMatrixWorld(true);
        yield { pose: pose.id, actor, angle };
      }
    }
  }

  it('keeps each hand within 1 cm of its grip point: the bar stays put, the arm absorbs the pose', () => {
    for (const { pose, actor } of poses(12)) {
      const def = POSES.find((p) => p.id === pose)!;
      const grip = GRIPS[def.grip ?? 'hoods'];
      ([-1, 1] as const).forEach((side, i) => {
        const hand = inLean(actor, actor.joints!.hands[i]!);
        const want = new Vector3(side * grip[0], grip[1], grip[2]);
        expect(hand.distanceTo(want), `${pose} ${side}`).toBeLessThan(0.01);
      });
    }
  });

  it('keeps each thigh root inside the pelvis volume at 24 crank angles', () => {
    const ray = new Raycaster();
    for (const { pose, actor } of poses(24)) {
      const body = actor.joints!.body;
      const material = body.material as MeshLambertMaterial;
      material.side = DoubleSide;
      const down = new Vector3(0, -1, 0).transformDirection(actor.torso.matrixWorld);
      for (const leg of actor.legs) {
        const root = leg.parent!.getWorldPosition(new Vector3());
        ray.set(root, down);
        const hits = ray.intersectObject(body).length;
        expect(hits % 2, `${pose}: thigh root outside the pelvis`).toBe(1);
      }
    }
  });

  it('closes every joint: the two segment ends meet and the joint ball covers both', () => {
    for (const { pose, actor } of poses(24)) {
      for (const link of actor.joints!.links()) {
        expect(link.a.distanceTo(link.b), `${pose} ${link.name} ends meet`).toBeLessThan(0.005);
        for (const r of link.radii) {
          expect(link.ball, `${pose} ${link.name} ball covers`).toBeGreaterThanOrEqual(r);
        }
      }
    }
  });

  it('keeps the head level and looking up the road in every pose', () => {
    for (const { pose, actor } of poses(4)) {
      const head = actor.torso.getObjectByName('head')!.parent!;
      head.updateWorldMatrix(true, false);
      // The face points along the head's -z: it must not point below the horizon.
      const face = new Vector3(0, 0, -1).transformDirection(head.matrixWorld);
      expect(face.y, `${pose} head level`).toBeGreaterThan(-0.02);
    }
  });
});
