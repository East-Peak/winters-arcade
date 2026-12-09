import { GAME } from '../game/config';
import { clamp, holdLaneSteer } from '../game/dynamics';
import type { Control, Race, Rider } from '../game/types';
import { bust, TUNING } from '../sim';
import { finishLine, occurrences } from '../track/course';
import { sampleAt } from '../track/query';
import { type Track } from '../track/types';
import type { BotView } from './bots';

export type IncidentKind = 'bust' | 'bale';

/** How the mistake came about: `ref` = honestly, by the rules; `forced` = the sim's own bust(). */
export type IncidentHow = 'ref' | 'forced' | 'none';

export interface Incident {
  /** Replaces the bot's steering while the mistake is being made; null = leave the bot alone. */
  steer(view: BotView): number | null;
  /** A last-resort patch applied to the race before the step (only ever the `forced` bust). */
  patch(race: Race): Race;
  how(): IncidentHow;
  fired(): boolean;
}

/** How far into the descent the bot starts looking for its moment, m past the summit. */
const START_AFTER_SUMMIT = 120;
/** The moto must be at least this close for the bust to be certain (the range is 40 m). */
const SAFE_MOTO_RANGE = 35;
/** Where the bust attempt gives up and the sim's own bust() is applied instead: this far before the line, m. */
const GIVE_UP_BEFORE_FINISH = 85;
const OVER_THE_LINE = -1;

/**
 * One planned mistake for the competent bot.
 *
 * `bust`: on the descent, once the ref is close and watching, the rider steers over the
 * yellow line and stays there until the ref busts them — the real rules, the real hold
 * and penalty. If the ref never gets there by `GIVE_UP_AT`, the sim's bust() is applied
 * to the rider and the record says `forced`.
 * `bale`: inside the first hay-bale row the rider steers hard right until they hit it.
 * Either way it happens exactly once.
 */
export function createIncident(kind: IncidentKind, track: Track): Incident {
  const summit = occurrences(track.course, 'kom')[0]?.at;
  const giveUpAt = finishLine(track.course).at - GIVE_UP_BEFORE_FINISH;
  const row = occurrences(track.course, 'bales')[0];
  // A landmark-dependent experiment is inapplicable where that landmark does not exist.
  const available = kind === 'bust' ? summit !== undefined : row !== undefined;
  let phase: 'waiting' | 'crossing' | 'done' = 'waiting';
  let how: IncidentHow = 'none';

  const steer = ({ now }: BotView): number | null => {
    const me = now.riders[0] as Rider;
    if (!available || phase === 'done') return null;
    if (kind === 'bust') {
      if (me.penalty.busts > 0) {
        phase = 'done';
        how = 'ref';
        return null;
      }
      if (phase === 'waiting') {
        const ready =
          summit !== undefined &&
          me.s >= summit + START_AFTER_SUMMIT &&
          now.moto.watching &&
          Math.abs(now.moto.offset) <= SAFE_MOTO_RANGE;
        if (!ready) return null;
        phase = 'crossing';
      }
      const { curvature } = sampleAt(track, me.s);
      return clamp((OVER_THE_LINE - me.d) * 3 + holdLaneSteer(me.v, curvature), -1, 1);
    }
    if (!row) return null;
    if (now.events.some((e) => e.type === 'crash' && e.rider === 0)) {
      phase = 'done';
      how = 'ref';
      return null;
    }
    if (phase === 'waiting') {
      if (me.s < row.from + 20 || me.s > row.to) return null;
      phase = 'crossing';
    }
    return row.side;
  };

  const patch = (race: Race): Race => {
    const me = race.riders[0] as Rider;
    if (
      !available ||
      kind !== 'bust' ||
      phase === 'done' ||
      me.s < giveUpAt ||
      me.penalty.busts > 0
    ) {
      return race;
    }
    const penalty = bust(me.penalty);
    const holdCap = Math.max(GAME.minHoldSpeed, me.v * TUNING.penalty.heldSpeedFactor);
    phase = 'done';
    how = 'forced';
    const riders = race.riders.map((r, i) =>
      i === 0 ? { ...r, penalty, holdCap, v: Math.min(r.v, holdCap) } : r,
    );
    return { ...race, riders };
  };

  return { steer, patch, how: () => how, fired: () => phase !== 'waiting' && how !== 'none' };
}

/** The bot's control with the incident's steering laid over it. */
export function withIncident(incident: Incident, view: BotView, base: Control): Control {
  const override = incident.steer(view);
  return override === null ? base : { ...base, steer: override };
}
