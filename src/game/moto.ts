import { TUNING } from '../sim';
import { GAME } from './config';
import { clamp } from './dynamics';
import type { Moto } from './types';

type MotoTuning = { readonly [K in keyof typeof GAME.moto]: number };

/**
 * Where the ref's patrol wants to be, as a gap ahead of the player. It swings in and
 * out along the course, so sometimes the ref is on top of you and sometimes up the
 * road — and the player can see which. Every close call tightens the patrol: suspicion
 * is shown by the moto getting closer, never by a meter.
 */
export function patrolOffset(
  playerS: number,
  suspicion: number,
  t: MotoTuning = GAME.moto,
): number {
  const swing = Math.sin((2 * Math.PI * playerS) / t.period + t.phase) * t.swing;
  return Math.max(t.minAhead, t.cruiseAhead + swing - suspicion * t.suspicionStep);
}

export function newMoto(playerS: number, t: MotoTuning = GAME.moto): Moto {
  const offset = patrolOffset(playerS, 0, t);
  return { offset, s: playerS + offset, d: t.lane, suspicion: 0, watching: false, glareLeft: 0 };
}

export interface MotoInput {
  readonly playerS: number;
  readonly playerD: number;
  /** The player is being held: come alongside. */
  readonly busting: boolean;
  readonly dt: number;
}

/** Moves the moto toward its patrol slot, or alongside the player during a bust. */
export function stepMoto(moto: Moto, input: MotoInput, t: MotoTuning = GAME.moto): Moto {
  const { playerS, playerD, busting, dt } = input;
  const wantOffset = busting ? t.alongsideAhead : patrolOffset(playerS, moto.suspicion, t);
  const wantD = busting ? playerD - t.alongsideGap : t.lane;
  // A bust is a sprint: the ref has to be at your shoulder well inside the hold (TUNING.penalty.holdTime).
  const pace = (busting ? t.bustCloseSpeed : t.closeSpeed) * dt;
  const offset = moto.offset + clamp(wantOffset - moto.offset, -pace, pace);
  const d = moto.d + clamp(wantD - moto.d, -t.lateralSpeed * dt, t.lateralSpeed * dt);
  return {
    offset,
    s: playerS + offset,
    d,
    suspicion: moto.suspicion,
    watching: Math.abs(offset) <= TUNING.centerline.motoRange,
    glareLeft: Math.max(0, moto.glareLeft - dt),
  };
}

export interface RadioInput {
  /** The player is over the yellow line right now. */
  readonly playerOver: boolean;
  /** The ref is within bust range of the player (or the rules are not judging: the lesson). */
  readonly inRange: boolean;
  readonly dt: number;
}

/**
 * What the ref hears over the radio. Riding over the line while the ref is out of range builds
 * suspicion (the other riders and the follow car pass it on); clean riding lets it fade. In
 * range the bust rules decide, so it holds still there. A pure function of the step, so a race
 * stays repeatable.
 */
export function stepSuspicion(moto: Moto, input: RadioInput, t: MotoTuning = GAME.moto): Moto {
  const { playerOver, inRange, dt } = input;
  let suspicion = moto.suspicion;
  if (!playerOver) suspicion = Math.max(0, suspicion - t.radioDecay * dt);
  else if (!inRange) suspicion = Math.min(t.maxSuspicion, suspicion + t.radioRate * dt);
  return suspicion === moto.suspicion ? moto : { ...moto, suspicion };
}

/** The ref clocks it and glares; nothing is held against the rider. */
export function glare(moto: Moto, t: MotoTuning = GAME.moto): Moto {
  return { ...moto, glareLeft: t.glareTime };
}

/** A close call: the ref clocks it, glares, and patrols closer from now on. */
export function noteCloseCall(moto: Moto, t: MotoTuning = GAME.moto): Moto {
  return { ...glare(moto, t), suspicion: moto.suspicion + 1 };
}
