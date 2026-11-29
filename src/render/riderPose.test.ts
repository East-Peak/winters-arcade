import { describe, expect, it } from 'vitest';
import { NO_SHELTER } from '../sim';
import { createRider } from './actors';
import { poseRider, setCinematic, TORSO_PITCH, TORSO_Y } from './riderPose';
import type { RiderView } from './view';

const view = (over: Partial<RiderView> = {}): RiderView => ({
  s: 0,
  d: 0,
  lean: 0.1,
  pedal: 1.2,
  effort: 'cruising',
  windUp: false,
  wakeHeat: 0,
  shelter: NO_SHELTER,
  ...over,
});

describe('poseRider on the default model', () => {
  it('seats the torso and swings the hip pivots with the crank, as the scene always has', () => {
    const actor = createRider(1, false);
    poseRider(actor, view(), 3, 0);
    expect(actor.torso.position.y).toBeCloseTo(TORSO_Y);
    expect(actor.torso.rotation.x).toBeCloseTo(TORSO_PITCH);
    expect(actor.lean.rotation.z).toBeCloseTo(-0.1);
    expect(actor.legs[0].parent?.rotation.x).toBeCloseTo(Math.sin(1.2) * 0.75);
    expect(actor.legs[1].parent?.rotation.x).toBeCloseTo(Math.sin(1.2 + Math.PI) * 0.75);
  });

  it('lifts out of the saddle on a wind-up', () => {
    const actor = createRider(1, false);
    poseRider(actor, view({ windUp: true }), 3, 0);
    expect(actor.torso.position.y).toBeGreaterThan(TORSO_Y + 0.1);
  });

  it('bobs the player marker and heats the wake', () => {
    const actor = createRider(0, true);
    poseRider(actor, view({ wakeHeat: 1 }), 0.3, 0);
    expect(actor.lean.getObjectByName('marker')?.position.y).toBeCloseTo(
      2.5 + Math.sin(0.3 * 5) * 0.08,
    );
    expect(actor.wakeMaterial.opacity).toBeGreaterThan(0.5);
  });
});

describe('poseRider on the round model', () => {
  it('hands the crank angle to the model instead of swinging the hips', () => {
    const actor = createRider(1, false, 'round');
    poseRider(actor, view({ pedal: 2 }), 3, 0);
    expect(actor.joints!.crank.rotation.x).toBeCloseTo(-2);
    expect(actor.legs[0].parent?.rotation.x).not.toBeCloseTo(Math.sin(2) * 0.75);
  });
});

describe('setCinematic', () => {
  it('hides the player marker cone and the draft wake, keeps them hidden through posing, and puts them back', () => {
    const player = createRider(0, true);
    setCinematic(player, true);
    expect(player.lean.getObjectByName('marker')?.visible).toBe(false);
    const other = createRider(1, false);
    expect(other.wake.visible).toBe(true);
    setCinematic(other, true);
    expect(other.wake.visible).toBe(false);
    poseRider(other, view({ wakeHeat: 1 }), 1, 0);
    expect(other.wake.visible).toBe(false);
    setCinematic(other, false);
    expect(other.wake.visible).toBe(true);
    setCinematic(player, false);
    expect(player.lean.getObjectByName('marker')?.visible).toBe(true);
    expect(player.wake.visible).toBe(false); // the player never shows a wake
  });
});
