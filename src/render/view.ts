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
  /**
   * The effort asked right now, 0 to 1 (1 while pushing on or attacking; the state's own level
   * otherwise). The renderer eases the rider's lean toward it; absent, the effort state's level.
   */
  exertion?: number;
  /** Winding up to attack: out of the saddle, bike rocking. */
  windUp: boolean;
  /** 0…1: how strongly the player is sitting in this rider's wake. */
  wakeHeat: number;
  /** Hands in the drops instead of on the hoods. The race never sets it; the rider lab does. */
  grip?: 'hoods' | 'drops';
  /** The shelter this rider casts in the wind (today's straight box in calm air): the wake is laid along it. */
  shelter: Shelter;
}

/** How a rider sits, for models that pose their own body (the round one). */
export interface Posture {
  /** Render-only digging-in and climb blends, each 0 to 1. */
  push?: number;
  climb?: number;
  effort: EffortState;
  /** How hard, 0 to 1, as the body shows it now (smoothed): the lean. Absent, the effort state's level. */
  exertion?: number;
  windUp: boolean;
  /** Where the hands are: on the brake hoods (the race always), or down in the drops (the lab). */
  grip: 'hoods' | 'drops';
  /** Roll into the corner: the inside knee points out. */
  lean: number;
}

export interface MotoView {
  s: number;
  d: number;
  /** Within range to bust: the beacon flashes. */
  watching: boolean;
  /** −1…1: how far the ref's head is turned toward the player (0 = eyes front). */
  glare: number;
}

/**
 * How a cup is shown. On the road it is `solid`, or a `ghost` while the cup rule keeps it from the
 * player; `back` is the seconds since it was last put back (it eases in). Taken, it is
 * `respawning`: `progress` runs 0 to 1 over the respawn time.
 */
export type CupView =
  | { readonly kind: 'solid' | 'ghost'; readonly back: number }
  | { readonly kind: 'respawning'; readonly progress: number };

export interface FrameView {
  /** Opt-in display cues only. Absent in classic mode. */
  ref?:
    { readonly state: 'CLEAR' | 'APPROACHING' | 'WATCHING'; readonly danger: boolean } | undefined;
  /** Index 0 is the player. */
  riders: readonly RiderView[];
  moto: MotoView;
  /** For each boost pick-up on the road, in order: how it is shown. A cup is never hidden. */
  cups: readonly CupView[];
  /** Where the surprise prime's line is, once its bell has rung; null before (and in a race with none). */
  surprise: number | null;
  /** The player's speed, m/s: widens the view as the road gets fast. */
  speed: number;
  /** Seconds since the scene started; drives idle animation only. */
  time: number;
}
