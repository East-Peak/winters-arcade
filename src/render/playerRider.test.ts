import { expect, it, vi } from 'vitest';
import { Quaternion, Vector3, type Object3D } from 'three';
import { createRider } from './actors';
import { mergeStatic } from './mergeStatic';
import { poseRider } from './riderPose';
import { NO_SHELTER } from '../sim';
import { PlayerRider } from './playerRider';
import { DEFAULT_RACER, cycleRacer, dressRacer, randomizeRacer } from './playerAppearance';
it('rebuilds only for changed cosmetics or course, releasing replaced models and retaining pose', () => {
  const player = new PlayerRider('round', 'toy');
  const first = player.update(DEFAULT_RACER, 'winters');
  first.root.position.set(1, 2, 3);
  first.root.visible = false;
  expect(player.update(DEFAULT_RACER, 'winters')).toBe(first);
  const disposed = vi.fn();
  first.wake.geometry.addEventListener('dispose', disposed);
  const choice = cycleRacer(DEFAULT_RACER, 'jersey', 1);
  const second = player.update(choice, 'berkeley');
  expect(second).not.toBe(first);
  expect(second.root.visible).toBe(false);
  expect(second.root.position.toArray()).toEqual([1, 2, 3]);
  expect(second.dressed!.jersey).not.toBe(first.dressed!.jersey);
  expect(disposed).toHaveBeenCalledTimes(1);
  const home = player.update(choice, 'winters');
  expect(home.dressed!.jersey).toBe(first.dressed!.jersey);
  player.dispose();
  player.dispose();
});

// Match scene.seat: yaw and pitch are updated independently each frame.
function seat(root: Object3D, heading: number, grade: number): void {
  root.rotation.order = 'YXZ';
  root.rotation.y = -heading;
  root.rotation.x = Math.atan(grade);
}

it.each([DEFAULT_RACER, randomizeRacer(42)])(
  'keeps player world up and heading aligned with a rival after replacing cosmetics',
  (racer) => {
    const player = new PlayerRider('round', 'toy');
    const first = player.update(DEFAULT_RACER, 'winters');
    // Reopen RACER after the scene has already seated the old player on a bend/hill.
    seat(first.root, Math.PI / 2, 0.08);
    const actor = player.update(racer, 'berkeley');
    const { kit, appearance } = dressRacer(racer, 'berkeley');
    const rival = createRider(kit, false, 'round', 'toy', appearance);
    mergeStatic(rival.root);
    for (const [heading, grade] of [
      [0, 0],
      [1.2, 0.08],
      [-2, -0.06],
    ]) {
      for (const rider of [actor, rival]) {
        seat(rider.root, heading!, grade!);
        poseRider(
          rider,
          {
            s: 0,
            d: 0,
            lean: 0.12,
            pedal: 1.2,
            effort: 'cruising',
            windUp: false,
            wakeHeat: 0,
            shelter: NO_SHELTER,
          },
          3,
          0,
        );
        rider.root.updateMatrixWorld(true);
      }
      for (const [a, b] of [
        [actor.root, rival.root],
        [actor.lean, rival.lean],
        [actor.torso, rival.torso],
        [actor.joints!.head, rival.joints!.head],
        [actor.joints!.bikeParts[0]!, rival.joints!.bikeParts[0]!],
      ]) {
        for (const axis of [new Vector3(0, 1, 0), new Vector3(0, 0, -1)]) {
          const actual = axis.clone().applyQuaternion(a!.getWorldQuaternion(new Quaternion()));
          const expected = axis.clone().applyQuaternion(b!.getWorldQuaternion(new Quaternion()));
          expect(actual.distanceTo(expected)).toBeLessThan(1e-10);
        }
      }
    }
    player.dispose();
  },
);
