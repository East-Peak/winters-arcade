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

describe('the lean eases with the push', () => {
  it('leans toward the asked effort over about 0.25 s and back over about 0.4 s, not in a snap', () => {
    const actor = createRider(1, false, 'round', 0);
    const back = (): number => (180 / Math.PI) * (Math.PI / 2 + actor.torso.rotation.x);
    poseRider(actor, view({ exertion: 0 }), 10, 0);
    const rest = back();
    // Push: the next frames at 60 Hz.
    let t = 10;
    const at: Record<string, number> = {};
    for (let i = 1; i <= 60; i++) {
      t += 1 / 60;
      poseRider(actor, view({ exertion: 1 }), t, 0);
      if (i === 3) at.early = back();
      if (i === 9) at.soon = back();
      if (i === 27) at.near = back();
    }
    expect(at.early!).toBeLessThan(rest - 0.5);
    expect(at.early!).toBeGreaterThan(rest - 8);
    expect(at.soon!).toBeLessThan(rest - 9);
    expect(back()).toBeCloseTo(rest - 11, 2);
    const deep = back();
    for (let i = 1; i <= 48; i++) {
      t += 1 / 60;
      poseRider(actor, view({ exertion: 0 }), t, 0);
    }
    expect(back()).toBeGreaterThan(rest - 1.5);
    expect(back()).toBeGreaterThan(deep);
  });

  it('starts a rider where the effort is (no lean-in at load) and gives the same lean to any rider', () => {
    const a = createRider(1, false, 'round', 0);
    const b = createRider(2, false, 'round', 0);
    poseRider(a, view({ exertion: 1 }), 5, 0);
    poseRider(b, view({ exertion: 1 }), 5, 0.7);
    expect(a.torso.rotation.x).toBeCloseTo(b.torso.rotation.x, 6);
    expect((180 / Math.PI) * (Math.PI / 2 + a.torso.rotation.x)).toBeCloseTo(24, 6);
  });
});
