import type { EffortState } from '../game/readout';

export interface BodyPose {
  /** Extra roll of bike and rider, radians: the bike being thrown side to side. */
  rock: number;
  /** How far the torso lifts off the saddle, metres. */
  rise: number;
  /** Extra forward pitch of the torso, radians: the head bobbing. */
  nod: number;
}

const STILL: BodyPose = { rock: 0, rise: 0, nod: 0 };

/**
 * How a rider carries themselves, so the bunch can be read the way it is in a real race:
 * smooth and seated when sitting on, a little shoulder movement when working, the head
 * going when on the rivet — and out of the saddle, bike rocking, in the second before an
 * attack. A pure function of time; `phase` gives each rider their own rhythm.
 */
export function bodyLanguage(
  effort: EffortState,
  windUp: boolean,
  time: number,
  phase: number,
): BodyPose {
  if (windUp) {
    return {
      rock: Math.sin(time * 15 + phase) * 0.24,
      rise: 0.14,
      nod: Math.sin(time * 15 + phase) * 0.05,
    };
  }
  if (effort === 'rivet') {
    return {
      rock: Math.sin(time * 9 + phase) * 0.07,
      rise: 0,
      nod: Math.sin(time * 9 + phase + 1) * 0.08,
    };
  }
  if (effort === 'working') {
    return { rock: Math.sin(time * 6 + phase) * 0.03, rise: 0, nod: 0 };
  }
  return STILL;
}
