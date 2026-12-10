import { Box3, BufferAttribute, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadTrack, pieces } from '../track';
import { officialFigure } from './props/officials';
import { posedAt } from './props/motionKit';
import { planRoadside, findBends } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { createTerrainField } from './terrainField';

for (const far of [false, true])
  for (const role of ['judge', 'marshal', 'referee'] as const) {
    it(`${role} ${far ? 'far' : 'near'} keeps its soles and held prop attached through the loop`, () => {
      const f = officialFigure(role, far);
      expect(f.geometry.index!.count / 3).toBeLessThan(far ? 650 : 1900);
      for (let step = 0; step <= 24; step++) {
        const p = new BufferAttribute(
          posedAt(f.geometry, 1, (1 - Math.cos((step * Math.PI) / 12)) / 2),
          3,
        );
        const box = new Box3().setFromBufferAttribute(p);
        expect(Math.abs(box.min.y)).toBeLessThan(1e-6);
        if (role !== 'referee') {
          // Grip is a vertex on the prop's centerline, transformed with exactly the arm's pivot.
          const grip = new Vector3();
          for (let i = f.gripRange[0]; i < f.gripRange[1]; i++)
            grip.add(new Vector3().fromBufferAttribute(p, i));
          grip.divideScalar(f.gripRange[1] - f.gripRange[0]);
          const hand = f.joints.hands[1].clone();
          if (role === 'marshal')
            hand
              .sub(f.joints.shoulders[1])
              .applyAxisAngle(
                new Vector3(0, 0, 1),
                (f.waveAngle * (1 - Math.cos((step * Math.PI) / 12))) / 2,
              )
              .add(f.joints.shoulders[1]);
          expect(grip.distanceTo(hand)).toBeLessThan(1e-6);
        }
      }
    });
  }
for (const id of ['winters', 'berkeley'] as const)
  it(`${id}: judge at each finish, marshals outside corners and at feed entries, all off asphalt`, () => {
    const track = loadTrack(id);
    const plan = planRoadside(track, createTerrainField(track), sceneryFor(track.course), 1.5);
    const officials = plan.placements.filter((p) => p.prop.startsWith('official:'));
    const finishes = pieces(track.course, 'finish');
    expect(officials.filter((p) => p.prop === 'official:judge').map((p) => p.s)).toEqual(
      finishes.map((p) => p.at),
    );
    for (const feed of pieces(track.course, 'feed'))
      expect(officials.some((p) => p.prop === 'official:marshal' && p.s === feed.start)).toBe(true);
    const bends = findBends(track, 0, track.length, 3, 250);
    for (const bend of bends)
      expect(officials.some((p) => p.s === bend.peak && Math.sign(p.lateral) === -bend.turn)).toBe(
        true,
      );
    expect(officials.some((p) => p.prop === 'official:referee')).toBe(true);
    for (const p of officials) expect(Math.abs(p.lateral) - 2.5).toBeGreaterThan(3.5);
  });

it('builds a visible whistle, lanyard and forward pointing arm', () => {
  for (const far of [false, true]) {
    const f = officialFigure('referee', far);
    const hand = f.joints.hands[1],
      shoulder = f.joints.shoulders[1];
    expect(shoulder.z - hand.z).toBeGreaterThan(0.5);
    expect(Math.abs(hand.y - shoulder.y)).toBeLessThan(0.025);
    const p = f.geometry.getAttribute('position');
    const accessory = new Box3();
    for (let i = f.gripRange[0]; i < p.count; i++)
      accessory.expandByPoint(new Vector3().fromBufferAttribute(p, i));
    expect(accessory.max.y - accessory.min.y).toBeGreaterThan(0.2);
    expect(accessory.min.z).toBeLessThan(-0.19);
    expect(accessory.max.y - shoulder.y).toBeGreaterThan(0.06);
    expect(accessory.max.y - shoulder.y).toBeLessThan(0.13);
  }
});

it('batches officials in the existing people stream with motion only near', async () => {
  const { PropBuilder } = await import('./props/propKit');
  const { officialProps } = await import('./props/officials');
  const b = new PropBuilder();
  officialProps.forEach((p) => p.build(b));
  expect(b.figures).toHaveLength(3);
  expect(b.bakeFigures()!.hasAttribute('motion')).toBe(true);
  expect(b.bakeFigures(true)!.hasAttribute('motion')).toBe(false);
  expect(b.bakeFigures()!.index!.count / 3).toBeLessThanOrEqual(4990 * 1.03);
});

it('keeps actual posed vertices outside the road edge on both courses', async () => {
  const { PERSON_SCALE } = await import('./personBody');
  const { toWorld } = await import('../track');
  for (const id of ['winters', 'berkeley'] as const) {
    const track = loadTrack(id);
    const plan = planRoadside(track, createTerrainField(track), sceneryFor(track.course), 1.5);
    for (const place of plan.placements.filter((p) => p.prop.startsWith('official:'))) {
      const role = place.prop.slice(9) as 'judge' | 'marshal' | 'referee';
      const normal = toWorld(track, place.s, 0).heading;
      for (const far of [false, true])
        for (const phase of [0, 0.25, 0.5, 0.75, 1]) {
          const f = officialFigure(role, far);
          const p = new BufferAttribute(posedAt(f.geometry, 1, phase), 3);
          for (let i = 0; i < p.count; i++) {
            const v = new Vector3()
              .fromBufferAttribute(p, i)
              .multiplyScalar(PERSON_SCALE)
              .applyAxisAngle(new Vector3(0, 1, 0), place.yaw + Math.PI);
            const lateral = place.lateral + v.x * Math.cos(normal) + v.z * Math.sin(normal);
            expect(Math.abs(lateral), `${id} ${place.prop} ${place.s}`).toBeGreaterThan(3.5);
          }
        }
    }
  }
});

it('stands the Winters finish crew beyond the existing course tape', () => {
  const track = loadTrack('winters');
  const plan = planRoadside(track, createTerrainField(track), sceneryFor(track.course), 1.5);
  const finish = pieces(track.course, 'finish')[0]!.at;
  const crew = plan.placements.filter(
    (p) => p.prop === 'official:judge' || p.prop === 'official:referee',
  );
  const tape = plan.placements.filter(
    (p) => p.prop === 'courseTape' && Math.abs(p.s - finish) < 40,
  );
  expect(tape.length).toBeGreaterThan(0);
  for (const person of crew)
    for (const rail of tape)
      if (Math.sign(person.lateral) === Math.sign(rail.lateral))
        expect(Math.abs(person.lateral) - Math.abs(rail.lateral)).toBeGreaterThanOrEqual(1.5);
});

it('anchors both lanyard ends on the shirt surface at both LODs', () => {
  for (const far of [false, true]) {
    const f = officialFigure('referee', far);
    const p = f.geometry.getAttribute('position');
    const sides = far ? 4 : 6;
    for (let end = 0; end < 2; end++) {
      const center = new Vector3();
      for (let k = 0; k < sides; k++)
        center.add(new Vector3().fromBufferAttribute(p, f.gripRange[0] + end * 2 * sides + k));
      center.divideScalar(sides);
      let closest = Infinity;
      for (let i = f.joints.surfaces.torso[0]; i < f.joints.surfaces.torso[1]; i++)
        closest = Math.min(closest, center.distanceTo(new Vector3().fromBufferAttribute(p, i)));
      expect(closest).toBeLessThan(1e-6);
    }
  }
});
