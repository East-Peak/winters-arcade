import {
  Color,
  DoubleSide,
  Mesh,
  MeshLambertMaterial,
  MeshToonMaterial,
  PerspectiveCamera,
  Raycaster,
  SRGBColorSpace,
  Vector3,
  type Object3D,
} from 'three';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createRider, type RiderActor } from './actors';
import { KITS } from './palette';
import { pedalPoint } from './legIk';
import { labDefaults, POSES, riderView } from '../riderlab/labState';
import {
  glassesLump,
  GLASSES_PALETTES,
  headLump,
  lerp,
  rigFor,
  RACER_STYLE,
  ROUND_SCALE,
} from './riderRound';
import { poseRider } from './riderPose';

let style = 0;
const round = (kit = 1, player = false): RiderActor => createRider(kit, player, 'round', style);

/** The rider and bike: Lambert at life, two-tone toon above style 0; not the shadow or the wake. */
const isFigure = (m: unknown): boolean =>
  (m instanceof MeshLambertMaterial || m instanceof MeshToonMaterial) && m.vertexColors;

function triangles(actor: RiderActor): number {
  let n = 0;
  actor.root.traverse((node) => {
    // Rider and bike only: the shadow blob and the wake strip are drawn with basic materials.
    if (!(node instanceof Mesh) || !isFigure(node.material)) return;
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

describe.each([0, 0.5, 1])('the round rider at style %s', (s0) => {
  beforeEach(() => {
    style = s0;
  });
  afterAll(() => {
    style = 0;
  });

  describe('the round rider model: budget and shading', () => {
    it('rider plus bike is between 400 and 6,770 triangles, for every kit', () => {
      for (let kit = 0; kit < KITS.length; kit++) {
        const n = triangles(round(kit, kit === 0));
        expect(n).toBeGreaterThanOrEqual(400);
        expect(n).toBeLessThanOrEqual(6770);
      }
    });

    it('is smooth-shaded: no flat-shaded Lambert material, and normals are shared per vertex', () => {
      const actor = round();
      let lambert = 0;
      actor.root.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        if (isFigure(node.material)) lambert++;
        if (node.material instanceof MeshLambertMaterial) {
          expect(node.material.flatShading).toBe(false);
        }
        const g = node.geometry;
        if (isFigure(node.material) && g.index) {
          // Indexed: faces share vertices, so the normals are smooth rather than faceted.
          expect(g.index.count / 3).toBeGreaterThan(g.getAttribute('position').count / 3);
        }
      });
      expect(lambert).toBeGreaterThan(3);
    });

    it('wears the kit: jersey, shorts and helmet colors are in the vertex colors (style 0; later styles push them bolder)', () => {
      if (style !== 0) return;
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
        expect(leg.parent?.position.y).toBeCloseTo(actor.torso.position.y);
        expect(leg.parent?.position.z).toBeCloseTo(rigFor(style).hip[1]);
      }
      expect(actor.torso.position.y - rigFor(style).torso.y).toBeLessThan(0.09);
      expect(actor.torso.rotation.x).toBeCloseTo((35 * Math.PI) / 180 - Math.PI / 2);
      expect(actor.lean.scale.x).toBeCloseTo(1.3 * ROUND_SCALE * rigFor(style).grow);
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
          const [y, z] = pedalPoint(
            angle + side * Math.PI,
            rigFor(style).bracket,
            rigFor(style).crank,
          );
          const pedal = inLean(actor, joints.pedals[side]);
          expect(pedal.y).toBeCloseTo(y, 5);
          expect(pedal.z).toBeCloseTo(z, 5);
          // The ankle sits just above and behind the pedal axle (foot length), same side.
          const ankle = inLean(actor, joints.ankles[side]);
          expect(ankle.y - pedal.y).toBeGreaterThan(0.04);
          expect(ankle.y - pedal.y).toBeLessThan(0.12 * rigFor(style).shoe);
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
          expect(hip.distanceTo(knee)).toBeCloseTo(rigFor(style).thigh, 4);
          expect(knee.distanceTo(ankle)).toBeCloseTo(rigFor(style).shin, 4);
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

  describe('the round rider holds together in every pose through the whole stroke', () => {
    const sweep = (n: number): number[] =>
      Array.from({ length: n }, (_, i) => (i / n) * Math.PI * 2);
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
        const grip = rigFor(style).grips[def.grip ?? 'hoods'];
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

    it('keeps the head extended, the gaze level to 8 degrees up, in every pose', () => {
      for (const { pose, actor } of poses(4)) {
        const head = actor.torso.getObjectByName('head')!.parent!;
        head.updateWorldMatrix(true, false);
        // The face points along the head's -z: eyes up the road, level to 8 degrees above it.
        const face = new Vector3(0, 0, -1).transformDirection(head.matrixWorld);
        expect(face.y, `${pose} head level`).toBeGreaterThanOrEqual(0);
        expect(face.y, `${pose} head level`).toBeLessThan(0.14);
      }
    });
  });
});

describe('the spoke faces fade out when a wheel is seen edge-on', () => {
  const faces = (actor: RiderActor): Object3D[] =>
    actor.joints!.wheels.map((w) => w.getObjectByName('spokes')!);

  it('hides them from straight behind (they would break into speckle) and shows them from the side', () => {
    const actor = round();
    const camera = new PerspectiveCamera();
    actor.root.updateMatrixWorld(true);
    camera.position.set(0, 1.5, 8);
    camera.lookAt(0, 0.5, 0);
    camera.updateMatrixWorld(true);
    actor.faceCamera!(camera);
    expect(faces(actor).every((f) => !f.visible)).toBe(true);
    camera.position.set(3.5, 1.2, 0);
    camera.lookAt(0, 0.5, 0);
    camera.updateMatrixWorld(true);
    actor.faceCamera!(camera);
    expect(faces(actor).every((f) => f.visible)).toBe(true);
  });
});

describe('the style dial', () => {
  it('is life proportions at 0 and the full caricature at 1', () => {
    const life = rigFor(0);
    const toy = rigFor(1);
    expect(life.head).toBe(1);
    expect(toy.head).toBeCloseTo(2 * RACER_STYLE.head - 1);
    expect(toy.hand).toBeCloseTo(2 * RACER_STYLE.hand - 1);
    expect(toy.shoe).toBeCloseTo(2 * RACER_STYLE.shoe - 1);
    expect(toy.chunkX).toBeCloseTo(1.5);
    expect(toy.chunkZ).toBeCloseTo(1.4);
    expect(toy.pelvis).toBeCloseTo(2 * RACER_STYLE.glute - 1);
    expect(toy.torsoLen).toBeCloseTo(0.9);
    expect(toy.grow).toBeCloseTo(1.3);
    expect(toy.tube).toBeCloseTo(1.6);
    expect(toy.tire).toBeCloseTo(1.8);
    expect(toy.limb).toBeCloseTo(2 * RACER_STYLE.quad - 1);
    expect(toy.thigh / life.thigh).toBeCloseTo(0.85);
    expect(toy.shin / life.shin).toBeCloseTo(0.85);
    expect(toy.bike).toBeCloseTo(0.85);
    // The chin (pivot minus the head's half-height) sits lower on the torso: the neck is nearly gone.
    expect(toy.headPivot - toy.head * 0.12).toBeLessThan(life.headPivot - 0.12 - 0.08);
  });

  it('interpolates linearly and clamps outside 0 to 1', () => {
    const half = rigFor(0.5);
    expect(half.head).toBeCloseTo(RACER_STYLE.head);
    expect(half.thigh).toBeCloseTo(lerp(rigFor(0).thigh, rigFor(1).thigh, 0.5));
    expect(rigFor(-3).head).toBe(1);
    expect(rigFor(9).head).toBeCloseTo(2 * RACER_STYLE.head - 1);
    expect(rigFor(Number.NaN).head).toBe(1);
  });

  it('builds the head, hands and shoes at their scale', () => {
    const toy = createRider(1, false, 'round', 1);
    expect(toy.torso.getObjectByName('head')!.parent!.scale.x).toBeCloseTo(
      2 * RACER_STYLE.head - 1,
    );
    const life = createRider(1, false, 'round', 0);
    expect(life.torso.getObjectByName('head')!.parent!.scale.x).toBe(1);
  });

  it('is lit smoothly at life and in two hard tones above it, with no emissive wash', () => {
    const materials = (style: number): unknown[] => {
      const found: unknown[] = [];
      createRider(1, false, 'round', style).root.traverse((n) => {
        if (n instanceof Mesh && isFigure(n.material)) found.push(n.material);
      });
      return found;
    };
    expect(materials(0).every((m) => m instanceof MeshLambertMaterial)).toBe(true);
    const toy = materials(1);
    expect(toy.length).toBeGreaterThan(5);
    for (const m of toy) {
      expect(m).toBeInstanceOf(MeshToonMaterial);
      const t = m as MeshToonMaterial;
      expect(t.gradientMap).not.toBeNull();
      expect(t.emissive.getHex()).toBe(0);
    }
  });

  it('grows the whole figure, rider and bike, with the style', () => {
    expect(
      createRider(1, false, 'round', 1).lean.scale.x /
        createRider(1, false, 'round', 0).lean.scale.x,
    ).toBeCloseTo(1.3);
  });
});

describe('the face, seen from the front', () => {
  const kit = { jersey: 0xff3d6e, shorts: 0x1d1b22, helmet: 0xffffff };
  const tris = (g: { index: unknown; getAttribute(n: string): { count: number } }): number =>
    (g.index ? (g.index as { count: number }).count : g.getAttribute('position').count) / 3;

  it('costs well under 300 triangles over a plain head', () => {
    const rig = rigFor(0.5);
    const face =
      tris(headLump(kit, rig).build()) - tris(headLump(kit, rig, { plain: true }).build());
    expect(face).toBeGreaterThan(0);
    expect(face).toBeLessThan(300);
  });

  it('frames the lens all round, not only along its top: frame-colored faces below the lens too', () => {
    const geometry = glassesLump(kit).build();
    const color = geometry.getAttribute('color');
    const position = geometry.getAttribute('position');
    const palette = GLASSES_PALETTES.map((p) => new Color().setHex(p.frame, SRGBColorSpace));
    const frameOf = (i: number): boolean =>
      palette.some(
        (f) =>
          Math.abs(f.r - color.getX(i)) < 0.02 &&
          Math.abs(f.g - color.getY(i)) < 0.02 &&
          Math.abs(f.b - color.getZ(i)) < 0.02,
      );
    let low = 0;
    let top = -Infinity;
    for (let i = 0; i < position.count; i++) top = Math.max(top, position.getY(i));
    for (let i = 0; i < position.count; i++)
      if (frameOf(i) && position.getY(i) < top - 0.035) low++;
    expect(low).toBeGreaterThan(8);
  });
});
