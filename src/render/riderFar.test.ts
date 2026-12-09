import { Box3, Mesh, Vector3, type BufferGeometry, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { createRider, type RiderActor } from './actors';
import { pairKits, TEAM_JERSEYS } from './kits';
import { DEFAULT_STYLE } from './look';
import { mergeStatic } from './mergeStatic';
import { FarPack, farParts, FAR_TRIANGLE_LIMIT } from './riderFar';
import { material } from './riderRound';
import type { Posture } from './view';

const rider = (wears: Parameters<typeof createRider>[0] = 1, isPlayer = false): RiderActor => {
  const actor = createRider(wears, isPlayer, 'round', DEFAULT_STYLE);
  mergeStatic(actor.root);
  return actor;
};
const triangles = (g: BufferGeometry): number =>
  (g.getIndex()?.count ?? g.getAttribute('position').count) / 3;
const total = (actor: RiderActor): number =>
  farParts(actor).reduce((n, part) => n + triangles(part.geometry), 0);

/** The near model's solid parts: not the shadow, the wake, the marker or the faint spoke discs. */
const nearMeshes = (actor: RiderActor): Mesh[] => {
  const out: Mesh[] = [];
  actor.lean.traverse((o) => {
    if (o instanceof Mesh && !['marker', 'blur', 'spokes'].includes(o.name)) out.push(o);
  });
  return out;
};
const nearBox = (actor: RiderActor): Box3 => {
  actor.root.updateMatrixWorld(true);
  const box = new Box3();
  const p = new Vector3();
  for (const mesh of nearMeshes(actor)) {
    const position = mesh.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      box.expandByPoint(p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    }
  }
  return box;
};
const packBox = (pack: FarPack): Box3 => {
  const box = new Box3();
  const position = pack.mesh.geometry.getAttribute('position');
  const count = pack.mesh.geometry.drawRange.count;
  const index = pack.mesh.geometry.getIndex()!;
  const p = new Vector3();
  for (let i = 0; i < count; i++) box.expandByPoint(p.fromBufferAttribute(position, index.getX(i)));
  return box;
};

const POSTURES: [string, number, Posture | undefined][] = [
  ['on the hoods', 0.4, undefined],
  [
    'a quarter turn on',
    2.1,
    { effort: 'cruising', exertion: 0.3, windUp: false, grip: 'hoods', lean: 0 },
  ],
  [
    'on the drops, on the rivet',
    4.0,
    { effort: 'rivet', exertion: 1, windUp: false, grip: 'drops', lean: 0.2 },
  ],
  [
    'winding up out of the saddle',
    5.5,
    { effort: 'rivet', exertion: 1, windUp: true, grip: 'hoods', lean: 0 },
  ],
];

describe('the far rider', () => {
  it('is a few hundred triangles: about a sixth of the near model', () => {
    const actor = rider();
    const near = nearMeshes(actor).reduce((n, m) => n + triangles(m.geometry), 0);
    expect(total(actor)).toBeLessThanOrEqual(FAR_TRIANGLE_LIMIT);
    expect(FAR_TRIANGLE_LIMIT).toBeLessThanOrEqual(934 * 1.15);
    expect(total(actor)).toBeGreaterThan(300);
    expect(total(actor)).toBeLessThan(near * 0.18);
  });

  it('is the same shape for every kit, vertex for vertex: only the colors differ', () => {
    const counts = (actor: RiderActor): number[] =>
      farParts(actor).flatMap((p) => [
        p.geometry.getAttribute('position').count,
        p.geometry.getIndex()!.count,
      ]);
    const first = counts(rider(0, true));
    expect(counts(rider(3))).toEqual(first);
    expect(counts(rider(pairKits(TEAM_JERSEYS.lilac!)[1]))).toEqual(first);
  });

  it('is built once for a rider, and only when asked for', () => {
    const actor = rider();
    expect(farParts(actor)).toBe(farParts(actor));
  });

  it('wears the colors of the near model and no others', () => {
    for (const wears of [1, 4, pairKits(TEAM_JERSEYS.cobalt!)[0]]) {
      const actor = rider(wears);
      const key = (r: number, g: number, b: number): string =>
        [r, g, b].map((v) => v.toFixed(4)).join(',');
      const colorsOf = (geometries: BufferGeometry[]): Set<string> => {
        const out = new Set<string>();
        for (const g of geometries) {
          const c = g.getAttribute('color');
          for (let i = 0; i < c.count; i++) out.add(key(c.getX(i), c.getY(i), c.getZ(i)));
        }
        return out;
      };
      const near = colorsOf(nearMeshes(actor).map((m) => m.geometry));
      const far = colorsOf(farParts(actor).map((p) => p.geometry));
      for (const color of far) expect(near.has(color), `far color ${color}`).toBe(true);
      // The kit shows: far riders are told apart by the same jersey, shorts and helmet.
      const body = colorsOf(
        nearMeshes(actor)
          .filter((m) => m.name === 'body')
          .map((m) => m.geometry),
      );
      const shared = [...body].filter((c) => far.has(c));
      expect(shared.length).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(POSTURES)(
    'has the near model’s silhouette %s: the same box to within 4 cm',
    (_, angle, posture) => {
      const actor = rider(2);
      actor.root.position.set(120, 3, -40);
      actor.root.rotation.y = 0.7;
      actor.lean.rotation.z = posture?.lean ? -posture.lean : 0;
      actor.pedal!(angle, posture);
      const pack = new FarPack(1, material(DEFAULT_STYLE));
      pack.draw([actor]);
      const [near, far] = [nearBox(actor), packBox(pack)];
      for (const axis of ['x', 'y', 'z'] as const) {
        expect(Math.abs(far.min[axis] - near.min[axis]), `${axis} min`).toBeLessThan(0.04);
        expect(Math.abs(far.max[axis] - near.max[axis]), `${axis} max`).toBeLessThan(0.04);
      }
    },
  );

  it('pedals: the legs are where the near model’s are, turn for turn', () => {
    const actor = rider();
    const feet = (angle: number): Box3 => {
      actor.pedal!(angle);
      actor.root.updateMatrixWorld(true);
      const box = new Box3();
      for (const part of farParts(actor)) {
        if (!actor.joints!.ankles.includes(part.node as never)) continue;
        part.geometry.computeBoundingBox();
        box.union(part.geometry.boundingBox!.clone().applyMatrix4(part.node.matrixWorld));
      }
      return box;
    };
    const [down, quarter] = [feet(0), feet(Math.PI / 2)];
    expect(down.isEmpty()).toBe(false);
    expect(
      Math.abs(down.min.y - quarter.min.y) + Math.abs(down.min.z - quarter.min.z),
    ).toBeGreaterThan(0.05);
  });
});

describe('the far pack: every far rider in one mesh', () => {
  const material0 = material(DEFAULT_STYLE);
  const place = (actor: RiderActor, x: number): RiderActor => {
    actor.root.position.set(x, 0, 0);
    return actor;
  };
  const a = place(rider(1), 0);
  const b = place(rider(2), 10);
  const c = place(rider(pairKits(TEAM_JERSEYS.olive!)[0]), 20);
  const each = farParts(a).reduce((n, p) => n + p.geometry.getIndex()!.count, 0);

  it('is one mesh in the riders’ own material, and draws nothing while nobody is far', () => {
    const pack = new FarPack(3, material0);
    expect(pack.mesh.material).toBe(material0);
    pack.draw([]);
    pack.shade([]);
    expect(pack.mesh.visible).toBe(false);
    expect(pack.shadows.visible).toBe(false);
    expect(pack.triangles).toBe(0);
  });

  it('draws as many riders as are far, and no more', () => {
    const pack = new FarPack(3, material0);
    pack.draw([a, b]);
    expect(pack.mesh.visible).toBe(true);
    expect(pack.mesh.geometry.drawRange).toEqual({ start: 0, count: 2 * each });
    expect(pack.triangles).toBe((2 * each) / 3);
    pack.draw([c]);
    expect(pack.mesh.geometry.drawRange.count).toBe(each);
  });

  it('puts each rider where it is in the world', () => {
    const pack = new FarPack(3, material0);
    pack.draw([a, b, c]);
    const position = pack.mesh.geometry.getAttribute('position');
    const perRider = position.count / 3;
    const middle = (slot: number): number => {
      let sum = 0;
      for (let i = 0; i < perRider; i++) sum += position.getX(slot * perRider + i);
      return sum / perRider;
    };
    expect(middle(0)).toBeCloseTo(0, 0);
    expect(middle(1)).toBeCloseTo(10, 0);
    expect(middle(2)).toBeCloseTo(20, 0);
  });

  it('follows a rider’s pose from frame to frame', () => {
    const pack = new FarPack(1, material0);
    a.pedal!(0);
    pack.draw([a]);
    const before = [...(pack.mesh.geometry.getAttribute('position').array as Float32Array)];
    a.pedal!(1.5);
    pack.draw([a]);
    const after = [...(pack.mesh.geometry.getAttribute('position').array as Float32Array)];
    expect(after).not.toEqual(before);
  });

  it('dresses a slot again when another rider takes it', () => {
    const pack = new FarPack(2, material0);
    const colors = (): number[] => [
      ...(pack.mesh.geometry.getAttribute('color').array as Float32Array),
    ];
    pack.draw([a, b]);
    const first = colors();
    pack.draw([b, a]);
    const swapped = colors();
    expect(swapped).not.toEqual(first);
    const half = first.length / 2;
    expect(swapped.slice(0, half)).toEqual(first.slice(half));
    expect(swapped.slice(half)).toEqual(first.slice(0, half));
  });

  it('lays a shadow under each rider it is given, far or near, where the rider’s own would be', () => {
    const pack = new FarPack(2, material0);
    pack.shade([b]);
    b.root.updateMatrixWorld(true);
    expect(pack.shadows.visible).toBe(true);
    expect(pack.shadows.count).toBe(1);
    expect([...pack.shadows.instanceMatrix.array].slice(0, 16)).toEqual([
      ...Float32Array.from(b.shadow.matrixWorld.elements),
    ]);
    pack.shade([a, b]);
    expect(pack.shadows.count).toBe(2);
  });

  it('draws every shadow in one call, so a near rider’s own blob shadow is not a call of its own', () => {
    const pack = new FarPack(3, material0);
    pack.shade([a, b, c]);
    expect(pack.shadows.count).toBe(3);
    pack.draw([a]);
    expect(pack.shadows.count).toBe(3);
  });

  it('holds no more shadows than it was made for', () => {
    expect(() => new FarPack(1, material0).shade([a, b])).toThrow(RangeError);
  });

  it('holds no more riders than it was made for', () => {
    const pack = new FarPack(1, material0);
    expect(() => pack.draw([a, b])).toThrow(RangeError);
  });

  it('is never culled by its (moving) bounds, and takes no part in the static merge', () => {
    const pack = new FarPack(1, material0);
    expect(pack.mesh.frustumCulled).toBe(false);
    expect(pack.mesh.userData.merge).not.toBe(true);
    const node: Object3D = pack.mesh;
    expect(node.name).toBe('riders far');
  });
});
