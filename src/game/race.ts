import {
  attack,
  bust,
  contextAction,
  drinkBottle,
  inFeedWindow,
  isHeld,
  newCenterline,
  newCutState,
  newEffort,
  newPenalty,
  powerMultiplier,
  rankFinishers,
  stepCenterline,
  stepProgress,
  strongestDraft,
  tickEffort,
  tickPenalty,
  TUNING,
} from '../sim';
import { sampleAt, type Track } from '../track';
import { aiControl } from './ai';
import { GAME } from './config';
import { acceleration, clamp, cornerDrift } from './dynamics';
import { newMoto, noteCloseCall, stepMoto } from './moto';
import { ROSTER, type RiderProfile } from './roster';
import type { Control, Race, RaceEvent, Rider } from './types';

/** While held, the moto shepherds the rider back to this side of the line. */
const ESCORT_LANE = 0.9;
/** Unfinished riders' results are projected at no less than this speed. */
const PROJECTION_MIN_SPEED = 8;

function startRider(profile: RiderProfile, isPlayer: boolean): Rider {
  const { start } = GAME;
  return {
    profile,
    isPlayer,
    s: start.leaderS - profile.slot * start.rowGap,
    d: profile.slot % 2 === 0 ? 1.3 : 2.3,
    v: start.speed,
    effort: { ...newEffort(), legs: start.legs },
    penalty: newPenalty(),
    centerline: newCenterline(),
    cut: newCutState(),
    bottleTaken: false,
    finishTime: null,
    draft: 0,
    leader: null,
    draftTime: 0,
    holdCap: null,
    attacksUsed: 0,
    pedal: profile.slot,
    lean: 0,
  };
}

/** A rolling start: six riders already moving through the feed zone, the player mid-bunch. */
export function createRace(roster: readonly RiderProfile[] = ROSTER): Race {
  const riders = roster.map((profile, i) => startRider(profile, i === 0));
  const player = riders[0];
  return {
    time: 0,
    riders,
    moto: newMoto(player ? player.s : 0),
    phase: 'racing',
    action: 'none',
    komTaken: false,
    events: [],
  };
}

interface Moved {
  rider: Rider;
  action: 'grab' | 'attack' | null;
}

function moveRider(race: Race, index: number, control: Control, track: Track): Moved {
  const r = race.riders[index] as Rider;
  const dt = GAME.dt;
  const { curvature, grade } = sampleAt(track, r.s);
  const { reduction, leaderIndex } = strongestDraft(r, race.riders);
  const held = isHeld(r.penalty);

  let effort = r.effort;
  let bottleTaken = r.bottleTaken;
  let attacksUsed = r.attacksUsed;
  let action: Moved['action'] = null;
  if (control.action) {
    const available = contextAction({
      inFeedWindow: inFeedWindow(r, { handUpS: track.landmarks.feedHandUp }),
      bottleTaken,
      effort,
      held,
    });
    if (available === 'grab') {
      effort = drinkBottle(effort);
      bottleTaken = true;
      action = 'grab';
    } else if (available === 'attack') {
      effort = attack(effort);
      action = 'attack';
    }
    // A scripted AI attack is spent whether or not a match was left to burn.
    if (!r.isPlayer && available !== 'grab') attacksUsed += 1;
  }
  effort = tickEffort(effort, dt, { grade, draftReduction: reduction });
  const penalty = tickPenalty(r.penalty, dt);

  const push = acceleration(r.v, grade, r.profile.strength * powerMultiplier(effort), reduction);
  let v = clamp(r.v + push * dt, 0, GAME.dynamics.maxSpeed);
  if (held && r.holdCap !== null)
    v = Math.min(v, Math.max(r.holdCap, r.v - GAME.dynamics.holdBraking * dt));

  const steer = held ? clamp((ESCORT_LANE - r.d) * 2, -1, 1) : clamp(control.steer, -1, 1);
  const { speed, limit } = GAME.steering;
  const d = clamp(r.d + (steer * speed + cornerDrift(v, curvature)) * dt, -limit, limit);

  const { ds, cut } = stepProgress(r.cut, { speed: v, dt, curvature, d });
  const s = r.s + ds;
  const finish = track.landmarks.finish;
  const finishTime =
    r.finishTime ?? (s >= finish && ds > 0 ? race.time + (dt * (finish - r.s)) / ds : null);

  return {
    action,
    rider: {
      ...r,
      s,
      d,
      v,
      effort,
      penalty,
      cut,
      bottleTaken,
      attacksUsed,
      finishTime,
      draft: reduction,
      leader: leaderIndex,
      draftTime: reduction > 0 ? r.draftTime + dt : 0,
      holdCap: isHeld(penalty) ? r.holdCap : null,
      pedal: r.pedal + (v / 2.1) * dt,
      lean: clamp(curvature * v * v * 0.022 + steer * 0.16, -0.42, 0.42),
    },
  };
}

/** Nobody rides through anybody: a rider who runs up a wheel is held behind it. */
function resolveBumps(riders: Rider[]): void {
  const { length, width } = GAME.bump;
  const order = riders.map((_, i) => i).sort((a, b) => (riders[b]?.s ?? 0) - (riders[a]?.s ?? 0));
  for (let k = 1; k < order.length; k++) {
    const i = order[k] as number;
    let me = riders[i] as Rider;
    for (let j = 0; j < k; j++) {
      const other = riders[order[j] as number] as Rider;
      const gap = other.s - me.s;
      if (gap < length && Math.abs(other.d - me.d) < width) {
        me = { ...me, s: other.s - length, v: Math.min(me.v, other.v) };
      }
    }
    riders[i] = me;
  }
}

/** Advances the race by one fixed step (`GAME.dt`). Pure: same race + control → same result. */
export function stepRace(race: Race, control: Control, track: Track): Race {
  if (race.phase !== 'racing') return { ...race, events: [] };
  const dt = GAME.dt;
  const events: RaceEvent[] = [];
  const before = race.riders;

  const riders = before.map((_, i) => {
    const moved = moveRider(race, i, i === 0 ? control : aiControl(i, race, track), track);
    if (moved.action) events.push({ type: moved.action, rider: i });
    return moved.rider;
  });
  resolveBumps(riders);

  let { moto, komTaken } = race;
  let phase: Race['phase'] = race.phase;
  let player = riders[0] as Rider;
  const wasHeld = isHeld((before[0] as Rider).penalty);

  // The yellow line. Only the player ever tests the ref.
  const line = stepCenterline(player.centerline, {
    d: player.d,
    motoDistance: moto.s - player.s,
    dt,
  });
  player = { ...player, centerline: line.state };
  if (line.event === 'closeCall') {
    moto = noteCloseCall(moto);
    events.push({ type: 'closeCall' });
  } else if (line.event === 'offense' && !isHeld(player.penalty)) {
    const penalty = bust(player.penalty);
    player = { ...player, penalty, holdCap: player.v * TUNING.penalty.heldSpeedFactor };
    events.push({ type: 'bust', busts: penalty.busts });
    if (penalty.disqualified) {
      phase = 'disqualified';
      events.push({ type: 'disqualified' });
    }
  }
  if (wasHeld && !isHeld(player.penalty)) events.push({ type: 'released' });
  if (player.draftTime >= GAME.draftPopupAfter && player.draftTime - dt < GAME.draftPopupAfter) {
    events.push({ type: 'sittingIn' });
  }
  riders[0] = player;

  if (!komTaken) {
    // First over the top takes the KOM; the bunch is sorted by who got there soonest.
    const over = riders
      .map((r, i) => ({ i, s: r.s }))
      .filter(
        ({ s, i }) =>
          s >= track.landmarks.summit && (before[i] as Rider).s < track.landmarks.summit,
      )
      .sort((a, b) => b.s - a.s)[0];
    if (over) {
      komTaken = true;
      events.push({ type: 'kom', rider: over.i });
    }
  }
  riders.forEach((r, i) => {
    if (r.finishTime !== null && (before[i] as Rider).finishTime === null)
      events.push({ type: 'finish', rider: i });
  });
  if (player.finishTime !== null && phase === 'racing') phase = 'finished';

  moto = stepMoto(moto, {
    playerS: player.s,
    playerD: player.d,
    busting: isHeld(player.penalty),
    dt,
  });

  const action = contextAction({
    inFeedWindow: inFeedWindow(player, { handUpS: track.landmarks.feedHandUp }),
    bottleTaken: player.bottleTaken,
    effort: player.effort,
    held: isHeld(player.penalty),
  });
  return { time: race.time + dt, riders, moto, phase, action, komTaken, events };
}

export interface Result {
  readonly id: string;
  readonly name: string;
  readonly isPlayer: boolean;
  readonly place: number;
  /** Finish time including penalties, or null for a DQ. */
  readonly totalTime: number | null;
  readonly penaltySeconds: number;
  readonly status: 'finished' | 'dnf' | 'dq';
}

/**
 * The classification at the moment the player's race ends. Riders still on the road
 * are placed by where they would finish at their current speed, so the results screen
 * can appear the instant the player crosses the line.
 */
export function results(race: Race, track: Track): Result[] {
  const finish = track.landmarks.finish;
  const placings = rankFinishers(
    race.riders.map((r) => ({
      id: r.profile.id,
      finishTime:
        r.finishTime ?? race.time + Math.max(0, finish - r.s) / Math.max(r.v, PROJECTION_MIN_SPEED),
      penaltySeconds: r.penalty.penaltySeconds,
      disqualified: r.penalty.disqualified,
    })),
  );
  return placings.map((p) => {
    const rider = race.riders.find((r) => r.profile.id === p.id) as Rider;
    return {
      id: p.id,
      name: rider.profile.name,
      isPlayer: rider.isPlayer,
      place: p.place,
      totalTime: p.totalTime,
      penaltySeconds: rider.penalty.penaltySeconds,
      status: p.status,
    };
  });
}

/** The player's live position in the bunch, 1-based, by distance covered. */
export function livePlace(race: Race): number {
  const player = race.riders[0];
  if (!player) return 1;
  return 1 + race.riders.filter((r) => r.s > player.s).length;
}
