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
  it('is within 4,400 triangles, machine and riders, at every style', () => {
    for (const style of [0, 0.5, 1]) {
      const n = triangles(createRoundMoto(style).root);
      expect(n).toBeGreaterThan(900);
      expect(n).toBeLessThanOrEqual(4400);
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

/** A mesh by name anywhere in the model. */
function part(moto: ReturnType<typeof createRoundMoto>, name: string): Mesh {
  const found = moto.root.getObjectByName(name);
  if (!(found instanceof Mesh)) throw new Error(`no mesh named ${name}`);
  return found;
}

/** A mesh's vertices in the spec's frame: x forward from the rear axle, y up, w sideways (full model frame). */
function verts(
  moto: ReturnType<typeof createRoundMoto>,
  name: string,
): { x: number; y: number; w: number }[] {
  const pos = part(moto, name).geometry.getAttribute('position');
  const out: { x: number; y: number; w: number }[] = [];
  for (let i = 0; i < pos.count; i++)
    out.push({ x: 0.75 - pos.getZ(i), y: pos.getY(i), w: pos.getX(i) });
  return out;
}
const span = (
  vs: { x: number; y: number; w: number }[],
  axis: 'x' | 'y' | 'w',
): [number, number] => [Math.min(...vs.map((v) => v[axis])), Math.max(...vs.map((v) => v[axis]))];

/** The perceived value (0..1) of a vertex color. */
function value(mesh: Mesh, i: number): number {
  const c = mesh.geometry.getAttribute('color');
  return (c.getX(i) ** (1 / 2.2) + c.getY(i) ** (1 / 2.2) + c.getZ(i) ** (1 / 2.2)) / 3;
}
function values(mesh: Mesh): number[] {
  return Array.from({ length: mesh.geometry.getAttribute('position').count }, (_, i) =>
    value(mesh, i),
  );
}

describe('the moto machine is built to the reference anchors', () => {
  const moto = createRoundMoto(0);

  it('has a 1.50 m wheelbase, a 0.30 m front and 0.315 m rear tire radius, wheels of 16 or more sides', () => {
    expect(MOTO.wheelbase).toBeCloseTo(1.5, 2);
    const front = moto.root.getObjectByName('front wheel')!;
    const rear = moto.root.getObjectByName('rear wheel')!;
    expect(rear.position.z - front.position.z).toBeCloseTo(1.5, 2);
    expect(front.position.y).toBeCloseTo(0.3, 2);
    expect(rear.position.y).toBeCloseTo(0.315, 2);
    for (const [wheel, r] of [
      [front, 0.3],
      [rear, 0.315],
    ] as const) {
      const tire = wheel.getObjectByName('tire') as Mesh;
      tire.geometry.computeBoundingBox();
      const size = tire.geometry.boundingBox!.getSize(new Vector3());
      expect(size.y).toBeCloseTo(2 * r, 1);
      const pos = tire.geometry.getAttribute('position');
      const angles = new Set<number>();
      for (let i = 0; i < pos.count; i++)
        angles.add(Math.round((Math.atan2(pos.getZ(i), pos.getY(i)) * 180) / Math.PI));
      expect(angles.size).toBeGreaterThanOrEqual(16);
    }
  });

  it('wears tires 1.6 times real width (front 0.19, rear 0.29), a dark tire ring and a lighter hub disc', () => {
    const width = (name: string): number => {
      const tire = moto.root.getObjectByName(name)!.getObjectByName('tire') as Mesh;
      tire.geometry.computeBoundingBox();
      return tire.geometry.boundingBox!.getSize(new Vector3()).x;
    };
    expect(width('front wheel')).toBeGreaterThan(0.18);
    expect(width('front wheel')).toBeLessThan(0.21);
    expect(width('rear wheel')).toBeGreaterThan(0.27);
    expect(width('rear wheel')).toBeLessThan(0.31);
    for (const name of ['front wheel', 'rear wheel']) {
      const wheel = moto.root.getObjectByName(name)!;
      const tire = wheel.getObjectByName('tire') as Mesh;
      const hub = wheel.getObjectByName('hub') as Mesh;
      expect(Math.max(...values(tire))).toBeLessThan(0.25);
      expect(Math.max(...values(hub))).toBeGreaterThan(0.55);
    }
  });

  it('has a fairing wedge: 0.64 wide at the dash, a 0.30 nose, bottom 0.42, top 1.13, from x 1.0 to the nose at 1.63', () => {
    const vs = verts(moto, 'fairing');
    const [x0, x1] = span(vs, 'x');
    expect(x0).toBeGreaterThan(0.95);
    expect(x0).toBeLessThan(1.08);
    expect(x1).toBeGreaterThan(1.58);
    expect(x1).toBeLessThan(1.68);
    const [y0, y1] = span(vs, 'y');
    expect(y0).toBeGreaterThan(0.38);
    expect(y0).toBeLessThan(0.48);
    expect(y1).toBeGreaterThan(1.1);
    expect(y1).toBeLessThan(1.18);
    const [w0, w1] = span(vs, 'w');
    expect(w1 - w0).toBeGreaterThan(0.6);
    expect(w1 - w0).toBeLessThan(0.7);
    const nose = vs.filter((v) => v.x > 1.55);
    expect(span(nose, 'w')[1] - span(nose, 'w')[0]).toBeLessThan(0.36);
  });

  it('has a dark thick screen slab rising 55 to 65 degrees from the fairing top to about 1.43, 0.45 wide at the base', () => {
    const vs = verts(moto, 'screen');
    const [y0, y1] = span(vs, 'y');
    expect(y1).toBeGreaterThan(1.39);
    expect(y1).toBeLessThan(1.47);
    expect(y0).toBeGreaterThan(0.98);
    expect(y0).toBeLessThan(1.08);
    const [x0, x1] = span(vs, 'x');
    const lean = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
    expect(lean).toBeGreaterThan(50);
    expect(lean).toBeLessThan(66);
    const [w0, w1] = span(vs, 'w');
    expect(w1 - w0).toBeGreaterThan(0.4);
    expect(w1 - w0).toBeLessThan(0.5);
    expect(Math.max(...values(part(moto, 'screen')))).toBeLessThan(0.3); // dark tint
  });

  it('has a tank hump 0.94 high from x 0.62 to 1.10, flat on top, 0.30 to 0.36 wide', () => {
    const vs = verts(moto, 'tank');
    const [x0, x1] = span(vs, 'x');
    expect(x0).toBeGreaterThan(0.56);
    expect(x0).toBeLessThan(0.68);
    expect(x1).toBeGreaterThan(1.04);
    expect(x1).toBeLessThan(1.16);
    expect(span(vs, 'y')[1]).toBeGreaterThan(0.91);
    expect(span(vs, 'y')[1]).toBeLessThan(0.98);
    expect(span(vs, 'w')[1] - span(vs, 'w')[0]).toBeGreaterThan(0.28);
    expect(span(vs, 'w')[1] - span(vs, 'w')[0]).toBeLessThan(0.38);
  });

  it('has a stepped seat: a dished rider seat low at x 0.42 (0.81), a step up to the pillion at x 0.22 (0.86)', () => {
    const vs = verts(moto, 'seat');
    const top = (x: number, tol = 0.03): number =>
      Math.max(...vs.filter((v) => Math.abs(v.x - x) < tol).map((v) => v.y));
    expect(top(0.42)).toBeGreaterThan(0.78);
    expect(top(0.42)).toBeLessThan(0.84);
    expect(top(0.22)).toBeGreaterThan(top(0.42) + 0.025);
    expect(top(0.05, 0.08)).toBeGreaterThan(0.83);
    expect(top(0.66)).toBeGreaterThan(0.81);
    // Rider seat 0.38 wide behind, pillion 0.34.
    const wide = (x: number): number => {
      const slice = vs.filter((v) => Math.abs(v.x - x) < 0.08);
      return span(slice, 'w')[1] - span(slice, 'w')[0];
    };
    expect(wide(0.42)).toBeGreaterThan(0.3);
    expect(wide(0.05)).toBeGreaterThan(0.28);
  });

  it('has an engine mass with boxer cylinder heads out left and right at 0.35 to 0.45, a gearbox, and a belly gap', () => {
    const vs = verts(moto, 'engine');
    const [x0, x1] = span(vs, 'x');
    expect(x0).toBeLessThan(0.36);
    expect(x1).toBeGreaterThan(1.15);
    expect(x1).toBeLessThan(1.28);
    const [y0, y1] = span(vs, 'y');
    expect(y0).toBeGreaterThan(0.11); // a gap under the belly
    expect(y0).toBeLessThan(0.2);
    expect(y1).toBeGreaterThan(0.58);
    expect(y1).toBeLessThan(0.68);
    const heads = vs.filter((v) => v.y > 0.33 && v.y < 0.47);
    expect(span(heads, 'w')[1]).toBeGreaterThan(0.27);
    expect(span(heads, 'w')[0]).toBeLessThan(-0.27);
  });

  it('has panniers 0.30 square in the rear view and 0.95 across, a top box 0.5 wide over the tail, light with dark bases', () => {
    const vs = verts(moto, 'luggage');
    const [w0, w1] = span(vs, 'w');
    expect(w1 - w0).toBeGreaterThan(0.92);
    expect(w1 - w0).toBeLessThan(1.0);
    const [x0, x1] = span(vs, 'x');
    expect(x0).toBeGreaterThan(-0.62);
    expect(x0).toBeLessThan(-0.5);
    expect(x1).toBeGreaterThan(0.12);
    expect(x1).toBeLessThan(0.24);
    const pannier = vs.filter((v) => Math.abs(v.w) > 0.2 && v.y < 0.85);
    expect(span(pannier, 'y')[0]).toBeGreaterThan(0.37);
    expect(span(pannier, 'y')[1]).toBeGreaterThan(0.7);
    expect(span(pannier, 'y')[1]).toBeLessThan(0.78);
    const box = vs.filter((v) => Math.abs(v.w) < 0.18 && v.y > 0.85);
    expect(span(box, 'y')[1]).toBeGreaterThan(1.18);
    expect(span(box, 'y')[1]).toBeLessThan(1.28);
    // Warm off-white above, dark below, so each box separates from the white body.
    const mesh = part(moto, 'luggage');
    const v = values(mesh);
    expect(v.filter((x) => x > 0.8).length).toBeGreaterThan(40);
    expect(v.filter((x) => x < 0.28).length).toBeGreaterThan(30);
  });

  it('has a silencer on the right only, about 0.45 long, low under the pannier, in light metal', () => {
    const vs = verts(moto, 'exhaust');
    const [w0] = span(vs, 'w');
    expect(w0).toBeGreaterThan(0.0);
    const can = vs.filter((v) => v.x < 0.3);
    const [x0, x1] = span(can, 'x');
    expect(x1 - x0).toBeGreaterThan(0.4);
    expect(x1 - x0).toBeLessThan(0.5);
    const [y0, y1] = span(vs, 'y');
    expect(y0).toBeGreaterThan(0.18);
    expect(y1).toBeLessThan(0.43);
    expect(Math.max(...values(part(moto, 'exhaust')))).toBeGreaterThan(0.6);
  });

  it('has a swingarm with a round housing 0.20 across at the rear hub, and two fork tubes 0.20 apart, 0.09 thick, on the steering axis', () => {
    const arm = verts(moto, 'swingarm');
    expect(span(arm, 'y')[0]).toBeLessThan(0.3);
    const housing = arm.filter((v) => v.x < 0.1);
    expect(span(housing, 'y')[1] - span(housing, 'y')[0]).toBeGreaterThan(0.17);
    const fork = verts(moto, 'fork');
    const tubes = fork.filter((v) => v.y < 0.6);
    expect(span(tubes, 'w')[1] - span(tubes, 'w')[0]).toBeGreaterThan(0.17);
    expect(span(tubes, 'w')[1] - span(tubes, 'w')[0]).toBeLessThan(0.3);
    const [fx0, fx1] = span(tubes, 'x');
    expect(fx0).toBeGreaterThan(1.3);
    expect(fx1).toBeLessThan(1.62);
  });

  it('has a front fender 0.14 wide, lip at x 1.72, crown 0.67, over the front tire', () => {
    const vs = verts(moto, 'fender');
    expect(span(vs, 'x')[1]).toBeGreaterThan(1.68);
    expect(span(vs, 'x')[1]).toBeLessThan(1.78);
    expect(span(vs, 'y')[1]).toBeGreaterThan(0.64);
    expect(span(vs, 'y')[1]).toBeLessThan(0.72);
    expect(span(vs, 'w')[1] - span(vs, 'w')[0]).toBeGreaterThan(0.12);
    expect(span(vs, 'w')[1] - span(vs, 'w')[0]).toBeLessThan(0.2);
  });

  it('has a 0.74 handlebar and mirrors 0.88 to 0.92 across, big black heads about 0.24 x 0.16 on thick stalks', () => {
    const bars = verts(moto, 'bars');
    expect(span(bars, 'w')[1] - span(bars, 'w')[0]).toBeGreaterThan(0.72);
    expect(span(bars, 'w')[1] - span(bars, 'w')[0]).toBeLessThan(0.82);
    expect(span(bars, 'y')[1]).toBeGreaterThan(1.03);
    const mirrors = verts(moto, 'mirrors');
    expect(span(mirrors, 'w')[1] - span(mirrors, 'w')[0]).toBeGreaterThan(0.86);
    expect(span(mirrors, 'w')[1] - span(mirrors, 'w')[0]).toBeLessThan(0.94);
    const head = mirrors.filter((v) => v.w > 0.28);
    expect(span(head, 'y')[1] - span(head, 'y')[0]).toBeGreaterThan(0.14);
    expect(span(head, 'y')[0]).toBeGreaterThan(1.1);
  });

  it('has two dark twin-eye headlights 0.12 wide 0.10 apart on the nose, a red tail bar on a dark tail, a white plate', () => {
    const lights = part(moto, 'lights');
    const vs = verts(moto, 'lights');
    const nose = vs.filter((v) => v.x > 1.5);
    expect(span(nose, 'w')[1]).toBeGreaterThan(0.15);
    expect(span(nose, 'w')[1]).toBeLessThan(0.2);
    expect(nose.some((v) => Math.abs(v.w) < 0.04)).toBe(false); // the 0.10 gap between the eyes
    const pos = lights.geometry.getAttribute('position');
    const color = lights.geometry.getAttribute('color');
    const red: { x: number; y: number; w: number }[] = [];
    let white = 0;
    for (let i = 0; i < pos.count; i++) {
      const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
      const v = { x: 0.75 - pos.getZ(i), y: pos.getY(i), w: pos.getX(i) };
      if (r > 0.5 && g < 0.15 && b < 0.15) red.push(v);
      if (r > 0.7 && g > 0.7 && b > 0.6 && v.x < -0.3) white++;
    }
    expect(red.length).toBeGreaterThan(6);
    expect(span(red, 'w')[1] - span(red, 'w')[0]).toBeGreaterThan(0.3);
    expect(span(red, 'w')[1] - span(red, 'w')[0]).toBeLessThan(0.42);
    expect(span(red, 'y')[0]).toBeGreaterThan(0.72);
    expect(span(red, 'y')[1]).toBeLessThan(0.95);
    expect(white).toBeGreaterThan(3); // the plate
    // The surface behind the light is dark.
    const tail = values(part(moto, 'tail'));
    expect(tail.reduce((a, b) => a + b, 0) / tail.length).toBeLessThan(0.25);
  });

  it('is white on top, dark below, with a red flank stripe, so the fairing and tank read against the luggage', () => {
    const fairing = part(moto, 'fairing');
    const v = values(fairing);
    expect(v.filter((x) => x > 0.78).length).toBeGreaterThan(30);
    expect(v.filter((x) => x < 0.28).length).toBeGreaterThan(30);
    const color = fairing.geometry.getAttribute('color');
    let red = 0;
    for (let i = 0; i < color.count; i++) if (color.getX(i) > 0.45 && color.getY(i) < 0.12) red++;
    expect(red).toBeGreaterThan(6);
    const tank = values(part(moto, 'tank'));
    expect(Math.max(...tank)).toBeGreaterThan(0.78);
  });

  it('has a whip antenna 2 cm thick rising from the back of the top box, and plain number panels', () => {
    const vs = verts(moto, 'antenna');
    expect(span(vs, 'y')[1]).toBeGreaterThan(1.6);
    expect(span(vs, 'w')[1] - span(vs, 'w')[0]).toBeGreaterThan(0.015);
    expect(span(vs, 'w')[1] - span(vs, 'w')[0]).toBeLessThan(0.035);
    expect(span(vs, 'x')[0]).toBeLessThan(-0.4);
    const panels = part(moto, 'panels');
    const color = panels.geometry.getAttribute('color');
    expect(color.count).toBeGreaterThanOrEqual(12);
  });

  it('is two-up ready: the rider sits on the seat, hands on the grips, boots on the pegs, the pillion pegs and pad ready', () => {
    const [hx, hy, hz] = MOTO.hip;
    const seatLow = 0.81;
    expect(hy - seatLow).toBeGreaterThan(0.05);
    expect(hy - seatLow).toBeLessThan(0.12);
    expect(0.75 - hz).toBeGreaterThan(0.34);
    expect(0.75 - hz).toBeLessThan(0.42);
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
      expect(near([side * MOTO.grip[0], MOTO.grip[1], MOTO.grip[2]], 0.07)).toBe(true);
      expect(near([side * MOTO.peg[0], MOTO.peg[1], MOTO.peg[2]], 0.08)).toBe(true);
    }
    expect(hx).toBe(0);
  });

  it('has a white helmet with a dark visor on a dark collar, and 1.3 times thicker sleeves', () => {
    const helmet = part(moto, 'ref');
    const v = values(helmet);
    expect(v.filter((x) => x > 0.85).length).toBeGreaterThan(v.length * 0.4);
    expect(v.filter((x) => x < 0.15).length).toBeGreaterThan(6);
    expect(MOTO.colors.helmet).not.toBe(MOTO.colors.collar);
    expect(MOTO.limbs.upperArm).toBeGreaterThanOrEqual(0.05 * 1.3 - 0.001);
  });

  it('turns the helmet at most about 80 degrees to glare', () => {
    expect((MOTO.glareTurn * 180) / Math.PI).toBeGreaterThan(75);
    expect((MOTO.glareTurn * 180) / Math.PI).toBeLessThan(85);
  });

  it('has a hi-vis yellow-green jacket with silver bands: the strongest read from every side', () => {
    const color = part(moto, 'driver').geometry.getAttribute('color');
    let yellow = 0;
    let silver = 0;
    for (let i = 0; i < color.count; i++) {
      const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
      if (g > 0.6 && r > 0.7 * g && b < 0.2) yellow++;
      if (r > 0.5 && g > 0.5 && b > 0.5 && Math.abs(r - b) < 0.12) silver++;
    }
    expect(yellow).toBeGreaterThan(60);
    expect(silver).toBeGreaterThan(20);
  });
});
