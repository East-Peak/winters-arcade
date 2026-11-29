import {
  Box3,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshToonMaterial,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { ACTOR_SCALE, createMoto } from './actors';
import { createRoundMoto, MOTO } from './motoRound';
import { ROUND_SCALE } from './riderRound';

function triangles(root: import('three').Object3D): number {
  let n = 0;
  root.traverse((node) => {
    // The moto's bike and riders (smooth, vertex-colored); the beacon and the shadow are basic.
    if (
      !(node instanceof Mesh) ||
      !(node.material instanceof MeshLambertMaterial || node.material instanceof MeshToonMaterial)
    )
      return;
    const g = node.geometry;
    n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return n;
}

describe('the round moto ref', () => {
  it('is about 2,600 triangles or fewer, at every style', () => {
    for (const style of [0, 0.5, 1]) {
      const n = triangles(createRoundMoto(style).root);
      expect(n).toBeGreaterThan(900);
      expect(n).toBeLessThanOrEqual(2600);
    }
  });

  it('is smooth-shaded, with no flat-shaded material', () => {
    createRoundMoto(0.5).root.traverse((node) => {
      if (node instanceof Mesh && node.material instanceof MeshLambertMaterial) {
        expect(node.material.flatShading).toBe(false);
      }
    });
  });

  it('keeps every behavior of the old moto: root, lean, a ref that turns, a beacon that flashes', () => {
    const old = createMoto();
    const moto = createRoundMoto();
    expect(Object.keys(moto).sort()).toEqual(Object.keys(old).sort());
    expect(moto.lean.scale.x).toBeCloseTo(ACTOR_SCALE * ROUND_SCALE);
    expect(moto.beacon).toBeInstanceOf(MeshBasicMaterial);
    moto.beacon.color.setHex(0xffffff);
    expect(moto.beacon.color.getHex()).toBe(0xffffff);
    expect(moto.root.children.length).toBeGreaterThanOrEqual(2); // the lean group and the shadow
  });

  it('turns the ref about the neck without moving the bike', () => {
    const moto = createRoundMoto();
    const box = (): Box3 => {
      moto.root.updateMatrixWorld(true);
      return new Box3().setFromObject(moto.ref);
    };
    const before = box().getCenter(new Vector3());
    moto.ref.rotation.y = 1.9;
    const after = box().getCenter(new Vector3());
    // The ref's body is on the axis of the turn, so its middle barely moves; its extent does change.
    expect(before.distanceTo(after)).toBeLessThan(0.25);
    expect(moto.ref.rotation.y).toBeCloseTo(1.9);
  });

  it('is longer and taller than the old moto (a big touring bike and an upright rider)', () => {
    const size = (root: import('three').Object3D) =>
      new Box3().setFromObject(root).getSize(new Vector3());
    const a = size(createMoto().root);
    const b = size(createRoundMoto().root);
    expect(b.z / a.z).toBeGreaterThan(0.9);
    expect(b.z / a.z).toBeLessThan(1.6);
    expect(b.y).toBeGreaterThan(a.y * 0.8);
  });

  it('follows the style: a bigger head on the ref at 1 than at 0', () => {
    const height = (style: number): number =>
      new Box3().setFromObject(createRoundMoto(style).ref).getSize(new Vector3()).y;
    expect(height(1)).toBeGreaterThan(height(0));
  });
});

/** A part of the moto by name, searched through the whole model. */
function part(moto: ReturnType<typeof createRoundMoto>, name: string): Mesh {
  const found = moto.root.getObjectByName(name);
  if (!(found instanceof Mesh)) throw new Error(`no mesh named ${name}`);
  return found;
}
/** A bounding box in the model's own units (undoing the actor scale), parts measured in lean space. */
function sizeOf(moto: ReturnType<typeof createRoundMoto>, name: string): Vector3 {
  const mesh = part(moto, name);
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox!.getSize(new Vector3());
}

describe('the round moto ref has the proportions of a big touring motorcycle', () => {
  const moto = createRoundMoto(0);

  it('has a wheelbase of about 1.52 m and an overall length of about 2.2 m', () => {
    expect(MOTO.wheelbase).toBeCloseTo(1.52, 2);
    const front = moto.root.getObjectByName('front wheel')!;
    const rear = moto.root.getObjectByName('rear wheel')!;
    expect(rear.position.z - front.position.z).toBeCloseTo(1.52, 2);
    moto.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(moto.lean);
    const k = moto.lean.scale.x;
    expect(box.getSize(new Vector3()).z / k).toBeGreaterThan(2.1);
    expect(box.getSize(new Vector3()).z / k).toBeLessThan(2.35);
  });

  it('rolls on a 0.60 m front wheel 0.12 wide and a 0.62 m rear wheel 0.17 wide, fat dark tires', () => {
    const front = moto.root.getObjectByName('front wheel')!.getObjectByName('tire') as Mesh;
    const rear = moto.root.getObjectByName('rear wheel')!.getObjectByName('tire') as Mesh;
    const size = (m: Mesh): Vector3 => {
      m.geometry.computeBoundingBox();
      return m.geometry.boundingBox!.getSize(new Vector3());
    };
    expect(size(front).y).toBeCloseTo(0.6, 1);
    expect(size(rear).y).toBeCloseTo(0.62, 1);
    expect(size(front).x).toBeGreaterThan(0.11);
    expect(size(front).x).toBeLessThan(0.14);
    expect(size(rear).x).toBeGreaterThan(0.16);
    expect(size(rear).x).toBeLessThan(0.19);
  });

  it('has a handlebar 0.90 m wide, panniers making the rear about as wide, and a seat 0.82 m up', () => {
    expect(sizeOf(moto, 'bars').x).toBeGreaterThan(0.86);
    expect(sizeOf(moto, 'bars').x).toBeLessThan(0.94);
    expect(sizeOf(moto, 'cases').x).toBeGreaterThan(0.84);
    expect(sizeOf(moto, 'cases').x).toBeLessThan(0.94);
    expect(MOTO.seatHeight).toBeCloseTo(0.82, 2);
  });

  it('has a wide fairing with a tall windscreen reaching about 1.35 m, a pale twin headlight, and a red tail light', () => {
    const screen = part(moto, 'screen');
    screen.geometry.computeBoundingBox();
    expect(screen.geometry.boundingBox!.max.y).toBeGreaterThan(1.3);
    expect(screen.geometry.boundingBox!.max.y).toBeLessThan(1.4);
    expect(sizeOf(moto, 'fairing').x).toBeGreaterThan(0.5);
    const lights = part(moto, 'lights').geometry.getAttribute('color');
    let pale = 0;
    let red = 0;
    for (let i = 0; i < lights.count; i++) {
      const [r, g, b] = [lights.getX(i), lights.getY(i), lights.getZ(i)];
      if (r > 0.8 && g > 0.7 && b > 0.4) pale++;
      if (r > 0.5 && g < 0.15 && b < 0.15) red++;
    }
    expect(pale).toBeGreaterThan(6);
    expect(red).toBeGreaterThan(6);
  });

  it('sits the rider bolt upright: a back 80 to 90 degrees, hands on the grips, feet on pegs under the hips', () => {
    const [hy, hz] = [MOTO.hip[1], MOTO.hip[2]];
    const [sy, sz] = [MOTO.shoulder[1], MOTO.shoulder[2]];
    const back = (Math.atan2(sy - hy, hz - sz) * 180) / Math.PI;
    expect(back).toBeGreaterThan(78);
    expect(back).toBeLessThanOrEqual(90);
    const driver = part(moto, 'driver').geometry.getAttribute('position');
    const near = (p: readonly number[], within: number): boolean => {
      for (let i = 0; i < driver.count; i++) {
        if (
          Math.hypot(driver.getX(i) - p[0]!, driver.getY(i) - p[1]!, driver.getZ(i) - p[2]!) <
          within
        )
          return true;
      }
      return false;
    };
    for (const side of [-1, 1]) {
      expect(near([side * MOTO.grip[0], MOTO.grip[1], MOTO.grip[2]], 0.06)).toBe(true);
      expect(near([side * MOTO.peg[0], MOTO.peg[1], MOTO.peg[2]], 0.07)).toBe(true);
    }
    expect(Math.abs(MOTO.peg[2] - MOTO.hip[2])).toBeLessThan(0.12);
  });

  it('wears a full-face helmet about 0.27 wide and 0.26 tall, its top about 1.45 to 1.5 m up', () => {
    const size = sizeOf(moto, 'ref');
    expect(size.x).toBeGreaterThan(0.25);
    expect(size.x).toBeLessThan(0.3);
    expect(size.y).toBeGreaterThan(0.24);
    expect(size.y).toBeLessThan(0.29);
    const ref = part(moto, 'ref');
    ref.geometry.computeBoundingBox();
    const top = ref.parent!.position.y + ref.geometry.boundingBox!.max.y;
    expect(top).toBeGreaterThan(1.44);
    expect(top).toBeLessThan(1.52);
  });

  it('has a hi-vis yellow-green jacket: the strongest read from every side', () => {
    const color = part(moto, 'driver').geometry.getAttribute('color');
    let vivid = 0;
    for (let i = 0; i < color.count; i++) {
      const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
      if (g > 0.6 && r > 0.3 && b < 0.2) vivid++;
    }
    expect(vivid).toBeGreaterThan(60);
  });
});

describe('the round moto rider has real limbs and the box does not hide him', () => {
  const dist = (a: readonly number[], b: readonly number[]): number =>
    Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  const bend = (a: readonly number[], joint: readonly number[], c: readonly number[]): number => {
    const v1 = [a[0]! - joint[0]!, a[1]! - joint[1]!, a[2]! - joint[2]!];
    const v2 = [c[0]! - joint[0]!, c[1]! - joint[1]!, c[2]! - joint[2]!];
    const cos =
      (v1[0]! * v2[0]! + v1[1]! * v2[1]! + v1[2]! * v2[2]!) /
      (Math.hypot(...(v1 as [number, number, number])) *
        Math.hypot(...(v2 as [number, number, number])));
    return 180 - (Math.acos(cos) * 180) / Math.PI;
  };

  it('bends the elbow about 30 degrees, dropped below the shoulder-to-grip line, a 10 cm upper arm and a 17 cm thigh', () => {
    const { shoulder, elbow, hand } = MOTO.arm;
    expect(bend(shoulder, elbow, hand)).toBeGreaterThan(20);
    expect(bend(shoulder, elbow, hand)).toBeLessThan(42);
    expect(elbow[1]).toBeLessThan((shoulder[1] + hand[1]) / 2);
    expect(dist(hand, MOTO.grip)).toBeLessThan(0.01);
    expect(MOTO.limbs.upperArm * 2).toBeCloseTo(0.1, 2);
    expect(MOTO.limbs.thigh * 2).toBeCloseTo(0.17, 2);
  });

  it('bends the knee about 90 degrees with the thigh forward and down and the shin down to the peg', () => {
    const { hip, knee, ankle } = MOTO.leg;
    expect(bend(hip, knee, ankle)).toBeGreaterThan(75);
    expect(bend(hip, knee, ankle)).toBeLessThan(105);
    expect(knee[2]).toBeLessThan(hip[2]); // forward is -z
    expect(knee[1]).toBeLessThanOrEqual(hip[1]);
    expect(ankle[1]).toBeLessThan(knee[1]);
  });

  it('lowers the top box so the hi-vis back shows above it, with a red-and-white band, not a black hole', () => {
    const cases = part(createRoundMoto(0), 'cases');
    cases.geometry.computeBoundingBox();
    expect(cases.geometry.boundingBox!.max.y).toBeLessThan(1.1);
    const color = cases.geometry.getAttribute('color');
    let red = 0;
    let white = 0;
    let black = 0;
    for (let i = 0; i < color.count; i++) {
      const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
      if (r > 0.5 && g < 0.15 && b < 0.15) red++;
      if (r > 0.8 && g > 0.8 && b > 0.8) white++;
      if (r + g + b < 0.06) black++;
    }
    expect(red).toBeGreaterThanOrEqual(12);
    expect(white).toBeGreaterThan(20);
    expect(black).toBe(0);
  });

  it('has a small pale plate under the tail light', () => {
    const lights = part(createRoundMoto(0), 'lights');
    const pos = lights.geometry.getAttribute('position');
    const color = lights.geometry.getAttribute('color');
    let plate = 0;
    let tailY = 0;
    for (let i = 0; i < pos.count; i++) {
      const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
      if (r > 0.5 && g < 0.15 && b < 0.15) tailY = pos.getY(i);
    }
    for (let i = 0; i < pos.count; i++) {
      const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
      if (r > 0.6 && g > 0.6 && b > 0.5 && pos.getZ(i) > 1.15 && pos.getY(i) < tailY) plate++;
    }
    expect(plate).toBeGreaterThanOrEqual(4);
  });

  it('wears a yellower hi-vis jacket with silver reflective bands that no lime kit can be mistaken for', () => {
    const color = part(createRoundMoto(0), 'driver').geometry.getAttribute('color');
    let yellow = 0;
    let silver = 0;
    for (let i = 0; i < color.count; i++) {
      const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
      // Yellow: red nearly as strong as green (the lime kit has red well under green).
      if (g > 0.6 && r > 0.7 * g && b < 0.2) yellow++;
      if (r > 0.5 && g > 0.5 && b > 0.5 && Math.abs(r - b) < 0.12) silver++;
    }
    expect(yellow).toBeGreaterThan(60);
    expect(silver).toBeGreaterThan(20);
  });

  it('turns the helmet at most about 80 degrees to glare', () => {
    expect((MOTO.glareTurn * 180) / Math.PI).toBeGreaterThan(75);
    expect((MOTO.glareTurn * 180) / Math.PI).toBeLessThan(85);
  });
});

describe('the round moto ref has a front, a boxy engine and a readable back', () => {
  const moto = createRoundMoto(0);
  const extent = (
    name: string,
    axis: 'x' | 'y' | 'z',
    keep: (x: number, y: number, z: number) => boolean = () => true,
  ): [number, number] => {
    const pos = part(moto, name).geometry.getAttribute('position');
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      if (!keep(x, y, z)) continue;
      const v = axis === 'x' ? x : axis === 'y' ? y : z;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return [lo, hi];
  };

  it('has mirrors with short stalks and big rounded heads (about 12 by 8 cm) close to the bar ends', () => {
    expect(MOTO.mirror.stalk).toBeLessThanOrEqual(0.1);
    const [x0, x1] = extent('mirrors', 'x', (x) => x > 0);
    expect(x1 - x0).toBeGreaterThan(0.115);
    const [y0, y1] = extent('mirrors', 'y', (x) => x > 0);
    expect(y1 - y0).toBeLessThan(0.15);
    expect(Math.abs(MOTO.mirror.center[0] - MOTO.grip[0])).toBeLessThan(0.1);
    expect(MOTO.mirror.head[0]).toBeCloseTo(0.12, 2);
    expect(MOTO.mirror.head[1]).toBeCloseTo(0.08, 2);
  });

  it('has a flat nose face with the twin headlight panel and a screen with a dark edge', () => {
    const [front] = extent('fairing', 'z');
    const lights = part(moto, 'lights').geometry;
    const pos = lights.getAttribute('position');
    const color = lights.getAttribute('color');
    // The headlight panel lies flat on the nose: pale vertices all at one z, just ahead of the fairing.
    const z = new Set<number>();
    for (let i = 0; i < pos.count; i++) {
      if (color.getX(i) > 0.8 && color.getY(i) > 0.7 && color.getZ(i) > 0.4 && pos.getZ(i) < -0.9)
        z.add(Math.round(pos.getZ(i) * 1000));
    }
    expect(z.size).toBe(1);
    expect(Math.abs([...z][0]! / 1000 - front)).toBeLessThan(0.02);
    const screen = part(moto, 'screen').geometry.getAttribute('color');
    let dark = 0;
    for (let i = 0; i < screen.count; i++)
      if (screen.getX(i) + screen.getY(i) + screen.getZ(i) < 0.1) dark++;
    expect(dark).toBeGreaterThan(10);
  });

  it('steps down from the tank to the seat: the fairing ends flat above the seat', () => {
    const [, back] = extent('fairing', 'z');
    expect(back).toBeLessThan(0.05);
    const [, top] = extent('fairing', 'y', (x, y, z) => z > back - 0.03);
    expect(top).toBeLessThan(1.1);
  });

  it('has a boxy dark engine with a cylinder head and a belly pan, filling the space between the wheels', () => {
    const [z0, z1] = extent('engine', 'z');
    expect(z1 - z0).toBeGreaterThan(0.7);
    const [x0, x1] = extent('engine', 'x');
    expect(x1 - x0).toBeGreaterThan(0.36);
    const [y0, y1] = extent('engine', 'y');
    expect(y0).toBeLessThan(0.3); // the belly pan hangs low
    expect(y1).toBeGreaterThan(0.75); // the cylinder head stands up under the tank
    const color = part(moto, 'engine').geometry.getAttribute('color');
    for (let i = 0; i < color.count; i++)
      expect(color.getX(i) + color.getY(i) + color.getZ(i)).toBeLessThan(0.7);
  });

  it('has a continuous band of at least six alternating red and white blocks across the top box, and one wide red tail bar', () => {
    const cases = part(moto, 'cases').geometry;
    const pos = cases.getAttribute('position');
    const color = cases.getAttribute('color');
    const redX = new Set<number>();
    const whiteBandX = new Set<number>();
    let zBand = -Infinity;
    for (let i = 0; i < pos.count; i++) zBand = Math.max(zBand, pos.getZ(i));
    for (let i = 0; i < pos.count; i++) {
      if (pos.getZ(i) < zBand - 0.001 || pos.getY(i) < 0.9) continue;
      const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
      const key = Math.round(pos.getX(i) * 1000);
      if (r > 0.5 && g < 0.15 && b < 0.15) redX.add(key);
      else if (r > 0.8 && g > 0.8 && b > 0.8) whiteBandX.add(key);
    }
    // Blocks: each is two x positions (its edges); six or more blocks make at least 7 edges.
    expect(redX.size + whiteBandX.size).toBeGreaterThanOrEqual(12);
    const all = [...redX, ...whiteBandX].map((v) => v / 1000);
    expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(0.25);
    const [tx0, tx1] = extent('lights', 'x', (x, y, z) => z > 1.15 && y > 0.85);
    expect(tx1 - tx0).toBeGreaterThan(0.22);
  });
});
