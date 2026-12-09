import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { NO_SHELTER } from '../sim';
import { createRider } from './actors';
import { poseRider } from './riderPose';
import { BIKE } from './riderRound';
import { MODEL_ENTRIES } from './modelSheetPlan';
import type { RiderView } from './view';
const view = (exertion: number): RiderView => ({
  s: 0,
  d: 0,
  lean: 0,
  pedal: 0,
  effort: 'cruising',
  exertion,
  windUp: false,
  wakeHeat: 0,
  shelter: NO_SHELTER,
});
const back = (a: ReturnType<typeof createRider>) => 90 + (a.torso.rotation.x * 180) / Math.PI;
it('lowers the pushing back 11 degrees, equally for player and rival', () => {
  for (const player of [false, true]) {
    const a = createRider(1, player, 'round', 0);
    poseRider(a, view(0), 0, 0);
    const neutral = back(a);
    for (let i = 1; i <= 60; i++) poseRider(a, view(1), i / 60, 0);
    expect(neutral - back(a)).toBeCloseTo(11, 1);
  }
});
it('reaches 95% in 0.25 seconds and releases in 0.4 without a tap snapping', () => {
  const a = createRider(1, false, 'round', 0);
  poseRider(a, view(0), 0, 0);
  poseRider(a, view(1), 1 / 60, 0);
  expect(35 - back(a)).toBeGreaterThan(0);
  expect(35 - back(a)).toBeLessThan(3);
  for (let i = 2; i <= 15; i++) poseRider(a, view(1), i / 60, 0);
  expect(35 - back(a)).toBeGreaterThan(10.4);
  for (let i = 1; i <= 24; i++) poseRider(a, view(0), 0.25 + i / 60, 0);
  expect(back(a)).toBeGreaterThan(34.4);
});
it('rocks shoulders with the crank, accelerates the crank continuously and rises on climbs', () => {
  const a = createRider(1, false, 'round', 0);
  poseRider(a, view(1), 0, 0);
  poseRider(a, { ...view(1), pedal: Math.PI / 2 }, 0.1, 0);
  expect(a.torso.rotation.z).not.toBe(0);
  expect(-a.joints!.crank.rotation.x).toBeGreaterThan(Math.PI / 2);

  a.root.rotation.x = Math.atan(0.08);
  for (let i = 2; i <= 20; i++) poseRider(a, view(1), i / 10, 0);
  a.root.updateWorldMatrix(true, true);
  const p = a.joints!.body.geometry.getAttribute('position');
  const lowest = Math.min(
    ...Array.from(
      { length: p.count },
      (_, i) =>
        a.lean.worldToLocal(
          new Vector3().fromBufferAttribute(p, i).applyMatrix4(a.joints!.body.matrixWorld),
        ).y,
    ),
  );
  expect(lowest - BIKE.saddleTop[0] * a.rig!.bike).toBeGreaterThan(0.02);
});
it('samples hand and pedal contacts and closed joints throughout the push/climb blend', () => {
  for (const grade of [0, 0.04, 0.08])
    for (const style of [0, 0.5, 1]) {
      const a = createRider(1, false, 'round', style);
      a.root.rotation.x = Math.atan(grade);
      poseRider(a, view(0), 0, 0);
      for (let i = 1; i <= 36; i++) {
        poseRider(a, { ...view(i < 18 ? 1 : 0), pedal: (i * Math.PI) / 6 }, i / 60, 0);
        a.root.updateWorldMatrix(true, true);
        const vertices = a.joints!.body.geometry.getAttribute('position');
        const bottom = Math.min(
          ...Array.from(
            { length: vertices.count },
            (_, k) =>
              a.lean.worldToLocal(
                new Vector3()
                  .fromBufferAttribute(vertices, k)
                  .applyMatrix4(a.joints!.body.matrixWorld),
              ).y,
          ),
        );
        const clearance = bottom - BIKE.saddleTop[0] * a.rig!.bike;
        expect(clearance).toBeGreaterThan(-0.004);
        if (grade === 0) expect(Math.abs(clearance)).toBeLessThan(0.004);
        for (const l of a.joints!.links()) expect(l.a.distanceTo(l.b), l.name).toBeLessThan(0.005);
        for (const [j, side] of [-1, 1].entries()) {
          const g = a.rig!.grips.hoods;
          const hand = a.lean.worldToLocal(a.joints!.hands[j]!.getWorldPosition(new Vector3()));
          expect(hand.distanceTo(new Vector3(side * g[0], g[1], g[2]))).toBeLessThan(0.001);
          const pedal = a.joints!.pedals[j]!.getWorldPosition(new Vector3());
          const local = a.joints!.ankles[j]!.worldToLocal(pedal);
          expect(local.z).toBeCloseTo(-0.08 * a.rig!.shoe, 3);
        }
      }
    }
});
it('adds the three requested push sheet entries', () => {
  for (const crank of [0, 120, 240])
    expect(MODEL_ENTRIES.find((e) => e.id === `racer-near-push-${crank}`)?.ridingPose).toBe('push');
});

it('keeps the rivet and wind-up pitch unchanged even just after a push', () => {
  for (const windUp of [false, true]) {
    const fresh = createRider(1, false, 'round', 0);
    const pushed = createRider(1, false, 'round', 0);
    poseRider(pushed, view(1), 0, 0);
    const match = { ...view(1), effort: 'rivet' as const, windUp };
    poseRider(fresh, match, 1, 0);
    // Let the existing effort-state lean settle; digging must not add to it.
    for (let i = 1; i <= 180; i++) poseRider(pushed, match, i / 60, 0);
    poseRider(fresh, match, 3, 0);
    expect(pushed.torso.rotation.x).toBeCloseTo(fresh.torso.rotation.x, 6);
    expect(pushed.torso.rotation.z).toBe(0);
  }
});
it('bends and tucks the elbows and lowers the head with the chin forward', () => {
  const a = createRider(1, false, 'round', 0);
  const b = createRider(1, false, 'round', 0);
  poseRider(a, view(0), 0, 0);
  poseRider(b, view(1), 0, 0);
  const joint = (actor: typeof a, name: string) =>
    actor.joints!.links().find((l) => l.name === name)!;
  const bend = (actor: typeof a) => {
    const sh = joint(actor, 'right shoulder').a;
    const el = joint(actor, 'right elbow').a;
    const hand = joint(actor, 'right wrist').a;
    return Math.PI - sh.clone().sub(el).angleTo(hand.clone().sub(el));
  };
  a.root.updateWorldMatrix(true, true);
  b.root.updateWorldMatrix(true, true);
  const headA = a.joints!.head.getWorldPosition(new Vector3());
  const headB = b.joints!.head.getWorldPosition(new Vector3());
  expect(headB.y).toBeLessThan(headA.y);
  expect(headB.z).toBeLessThan(headA.z);
  expect(bend(b)).toBeGreaterThan(bend(a));
  expect(joint(b, 'right elbow').a.x).toBeLessThan(joint(a, 'right elbow').a.x);
});
