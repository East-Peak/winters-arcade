import { shapeWake, type RiderActor } from './actors';
import { bodyLanguage } from './body';
import { exertionOfEffort, SCENE_TORSO_PITCH, smoothExertion } from './exertion';
import { PALETTE } from './palette';
import type { RiderView } from './view';

/** The torso's seated position and forward lean, matching the rider models in actors.ts. */
export const TORSO_Y = 1.04;
export const TORSO_PITCH = SCENE_TORSO_PITCH;

/**
 * Pose one rider for a frame (everything but where it sits on the road): the roll into the
 * corner and the body language, the legs from the crank, the wake and the player marker.
 * The race scene and the rider lab both call this, so the lab shows what the race shows.
 */
export function poseRider(actor: RiderActor, r: RiderView, time: number, phase: number): void {
  const pose = bodyLanguage(r.effort, r.windUp, time, phase);
  actor.lean.rotation.z = -r.lean + pose.rock;
  actor.torso.position.y = TORSO_Y + pose.rise;
  actor.torso.rotation.x = TORSO_PITCH - pose.rise * 2.2 + pose.nod;
  // The lean follows the push: eased toward the asked amount (snapped the first time a rider is posed).
  const baseline = exertionOfEffort(r.effort);
  // The frame has no separate recovering or match flag. Rivet/wind-up retain their
  // existing poses; only extra exertion above the effort state identifies a push.
  const pushing = !r.windUp && r.effort !== 'rivet' && (r.exertion ?? baseline) > baseline;
  const asked = baseline;
  const was = actor.exertion;
  const amount = was
    ? smoothExertion(was.value, asked, Math.min(0.1, Math.max(0, time - was.time)))
    : asked;
  const dt = was ? Math.min(0.1, Math.max(0, time - was.time)) : 0;
  const previous = actor.digging;
  const ease = (current: number, target: number): number =>
    current + (target - current) * (1 - Math.exp(-dt / ((target > current ? 0.25 : 0.4) / 3)));
  const push = previous ? ease(previous.push, pushing ? 1 : 0) : pushing ? 1 : 0;
  // Road seating has already pitched the actor root uphill before this call.
  const uphill = Math.min(1, Math.max(0, (Math.tan(actor.root.rotation.x) - 0.02) / 0.06));
  const climb = previous ? ease(previous.climb, uphill) : uphill;
  const delta = previous && dt > 0 ? r.pedal - previous.pedal : 0;
  // Integrate the extra phase, rather than multiplying the absolute crank angle:
  // releasing the control must never kick the feet backward. Ignore timeline resets.
  const crank = (previous?.crank ?? 0) + (delta >= 0 && delta < Math.PI ? delta * push * 0.12 : 0);
  actor.digging = { push, climb, crank, pedal: r.pedal };
  actor.exertion = { value: amount, time: was && time < was.time ? was.time : time };
  if (actor.pedal) {
    actor.pedal(r.pedal + crank, {
      push: r.windUp || r.effort === 'rivet' ? 0 : push,
      climb,
      effort: r.effort,
      exertion: amount,
      windUp: r.windUp,
      grip: r.grip ?? 'hoods',
      lean: r.lean,
    });
  } else {
    actor.legs[0].parent?.rotation.set(Math.sin(r.pedal) * 0.75, 0, 0);
    actor.legs[1].parent?.rotation.set(Math.sin(r.pedal + Math.PI) * 0.75, 0, 0);
  }
  shapeWake(actor, r.shelter);
  actor.wakeMaterial.opacity = 0.5 + r.wakeHeat * (0.35 + 0.15 * Math.sin(time * 14));
  actor.wakeMaterial.color.setHex(r.wakeHeat > 0.02 ? PALETTE.wakeHot : PALETTE.wake);
  const marker = actor.lean.getObjectByName('marker');
  if (marker) marker.position.y = 2.5 + Math.sin(time * 5) * 0.08;
}

/**
 * Cinematic cameras on or off: no player marker cone and no draft wake chevrons (both are for the
 * chase view). Off puts them back as the race draws them: the wake on every rider but the player.
 */
export function setCinematic(actor: RiderActor, on: boolean): void {
  const marker = actor.lean.getObjectByName('marker');
  if (marker) marker.visible = !on;
  actor.wake.visible = !on && !marker;
}
