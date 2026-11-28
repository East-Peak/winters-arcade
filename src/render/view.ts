import type { EffortState } from '../game/readout';
import type { Shelter } from '../sim';

/** What the renderer needs to draw one frame. The game fills this in; the renderer never reads sim state. */
export interface RiderView {
  s: number;
  d: number;
  /** Roll into the corner, radians; positive leans right. */
  lean: number;
  /** Crank angle, radians. */
  pedal: number;
  /** How hard the rider is going: drives their body language. */
  effort: EffortState;
  /** Winding up to attack: out of the saddle, bike rocking. */
  windUp: boolean;
  /** 0…1: how strongly the player is sitting in this rider's wake. */
  wakeHeat: number;
  /** The shelter this rider casts in the wind (today's straight box in calm air): the wake is laid along it. */
  shelter: Shelter;
}

export interface MotoView {
  s: number;
  d: number;
  /** Within range to bust: the beacon flashes. */
  watching: boolean;
  /** −1…1: how far the ref's head is turned toward the player (0 = eyes front). */
  glare: number;
}

export interface FrameView {
  /** Index 0 is the player. */
  riders: readonly RiderView[];
  moto: MotoView;
  /** For each boost pick-up on the road, in order: has it been taken? */
  pickupsTaken: readonly boolean[];
  /** Where the surprise prime's line is, once its bell has rung; null before (and in a race with none). */
  surprise: number | null;
  /** The player's speed, m/s: widens the view as the road gets fast. */
  speed: number;
  /** Seconds since the scene started; drives idle animation only. */
  time: number;
}
