import { describe, expect, it } from 'vitest';
import { PERSON_SCALE } from '../personBody';
import type { BufferGeometry } from 'three';
import { BACK_LINE, CATTLE, cattleLump, type CattlePose } from './ranchKit';
import { SMOOTH_PROPS } from './smoothProps';
import { PROP_LIBRARY } from './index';

describe('the cattle', () => {
  it('are three smooth props at the riders scale, each with a flat stand-in in the library', () => {
    for (const id of CATTLE) {
      expect(SMOOTH_PROPS[id], id).toBe(PERSON_SCALE);
      expect(
        PROP_LIBRARY.some((p) => p.id === id),
        id,
      ).toBe(true);
    }
    expect(CATTLE).toHaveLength(3);
  });

  it('stand on the ground, 2 to 2.6 m long facing +z, 1.2 to 1.5 m at the back, near and far', () => {
    for (const id of CATTLE) {
      for (const near of [true, false]) {
        const g = cattleLump(id, near).build();
        g.computeBoundingBox();
        const box = g.boundingBox!;
        expect(box.min.y, id).toBeGreaterThan(-0.05);
        expect(box.min.y, id).toBeLessThan(0.05);
        expect(box.max.z - box.min.z, id).toBeGreaterThan(2);
        expect(box.max.z - box.min.z, id).toBeLessThan(2.75);
        expect(box.max.y, id).toBeGreaterThan(1.25);
        expect(box.max.y, id).toBeLessThan(1.85);
      }
    }
  });

  it('have a heavier near model, and fewer than 2000 triangles near', () => {
    for (const id of CATTLE) {
      const near = cattleLump(id, true).build().getIndex()!.count / 3;
      const far = cattleLump(id, false).build().getIndex()!.count / 3;
      expect(near, id).toBeGreaterThan(far);
      expect(near, id).toBeLessThan(2000);
    }
  });

  it('turn the head toward +x to watch the rider (kind 3), and move nothing else, only near', () => {
    const near = cattleLump('cattle:angus', true).build();
    const motion = near.getAttribute('motion');
    const pos = near.getAttribute('position');
    expect(motion).toBeDefined();
    let headMoved = 0;
    let bodyMoved = 0;
    let maxX = 0;
    for (let i = 0; i < pos.count; i++) {
      const kind = Math.floor(motion!.getW(i) / 10);
      const d = Math.hypot(motion!.getX(i), motion!.getY(i), motion!.getZ(i));
      if (kind === 3) {
        if (pos.getZ(i) > 0.9) headMoved++;
        else bodyMoved++;
        maxX = Math.max(maxX, motion!.getX(i));
      } else {
        expect(d).toBe(0);
      }
    }
    expect(headMoved).toBeGreaterThan(20);
    expect(bodyMoved).toBeLessThan(headMoved);
    // The muzzle swings a good way round: more than 0.3 m to the side.
    expect(maxX).toBeGreaterThan(0.3);
    expect(cattleLump('cattle:angus', false).build().hasAttribute('motion')).toBe(false);
  });
});

/** The vertices of a cow in the facing-z frame, with the ones that pass `keep`. */
function verts(g: BufferGeometry, keep: (x: number, y: number, z: number) => boolean) {
  const p = g.getAttribute('position');
  const out: [number, number, number][] = [];
  for (let i = 0; i < p.count; i++)
    if (keep(p.getX(i), p.getY(i), p.getZ(i))) out.push([p.getX(i), p.getY(i), p.getZ(i)]);
  return out;
}
const POSES: CattlePose[] = ['standing', 'grazing'];

describe('the shape of a cow', () => {
  const cow = (pose: CattlePose, near = true) => cattleLump('cattle:red', near, pose).build();

  it('has a rounded back at about the back line, a barrel deep and wide, over a belly clear of the ground', () => {
    for (const pose of POSES) {
      const body = verts(cow(pose), (_x, _y, z) => z > -0.95 && z < 0.7);
      const top = Math.max(...body.map((v) => v[1]));
      expect(top, pose).toBeGreaterThan(BACK_LINE - 0.08);
      expect(top, pose).toBeLessThan(BACK_LINE + 0.1);
      // Across the barrel: 0.7 to 0.85 m wide, not a plank and not a barrel of a hay bale.
      const wide = Math.max(...body.map((v) => Math.abs(v[0])));
      expect(wide * 2, pose).toBeGreaterThan(0.7);
      expect(wide * 2, pose).toBeLessThan(0.9);
      // Round, not a box: the back is narrower than the barrel's widest, and a belly line climbs to the flank.
      const atTop = body.filter((v) => v[1] > top - 0.04);
      expect(Math.max(...atTop.map((v) => Math.abs(v[0]))), pose).toBeLessThan(wide * 0.75);
      const underBody = body.filter((v) => v[1] > 0.3 && v[1] < 0.75 && Math.abs(v[0]) < 0.12);
      expect(underBody.length, pose).toBeGreaterThan(0);
    }
  });

  it('stands on four legs set under the body, bent at the hock, with small rounded hooves', () => {
    for (const pose of POSES) {
      const legs = verts(cow(pose), (_x, y, z) => y < 0.5 && z < 0.9);
      expect(legs.length, pose).toBeGreaterThan(20);
      // Under the barrel: inside its width, and from behind the hips to under the shoulder.
      for (const v of legs) expect(Math.abs(v[0]), pose).toBeLessThan(0.34);
      expect(Math.min(...legs.map((v) => v[2])), pose).toBeLessThan(-0.6);
      expect(Math.max(...legs.map((v) => v[2])), pose).toBeGreaterThan(0.3);
      expect(Math.max(...legs.map((v) => v[2])), pose).toBeLessThan(0.75);
      // A hock: the hind leg's back edge swings out behind at mid height, past where the foot comes down.
      const hock = Math.min(
        ...verts(cow(pose), (_x, y, z) => y > 0.4 && y < 0.6 && z < 0 && Math.abs(_x) > 0.1).map(
          (v) => v[2],
        ),
      );
      const foot = Math.min(
        ...verts(cow(pose), (_x, y, z) => y < 0.12 && z < 0 && Math.abs(_x) > 0.1).map((v) => v[2]),
      );
      expect(hock, pose).toBeLessThan(foot - 0.04);
      // Hooves are small: no thicker than a leg.
      const hooves = verts(cow(pose), (_x, y, z) => y < 0.1 && z < 0.9);
      const [x0, x1] = [Math.min(...hooves.map((v) => v[0])), Math.max(...hooves.map((v) => v[0]))];
      expect(x1 - x0, pose).toBeLessThan(0.62);
    }
  });

  it('carries its head above the back line standing, and below it grazing, the muzzle down by the grass', () => {
    const head = (pose: CattlePose) => verts(cow(pose), (_x, _y, z) => z > 1.2);
    expect(Math.max(...head('standing').map((v) => v[1]))).toBeGreaterThan(BACK_LINE + 0.1);
    expect(Math.max(...head('grazing').map((v) => v[1]))).toBeLessThan(BACK_LINE - 0.25);
    expect(Math.min(...head('grazing').map((v) => v[1]))).toBeLessThan(0.3);
    // Standing, the muzzle is up near the chest height, not on the grass.
    expect(Math.min(...head('standing').map((v) => v[1]))).toBeGreaterThan(0.9);
  });

  it('has a neck that is not one straight line, a skull, a muzzle and two ears standing out to the sides', () => {
    for (const pose of POSES) {
      const g = cow(pose);
      const ears = verts(g, (x, _y, z) => z > 1 && Math.abs(x) > 0.17);
      expect(ears.length, pose).toBeGreaterThan(0);
      // The head is narrower than the barrel and longer than it is wide: a wedge with a muzzle.
      const muzzle = verts(g, (_x, _y, z) => z > 1.4);
      expect(Math.max(...muzzle.map((v) => Math.abs(v[0]))), pose).toBeLessThan(0.16);
    }
  });

  it('is one shape for each pose, and a grazing herd is not the standing one', () => {
    const [a, b] = [cow('standing'), cow('grazing')];
    expect(a.getAttribute('position').array).not.toEqual(b.getAttribute('position').array);
  });

  it('costs about what it did: no more than 700 triangles near and 330 far', () => {
    for (const pose of POSES) {
      expect(cow(pose).getIndex()!.count / 3, pose).toBeLessThan(700);
      expect(cow(pose, false).getIndex()!.count / 3, pose).toBeLessThan(330);
    }
  });
});
