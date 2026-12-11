import { sitInDrive, tempoTarget, tempoPace, type EffortMode } from './sitIn';
import { sitInRate, tickSitInEffort } from '../sim/sitInEffort';
import { centerlineProgress } from '../sim/progress';
import {
  widthGrid,
  widthBounds,
  widthLanes,
  widthCornerCap,
  resolveWidthMotion,
} from './widthRace';
import { stepFormation, formationControl, boxedState } from './gambleBlock';
import { closedPack } from './megaPack';
import { courseRules, startsFinalLap, hasCenterlineRule } from './courseRules';
import {
  COOPERATION_EFFORT,
  tickCooperationEffort,
  cooperationPower,
} from '../sim/cooperationEffort';
import { newCooperation, stepCooperation } from './cooperation';
import { leaderFreeTrack } from './leaderFree';
import {
  attack,
  canPush,
  gainMatch,
  bust,
  contextAction,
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
  CALM,
  type Wind,
  tickEffort,
  tickPenalty,
  TUNING,
} from '../sim';
import {
  finishLine,
  occurrenceIndex,
  pieces,
  roadLength,
  type CourseDefinition,
  type StartConfig,
  type Occurrence,
  type OccurrenceIndex,
} from '../track/course';
import { sampleAt } from '../track/query';
import type { Track } from '../track/types';
import { NO_WILD, type Wild } from '../track/wild';
import { INTENTS, newBrain, think, type Decision, type IntentTable } from './brain';
import { gambleOffset, refSees } from './refGamble';
import { GAME, REF_RULE, type RefRule } from './config';
import { cupBars, cupLap } from './cups';
import { abilityAt, enduranceScale } from './abilities';
import { AI } from './ai';
import { ceilingBehind, type Look } from './brake';
import { acceleration, clamp, cornerDrift, holdLaneSteer } from './dynamics';
import { gridSpot } from './grid';
import { glare, newMoto, noteCloseCall, stepMoto, stepSuspicion, tooManyCloseCalls } from './moto';
import { shippedRoster } from './field';
import type { RiderProfile } from './roster';
import { readRace } from './raceRead';
import { crosswindMark, sheltersOf, windAt } from './shelters';
import { allocate, BLOCK_LAST, NO_ALLOCATION } from './allocation';
import { raceKey } from './chance';
import { NO_MOVE, stepMove } from './move';
import { openMusette } from './musette';
import { racePrimes } from './racePrimes';
import { chaseBoost, chaseShare } from './situation';
import type { Control, Race, RaceEvent, Rider } from './types';

/** While held, the moto shepherds the rider back to this side of the line. */
const ESCORT_LANE = 0.9;
/** Unfinished riders' results are projected at no less than this speed. */
const PROJECTION_MIN_SPEED = 8;
/**
 * How long the rest of the bunch is given to reach the line after the player's race
 * ends: more than a whole run, so even a player thrown out early on the climb gets a real
 * classification. Scaled to the course: 240 s for the 2000 m of the slice.
 */
const SETTLE = { seconds: 240, perMetres: 2000 } as const;

/**
 * Race seconds before a played race is called off if it has not ended (it never gets near this):
 * 400 on the 2000 m slice, scaled to the course.
 */
export function raceCapSeconds(course: CourseDefinition): number {
  return (400 * roadLength(course)) / 2000;
}

export function settleSeconds(course: CourseDefinition): number {
  return (SETTLE.seconds * roadLength(course)) / SETTLE.perMetres;
}

function startRider(
  profile: RiderProfile,
  isPlayer: boolean,
  start: StartConfig,
  count: number,
  mega: boolean,
): Rider {
  return {
    profile,
    isPlayer,
    ...gridSpot(profile.slot, count, start, mega),
    v: start.speed,
    effort: { ...newEffort(), legs: start.legs },
    penalty: newPenalty(),
    centerline: newCenterline(),
    cut: newCutState(),
    bottlesTaken: [],
    finishTime: null,
    draft: 0,
    leader: null,
    draftTime: 0,
    holdCap: null,
    attacksUsed: 0,
    windUp: 0,
    pushing: false,
    easing: false,
    offRoad: false,
    pedal: profile.slot,
    lean: 0,
    brain: newBrain(),
  };
}

/**
 * A rolling start: the field already moving through the feed zone, the player mid-bunch. The six
 * start in a staggered file; a bigger field (`field.ts`) in rows of two or three (`grid.ts`).
 */
export function createRace(
  track: Track,
  roster?: readonly RiderProfile[],
  wind: Wind = CALM,
  wild: Wild = NO_WILD,
  refOrOptions:
    | RefRule
    | {
        refRule?: RefRule | undefined;
        cooperation?: boolean;
        seed?: number;
        effortMode?: EffortMode | undefined;
      } = {},
): Race {
  const options = typeof refOrOptions === 'string' ? { refRule: refOrOptions } : refOrOptions;
  let refRule = options.refRule ?? REF_RULE.mode;
  if (options.cooperation) track = leaderFreeTrack(track, true);
  // A closed criterium has no center line to gamble across or referee cues to show.
  if (!hasCenterlineRule(track.course)) refRule = 'classic';
  if (courseRules(track.course).shape === 'point-to-point' && track.course.laps !== 1)
    throw new RangeError('point-to-point races require one pass');
  const field = roster ?? shippedRoster(track.course);
  const riders = field.map((profile, i) =>
    startRider(
      profile,
      i === 0,
      track.course.start,
      field.length,
      closedPack(track.course, field.length),
    ),
  );
  if (track.widthProfile)
    riders.forEach((r, i) => {
      riders[i] = { ...r, ...widthGrid(track, r.profile.slot) };
    });
  const player = riders[0];
  return {
    ...(options.effortMode && { effortMode: options.effortMode }),
    ...(refRule === 'gamble' && { refRule }),
    wind,
    wild,
    ...(options.cooperation && { cooperation: newCooperation(options.seed ?? 0, riders.length) }),
    time: 0,
    riders,
    moto:
      refRule === 'gamble'
        ? {
            ...newMoto(player?.s ?? 0),
            offset: gambleOffset(player?.s ?? 0),
            s: (player?.s ?? 0) + gambleOffset(player?.s ?? 0),
            watching: refSees(gambleOffset(player?.s ?? 0)),
          }
        : newMoto(player ? player.s : 0),
    phase: 'racing',
    action: 'none',
    komsTaken: [],
    primesWon: [],
    pickups: pieces(track.course, 'cup').map((cup) => ({
      id: cup.id,
      s: cup.at,
      d: cup.d,
      taken: false,
      readyAt: 0,
    })),
    move: NO_MOVE,
    allocation: NO_ALLOCATION,
    events: [],
  };
}

interface Moved {
  blocked: boolean;
  rider: Rider;
  action: 'attack' | 'windUp' | null;
  /** Was handed a bottle this step; `boost` is whether it brought a boost (not at the carry limit). */
  bottle: { boost: boolean; occurrence: string } | null;
  /** Rode into the hay bales this step. */
  crashed: boolean;
}

/** Where the hand-up window of a feed zone is behind a rider. */
function clearOfFeed(f: Occurrence<'feed'>): number {
  return f.handUp + TUNING.feed.halfLength;
}

/**
 * Are the feed messages (or the course's opening quiet) still going at `at`? From the start of the
 * race to `quietUntil`, and from each zone's announcement through its window.
 */
function inFeedSpan(feeds: readonly Occurrence<'feed'>[], quietUntil: number, at: number): boolean {
  if (at <= quietUntil) return true;
  for (const f of feeds)
    if (at <= clearOfFeed(f) && at > f.handUp - GAME.feedAheadDistance) return true;
  return false;
}

/**
 * How long a boost lit here lasts, as a multiple of the base: `GAME.pad.boostScale` on a launch
 * pad, 1 anywhere else. Judged at ignition (a rider who winds up first: at the wind-up's end).
 */
function ignitionScale(marks: OccurrenceIndex, s: number): number {
  for (const p of marks.pad) if (s >= p.from && s <= p.to) return GAME.pad.boostScale;
  return 1;
}

/** Is there a KOM still to be ridden over? */
function komAhead(marks: OccurrenceIndex, s: number): boolean {
  for (const k of marks.kom) if (k.at > s) return true;
  return false;
}

/**
 * (AI.contactDecel, 30 m/s², is collision smoothing, not braking physics: no rider stops that
 * hard on the brakes. It spreads a bump over the last few metres instead of one frame.)
 *
 * The road slows a rider for a wheel only once the rider has no way out by steering: while a
 * full steer would still clear the wheel before contact (to within one step, ROAD_SPARE) the rider is
 * free, so a pass that was clean before braking stays clean. The cost is that a rider who
 * rides straight at a wheel is smoothed over the last stretch only.
 */
const ROAD_SPARE = -GAME.dt;
const ROAD_LOOK: Look = { spare: ROAD_SPARE };

/** The speed `r` can be down to next step when it wants `ceiling` but can shed only `decel` m/s². */
function slowTo(r: Rider, ceiling: number, decel: number): number {
  return Math.max(ceiling, r.v - decel * GAME.dt);
}

function moveRider(
  race: Race,
  index: number,
  control: Control,
  track: Track,
  marks: OccurrenceIndex,
): Moved {
  const r = race.riders[index] as Rider;
  const dt = GAME.dt;
  const { curvature, grade } = sampleAt(track, r.s);
  const { head: headwind } = windAt(race, track, r.s);
  // No shelter on the dirt: the draft is a thing of the road.
  const wake = strongestDraft(r, race.riders, TUNING.draft, sheltersOf(race, track));
  const onDirt = !track.widthProfile && Math.abs(r.d) > GAME.steering.roadEdge;
  const reduction = onDirt ? 0 : wake.reduction;
  const leaderIndex = onDirt ? null : wake.leaderIndex;
  const held = isHeld(r.penalty);

  const effortTuning = race.cooperation ? COOPERATION_EFFORT : TUNING.effort;
  let effort = r.effort;
  let bottlesTaken = r.bottlesTaken;
  let attacksUsed = r.attacksUsed;
  let windUp = r.windUp;
  let action: Moved['action'] = null;
  // The hand-up is automatic: ride through the window on the soigneurs' side and they
  // reach you (a rider the ref is holding included). An AI rider only if they want one.
  let bottle: Moved['bottle'] = null;
  let feed: Occurrence<'feed'> | undefined;
  if (r.isPlayer || r.profile.takesBottle) {
    for (const f of marks.feed) {
      if (!bottlesTaken.includes(f.occurrence) && inFeedWindow(r, { handUpS: f.handUp })) {
        feed = f;
        break;
      }
    }
  }
  if (feed) {
    // What the bag holds is the race's (one draw for every rider); a course without wild cards has
    // the plain hand-up.
    const before = effort.matches;
    effort = race.cooperation ? gainMatch(effort) : openMusette(effort, race.wild.musette);
    bottlesTaken = [...bottlesTaken, feed.occurrence];
    bottle = { boost: effort.matches > before, occurrence: feed.occurrence };
  }
  if (control.action) {
    const available = contextAction({ effort, held });
    if (available === 'attack' && r.isPlayer) {
      effort = attack(effort, effortTuning, ignitionScale(marks, r.s));
      action = 'attack';
    } else if (available === 'attack' && windUp === 0) {
      // An AI rider shows their hand first: out of the saddle for a second, then they go.
      windUp = GAME.windUpSeconds;
      action = 'windUp';
      // A prime sprint is the rider's own move: it never spends a place in the script.
      if (!control.opportunistic) attacksUsed += 1;
    } else if (!r.isPlayer && effort.matches === 0 && !control.opportunistic) {
      // Out of matches: the scripted attack is spent without one. (While winding up or
      // mid-attack it simply waits its turn.)
      attacksUsed += 1;
    }
  }
  if (windUp > 0 && action !== 'windUp') {
    windUp = windUp - dt < 1e-9 ? 0 : windUp - dt;
    if (windUp === 0 && !held) {
      const launched = attack(effort, effortTuning, ignitionScale(marks, r.s));
      if (launched !== effort) action = 'attack';
      effort = launched;
    }
  }
  // Easing off is the player's to choose; a rider held by the ref is not resting.
  const easing = control.ease === true && !held;
  // Pushing on is a choice too, and only for as long as there is something to push with.
  const pushing = control.push === true && !easing && !held && canPush(effort);
  const load = {
    grade,
    draftReduction: reduction,
    easing,
    pushing,
    endurance: enduranceScale(
      r.profile,
      GAME.abilities.on,
      GAME.abilities.spread,
      GAME.abilities.shift,
    ),
  };
  const airLoad =
    ((GAME.dynamics.drag * Math.max(0, r.v + headwind) ** 2 + GAME.dynamics.rolling) * r.v) /
    GAME.dynamics.power;
  effort =
    race.effortMode === 'sit-in'
      ? effort
      : race.cooperation
        ? tickCooperationEffort(
            effort,
            dt,
            load,
            airLoad,
            cooperationPower(effort, pushing ? GAME.push.bonus : 0),
          )
        : tickEffort(effort, dt, load);
  const penalty = tickPenalty(r.penalty, dt);

  let power = race.cooperation
    ? cooperationPower(effort, pushing ? GAME.push.bonus : 0)
    : powerMultiplier(effort) * (pushing ? 1 + GAME.push.bonus : 1);
  if (!r.isPlayer && effort.attackTimeLeft > 0 && komAhead(marks, r.s)) {
    // On the climb the bunch's attacks can be a notch softer than the player's (aiAttackShare
    // below 1): an answered attack should tow a rival, not hand them the race. The sprint for
    // the line is full gas. At the shipped aiAttackShare of 1 this branch changes nothing; note
    // that an AI attack is strength × attackPower, so a stronger rider's attack is stronger.
    const full = TUNING.effort.attackPower;
    power = (power / full) * (1 + (full - 1) * GAME.aiAttackShare);
  }
  // Catch-up help for a rider who has lost the wheel ahead (the same for everyone).
  let wheelAhead = Infinity;
  let wheelIndex = -1;
  for (let j = 0; j < race.riders.length; j++) {
    const other = race.riders[j] as Rider;
    if (other.s > r.s && other.s - r.s < wheelAhead) {
      wheelAhead = other.s - r.s;
      wheelIndex = j;
    }
  }
  // On a course with tactics, while a move is live the help (B4, ruling 13) does not carry a rider of the field
  // toward the move: not one whose wheel ahead is a member, and not one already at or ahead of the field's bunch
  // (whoever is between it and the move). Behind the bunch it still helps a dropped rider back to it.
  const { members, bunchS } = race.allocation;
  const behindMove =
    track.course.tactics === true &&
    race.move.move !== null &&
    members[index] !== true &&
    (members[wheelIndex] === true || r.s >= bunchS);
  if (!race.cooperation && !behindMove) {
    power *= chaseBoost(
      Number.isFinite(wheelAhead) ? wheelAhead / Math.max(r.v, 5) : null,
      GAME.chase,
      chaseShare(track, r.s),
    );
  }
  if (!r.isPlayer && closedPack(track.course, race.riders.length) && Math.abs(curvature) < 0.001) {
    // On open straights the bunch regroups: exposed front riders ease while the tail closes.
    const positions = race.riders
      .filter((other) => other.finishTime === null)
      .map((other) => other.s)
      .sort((a, b) => a - b);
    const middle = positions[Math.floor(positions.length / 2)] ?? r.s;
    power *= clamp(1 + (middle - r.s) * 0.04, 0.8, 1.25);
  }
  // The experiment replaces only pedal demand and its legs cost. Reuse the exact
  // road equation, abilities and draft. All riders take this same branch.
  let effortFlow;
  let sitInPower: number | undefined;
  if (race.effortMode === 'sit-in') {
    // Keep the game's existing catch-up/pack assistance in the available power.
    // It assists sustainable and deliberate effort alike; it is not extra leg work.
    const assistance = power / (powerMultiplier(effort) * (pushing ? 1 + GAME.push.bonus : 1));
    const capacity = r.profile.strength * abilityAt(r.profile, track, r.s, 0, grade) * assistance;
    const solo = tempoPace(capacity, grade, headwind, reduction);
    const target = tempoTarget(r, race.riders, solo);
    // The shared road caps force coasting for players as well as AI. Charge work
    // after recognizing that constraint, not work which the brakes immediately discard.
    const forcedCap = Math.min(
      control.cap ?? Infinity,
      ceilingBehind(r, race.riders, AI.contactDecel, ROAD_LOOK),
      track.widthProfile ? widthCornerCap(track, r.s, r.d, race.riders) : Infinity,
    );
    const drive = sitInDrive({
      v: r.v,
      grade,
      headwind,
      draft: reduction,
      capacity,
      target,
      pushing,
      boosting:
        powerMultiplier(effort) *
        (abilityAt(r.profile, track, r.s, effort.attackTimeLeft, grade) /
          abilityAt(r.profile, track, r.s, 0, grade)),
      braking: easing || forcedCap < r.v,
    });
    sitInPower = drive.power;
    const relative = drive.legPower / capacity;
    effortFlow = { rate: sitInRate(relative, load.endurance, reduction), reason: drive.reason };
    effort = tickSitInEffort(effort, dt, relative, load.endurance, reduction);
  }
  const push = acceleration(
    r.v,
    grade,
    sitInPower ??
      (easing
        ? 0
        : r.profile.strength *
          abilityAt(r.profile, track, r.s, effort.attackTimeLeft, grade) *
          power),
    reduction,
    GAME.dynamics,
    headwind,
  );
  let v = clamp(r.v + push * dt, 0, GAME.dynamics.maxSpeed);
  // Legacy Ease has a rolling floor. Opt-in Brake can stop, never propel the bike.
  if (easing)
    v = Math.max(race.effortMode === 'sit-in' ? 0 : GAME.ease.minSpeed, v - GAME.ease.brake * dt);
  // Held by the moto: the cap applies from the first step, for the whole hold.
  if (held && r.holdCap !== null) v = Math.min(v, r.holdCap);
  // Braking, never faster than a rider can: an AI rider's own ceiling (the player has none), for a
  // wheel it means to sit behind, at its braking limit; and the road's, for everyone, once a rider
  // can no longer steer clear of a slower wheel in its line, at the contact limit.
  if (!r.isPlayer && control.cap !== undefined)
    v = Math.min(v, slowTo(r, control.cap, AI.brakeDecel));
  if (track.widthProfile) v = Math.min(v, widthCornerCap(track, r.s, r.d, race.riders));
  const road = ceilingBehind(r, race.riders, AI.contactDecel, ROAD_LOOK);
  const unblockedSpeed = v;
  v = Math.min(v, slowTo(r, road, AI.contactDecel));
  const blocked = v < unblockedSpeed - 1e-8;

  let steer = held ? clamp((ESCORT_LANE - r.d) * 2, -1, 1) : clamp(control.steer, -1, 1);
  if (track.widthProfile) {
    const lanes = widthLanes(track, r.s, Math.max(18, r.v * 2));
    const target = clamp(r.d, lanes[0]!, lanes.at(-1)!);
    if (target !== r.d)
      steer = clamp((target - r.d) * AI.steerGain + holdLaneSteer(v, curvature), -1, 1);
  }
  const { speed, shoulder, roadEdge, shoulderDrag, shoulderMinSpeed } = GAME.steering;
  const boundary =
    courseRules(track.course).kind === 'criterium'
      ? Math.max(0, track.roadWidth / 2 - GAME.bump.width / 2)
      : shoulder;
  const bounds = track.widthProfile ? widthBounds(track, r.s) : { min: -boundary, max: boundary };
  let d = clamp(r.d + (steer * speed + cornerDrift(v, curvature)) * dt, bounds.min, bounds.max);
  if (track.widthProfile) d = r.d + clamp(d - r.d, -speed * dt, speed * dt);
  // Hay bales are solid: hit the row and you thump to a crawl and bounce back.
  const bales = GAME.bales;
  let row: Occurrence<'bales'> | undefined;
  for (const b of marks.bales) {
    if (r.s >= b.from && r.s <= b.to && d * b.side >= bales.wall) {
      row = b;
      break;
    }
  }
  const crashed = row !== undefined;
  if (row) {
    d = row.side * (bales.wall - bales.bounce);
    v = Math.min(v, bales.speed);
  }
  // Run wide and you are on the dirt: it scrubs speed until you steer back.
  const offRoad = !track.widthProfile && Math.abs(d) > roadEdge;
  if (offRoad && v > shoulderMinSpeed) v = Math.max(shoulderMinSpeed, v - shoulderDrag * dt);

  const { ds, cut } = track.widthProfile
    ? { ds: centerlineProgress(v, dt, curvature, d), cut: r.cut }
    : stepProgress(r.cut, { speed: v, dt, curvature, d });
  const s = r.s + ds;

  return {
    blocked,
    action,
    bottle,
    crashed,
    rider: {
      ...r,
      s,
      d,
      v,
      effort,
      penalty,
      cut,
      bottlesTaken,
      attacksUsed,
      windUp,
      pushing,
      easing,
      ...(effortFlow && { effortFlow }),
      offRoad,
      draft: reduction,
      leader: leaderIndex,
      draftTime: reduction > 0 ? r.draftTime + dt : 0,
      holdCap: isHeld(penalty) ? r.holdCap : null,
      pedal: r.pedal + (v / 2.1) * dt,
      lean: clamp(curvature * v * v * 0.022 + steer * 0.16, -0.42, 0.42),
    },
  };
}

/**
 * Held a bump length behind the wheel ahead, as `me` ended this step: never moved backward, and
 * never closer than the bump length unless it began the step already inside it (a constructed
 * race: a start, a placement), in which case it makes no ground until the wheel pulls away. Its
 * speed is the ground it was left with, the share of its step it got to ride: held to half the
 * step, it is going at half the speed. A rider who ran up to a slower wheel is therefore not left
 * with a speed its position says it cannot have, and one following at the wheel's pace loses
 * nothing. It is never left below the lesser of its own speed and the wheel's, so a rider freed
 * for little or none of its step is not stopped dead; and one step of contact never takes more
 * than `GAME.bump.maxLoss` from the speed it began with, so behind a wheel that stops dead (the
 * bales) the loss is spread over the next step or two while its position is held.
 */
function holdBehind(me: Rider, was: Rider, ahead: Rider): Rider {
  const s = Math.max(was.s, ahead.s - GAME.bump.length);
  const wanted = me.s - was.s;
  const ridden = me.v * (wanted > 0 ? (s - was.s) / wanted : 1);
  const floor = Math.max(Math.min(me.v, ahead.v), Math.min(me.v, was.v - GAME.bump.maxLoss));
  return { ...me, s, v: Math.max(ridden, floor) };
}

/**
 * Nobody rides through anybody. Two passes, each in a stated order.
 *
 * Across the road: riders who were clear of each other cannot merge into one piece of it
 * (roster order: the one further back gives way, or whoever is not the player).
 *
 * Along it: front to back by where they ended the step (level riders in roster order), each
 * rider is held a bump length behind every rider ahead of it in its line, as THAT rider was left
 * (a chain unwinds from the front: the third rider is held behind the second's resolved
 * position, not its free one). See `holdBehind`.
 */
function resolveBumps(
  riders: Rider[],
  before: readonly Rider[],
  playerRacing: boolean,
  formation: readonly number[] = [],
): void {
  const { length, width } = GAME.bump;
  // Side by side: two riders who were clear of each other across the road cannot merge
  // into the same piece of it. Both keep the line they had. Putting one rider back can
  // close the door on a third, so repeat until the bunch is settled.
  const eased = new Set<number>();
  for (let pass = 0, moved = true; moved && pass < riders.length; pass++) {
    moved = false;
    for (let i = 0; i < riders.length; i++) {
      for (let j = i + 1; j < riders.length; j++) {
        const a = riders[i] as Rider;
        const b = riders[j] as Rider;
        const wasA = (before[i] as Rider).d;
        const wasB = (before[j] as Rider).d;
        if (Math.abs(wasA - wasB) < width || (a.d === wasA && b.d === wasB)) continue;
        if (Math.abs(a.s - b.s) < length && Math.abs(a.d - b.d) < width) {
          riders[i] = { ...a, d: wasA };
          riders[j] = { ...b, d: wasB };
          moved = true;
          // …and one of them eases off so the door opens: an AI rider always gives way
          // to the player, and between AI riders the one further back does.
          // An AI rider gives way when the player steers into them — not when they are the
          // one moving across onto a player holding their line.
          // ("Steers into" = moving toward them at a real rate, not a lane-holding twitch.)
          const toward = (a.d - wasA) * Math.sign(wasB - wasA);
          const forPlayer =
            playerRacing && i === 0 && !formation.includes(j) && toward > GAME.bump.barge * GAME.dt;
          const yielder = i === 0 && formation.includes(j) ? i : forPlayer ? j : a.s < b.s ? i : j;
          if (!eased.has(yielder)) {
            eased.add(yielder);
            const easing = riders[yielder] as Rider;
            const rate = forPlayer ? GAME.bump.yield : GAME.bump.yieldAmongAi;
            riders[yielder] = { ...easing, v: Math.max(0, easing.v - rate * GAME.dt) };
          }
        }
      }
    }
  }
  const order = riders.map((_, i) => i).sort((a, b) => (riders[b]?.s ?? 0) - (riders[a]?.s ?? 0));
  for (let k = 1; k < order.length; k++) {
    const i = order[k] as number;
    let me = riders[i] as Rider;
    for (let j = 0; j < k; j++) {
      const other = riders[order[j] as number] as Rider;
      const gap = other.s - me.s;
      if (gap >= 0 && gap < length && Math.abs(other.d - me.d) < width) {
        me = holdBehind(me, before[i] as Rider, other);
      }
    }
    riders[i] = me;
  }
}

/**
 * When within this step a rider crossed `mark`, as a fraction of the step (0…1), or null
 * if they didn't. Uses positions after collisions are resolved: a rider bumped back
 * behind the mark has not crossed it.
 */
function crossing(before: number, after: number, mark: number): number | null {
  if (before >= mark || after < mark || after <= before) return null;
  return (mark - before) / (after - before);
}

/**
 * What every rider does this step, in roster order: the player's own control, and for everyone
 * else their brain's, with the brain they carry on. The one place a step's controls come from.
 */
function fieldDecisions(
  race: Race,
  player: Control,
  track: Track,
  intents: IntentTable,
): Decision[] {
  return race.riders.map((r, i) => {
    if (i === 0) return { control: player, brain: r.brain };
    const control = formationControl(race, i, track);
    return control ? { control, brain: r.brain } : think(i, race, track, intents);
  });
}

/**
 * What every rider is given for this step, in roster order: the player's own control, and for
 * everyone else their brain's. A recorder or a test sees exactly what the step rode on.
 */
export function fieldControls(
  race: Race,
  player: Control,
  track: Track,
  intents: IntentTable = INTENTS,
): Control[] {
  return fieldDecisions(race, player, track, intents).map((d) => d.control);
}

/**
 * The move and the jobs, on each whole second of race time: the race read once (never per rider),
 * the move's transition run once and the field allocated once. Between the seconds they are the
 * ones the race already holds.
 */
function tickTactics(
  race: Race,
  riders: readonly Rider[],
  time: number,
  blockUntil: number,
): Pick<Race, 'move' | 'allocation'> {
  const stepsPerSecond = Math.round(1 / GAME.dt);
  const step = Math.round(time / GAME.dt);
  if (step % stepsPerSecond !== 0) return { move: race.move, allocation: race.allocation };
  const tick = step / stepsPerSecond;
  const move = stepMove(race.move, readRace({ ...race, riders, time }), tick);
  const allocation = allocate(
    race.allocation,
    riders,
    move,
    raceKey(race.wind, race.wild),
    tick,
    blockUntil,
  );
  return { move, allocation };
}

/**
 * One fixed step of the race. With `judged` off the ref no longer watches the player:
 * that is how the rest of the bunch is ridden to the line once the player's race is over.
 */
function advance(
  race: Race,
  control: Control,
  track: Track,
  judged: boolean,
  intents: IntentTable = INTENTS,
): Race {
  const dt = GAME.dt;
  const events: RaceEvent[] = [];
  const before = race.riders;
  const { course } = track;
  const marks = occurrenceIndex(course);
  const feeds = marks.feed;
  const primes = racePrimes(marks, race.wild);

  if (race.refRule === 'gamble')
    race = { ...race, formation: stepFormation(race, finishLine(course).at - BLOCK_LAST)! };
  const decisions = fieldDecisions(race, control, track, intents);
  let impeded = false;
  let riders = before.map((_, i) => {
    const decision = decisions[i] as Decision;
    const moved = moveRider(race, i, decision.control, track, marks);
    if (i === 0) impeded = moved.blocked;
    if (moved.bottle) {
      events.push({
        type: 'grab',
        rider: i,
        boost: moved.bottle.boost,
        occurrence: moved.bottle.occurrence,
        // Only a course with a mystery musette says what was in the bag.
        ...(course.wild && { bag: race.wild.musette }),
      });
    }
    if (moved.action) events.push({ type: moved.action, rider: i });
    if (moved.crashed) events.push({ type: 'crash', rider: i });
    return decision.brain === moved.rider.brain
      ? moved.rider
      : { ...moved.rider, brain: decision.brain };
  });
  // Once the player's race is over they are just another rider on the road.
  const freePlayer = riders[0]!;
  if (track.widthProfile) riders = resolveWidthMotion(track, before, riders);
  else
    resolveBumps(
      riders,
      before,
      judged,
      race.formation?.slots.map((s) => s.index),
    );
  impeded ||= riders[0]!.s < freePlayer.s - 1e-8;
  // Contact resolution can restore a prior lane (including a displaced probe/loaded rider).
  // Closed street circuits end at the curb; only open road races have rideable shoulders.
  if (!track.widthProfile && courseRules(course).kind === 'criterium') {
    const edge = Math.max(0, track.roadWidth / 2 - GAME.bump.width / 2);
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i]!;
      if (Math.abs(r.d) > edge || r.offRoad)
        riders[i] = { ...r, d: clamp(r.d, -edge, edge), offRoad: false };
    }
  }

  let { komsTaken, primesWon } = race;
  let phase: Race['phase'] = race.phase;
  let player = riders[0] as Rider;
  const wasHeld = isHeld((before[0] as Rider).penalty);

  // The moto moves first, so the gap the ref judges is the gap the beacon shows.
  const closed = closedPack(course, riders.length);
  const leadS = Math.max(...riders.map((r) => r.s)) + 25;
  let moto = closed
    ? { ...race.moto, s: leadS, offset: leadS - player.s, d: 0, watching: false }
    : stepMoto(race.moto, {
        refRule: race.refRule ?? 'classic',
        playerS: player.s,
        playerD: player.d,
        busting: isHeld(player.penalty),
        dt,
      });

  if (judged) {
    // The yellow line. Only the player ever tests the ref.
    // The course's opening is a free lesson: before `lesson.freeUntil` the ref is out of range for
    // the rules (the line earns the glare, never a bust), and the clock restarts as it ends so
    // a rider already over the line is not busted the instant they leave it. A later feed zone
    // does not repeat the lesson: it is for the race's first minutes.
    const { freeUntil: lessonEnd, quietUntil } = course.lesson;
    if (!closed) {
      const lesson = player.s < lessonEnd;
      const leftLesson = (before[0] as Rider).s < lessonEnd && !lesson;
      const line = stepCenterline(leftLesson ? newCenterline() : player.centerline, {
        refRule: lesson ? 'classic' : (race.refRule ?? 'classic'),
        d: hasCenterlineRule(course) ? player.d : 0,
        motoDistance: lesson ? Infinity : moto.s - player.s,
        dt,
      });
      player = { ...player, centerline: line.state };
      /** The ref has you: half the speed you were caught at (never so slow you are parked), and a penalty. */
      const caught = (cause?: 'repeat'): void => {
        const penalty = bust(player.penalty);
        const holdCap = Math.max(GAME.minHoldSpeed, player.v * TUNING.penalty.heldSpeedFactor);
        player = { ...player, penalty, holdCap, v: Math.min(player.v, holdCap) };
        events.push({ type: 'bust', busts: penalty.busts, ...(cause && { cause }) });
        if (penalty.disqualified) {
          phase = 'disqualified';
          events.push({ type: 'disqualified' });
        }
      };
      if (line.event === 'closeCall') {
        // A lesson is free: the glare and the pop-up, but no tighter patrol for the rest of the race.
        moto = lesson ? glare(moto) : noteCloseCall(moto, race.time);
        events.push({ type: 'closeCall' });
        // A third close call inside the window is a bust wherever the ref is.
        if (!lesson && tooManyCloseCalls(moto) && !isHeld(player.penalty)) {
          caught('repeat');
          moto = { ...moto, closeCalls: [] };
        }
      } else if (line.event === 'offense' && !isHeld(player.penalty)) {
        caught();
      }
      // The radio: time over the line with the ref out of range builds suspicion, clean riding lets it go.
      if (race.refRule !== 'gamble')
        moto = stepSuspicion(moto, {
          playerOver: hasCenterlineRule(course) && player.d < TUNING.centerline.overLineD,
          inRange: lesson || Math.abs(moto.s - player.s) <= TUNING.centerline.motoRange,
          dt,
        });
    }
    if (wasHeld && !isHeld(player.penalty)) events.push({ type: 'released' });
    const was = (before[0] as Rider).s;
    for (const kite of marks.kite) {
      if (was < kite.at && player.s >= kite.at) {
        events.push({ type: 'lastKilometre', occurrence: kite.occurrence });
      }
    }
    // The road turns into a strong crosswind: said once, as the player rides into it.
    const crosswind = crosswindMark(track, race.wind);
    if (crosswind !== null && crossing(was, player.s, crosswind) !== null) {
      events.push({ type: 'crosswind' });
    }
    // Each feed zone: announced on the way in, and owned up to if you ride out without a bottle.
    for (const feed of feeds) {
      const { occurrence } = feed;
      if (crossing(was, player.s, feed.handUp - GAME.feedAheadDistance) !== null) {
        events.push({ type: 'feedAhead', occurrence });
      }
      if (
        !player.bottlesTaken.includes(occurrence) &&
        crossing(was, player.s, clearOfFeed(feed)) !== null
      ) {
        events.push({ type: 'missedBottle', occurrence });
      }
    }
    // "Sitting in" waits until the feed messages are over, so it never lands on them: from the
    // start of the race through the first zone, and from each later zone's announcement through
    // its window. A draft that held through says so the moment it is over.
    const drafted = player.draftTime >= GAME.draftPopupAfter;
    const justDrafted = player.draftTime - dt < GAME.draftPopupAfter;
    if (
      !inFeedSpan(feeds, quietUntil, player.s) &&
      drafted &&
      (justDrafted || inFeedSpan(feeds, quietUntil, was))
    ) {
      events.push({ type: 'sittingIn' });
    }
    riders[0] = player;
  }

  for (const top of marks.kom) {
    if (komsTaken.includes(top.occurrence)) continue;
    // First over the top takes the KOM: the earliest crossing within the step, not the furthest past.
    let first: { rider: number; at: number } | null = null;
    riders.forEach((r, i) => {
      const at = crossing((before[i] as Rider).s, r.s, top.at);
      if (at !== null && (first === null || at < first.at)) first = { rider: i, at };
    });
    const kom = first as { rider: number; at: number } | null;
    if (kom) {
      komsTaken = [...komsTaken, top.occurrence];
      // First over the top earns a match: the one way to get one back.
      const winner = riders[kom.rider] as Rider;
      const effort = gainMatch(winner.effort);
      riders[kom.rider] = { ...winner, effort };
      events.push({
        type: 'kom',
        rider: kom.rider,
        boost: effort.matches > winner.effort.matches,
        occurrence: top.occurrence,
      });
    }
  }

  // Primes: the bell when the leading rider is 300 m out, then the first rider across the line.
  const lead = (r: readonly Rider[]) => r.reduce((m, x) => Math.max(m, x.s), -Infinity);
  const leadBefore = lead(before);
  const leadAfter = lead(riders);
  const finalLapBell =
    !race.finalLapBellRung && startsFinalLap(course, leadBefore, leadAfter, race.time);
  if (finalLapBell) events.push({ type: 'finalLapBell' });
  for (const prime of primes) {
    if (crossing(leadBefore, leadAfter, prime.at - GAME.prime.announce) !== null) {
      events.push({ type: 'primeAhead', occurrence: prime.occurrence });
    }
  }
  for (const prime of primes) {
    if (primesWon.some((w) => w.occurrence === prime.occurrence)) continue;
    // Positions after the collisions, as for the KOM; a rider who is finished or out cannot win it.
    let first: { rider: number; at: number } | null = null;
    riders.forEach((r, i) => {
      if (r.finishTime !== null || r.penalty.disqualified) return;
      const at = crossing((before[i] as Rider).s, r.s, prime.at);
      if (at !== null && (first === null || at < first.at)) first = { rider: i, at };
    });
    const won = first as { rider: number; at: number } | null;
    if (won) {
      const winner = riders[won.rider] as Rider;
      let effort = winner.effort;
      for (let n = 0; n < GAME.prime.boosts; n++) effort = gainMatch(effort);
      riders[won.rider] = { ...winner, effort };
      primesWon = [...primesWon, { occurrence: prime.occurrence, rider: won.rider }];
      events.push({
        type: 'prime',
        rider: won.rider,
        boost: effort.matches > winner.effort.matches,
        occurrence: prime.occurrence,
      });
    }
  }

  // The finish counts on the last lap only (the course shows it nowhere else).
  const line = finishLine(course);
  riders.forEach((r, i) => {
    if (r.finishTime !== null) return;
    const at = crossing((before[i] as Rider).s, r.s, line.at);
    if (at === null) return;
    riders[i] = { ...r, finishTime: race.time + at * dt };
    events.push({ type: 'finish', rider: i, occurrence: line.occurrence });
  });
  player = riders[0] as Rider;
  if (player.finishTime !== null && phase === 'racing') phase = 'finished';

  // Boosts on the road. The first rider through who may take it does (the rider leading the race
  // may not, as shipped), and it comes back a few seconds later. An AI rider who gets one uses
  // it — with the usual tell.
  const now = race.time + dt;
  const lapLength = track.length;
  // Who may take a cup: the cup rule (GAME.pickups.leaderTakes, see `cupBars`).
  const barred = race.cooperation ? () => null : cupBars(riders, course);
  const pickups = race.pickups.map((pickup, index) => {
    if (pickup.taken) return now >= pickup.readyAt ? { ...pickup, taken: false } : pickup;
    let taker = -1;
    let lap = 0;
    riders.forEach((r, i) => {
      if (i === 0 && !judged) return;
      if (barred(r, i) !== null) return;
      // A rider already carrying the most they can leaves the cup where it lies.
      if (r.effort.matches >= TUNING.effort.maxMatches) return;
      const near = cupLap(course, lapLength, pickup, r);
      if (near !== null && (taker < 0 || r.s > (riders[taker] as Rider).s)) {
        taker = i;
        lap = near;
      }
    });
    if (taker < 0) return pickup;
    const rider = riders[taker] as Rider;
    const effort = gainMatch(rider.effort);
    const idle = rider.windUp === 0 && effort.attackTimeLeft <= 0;
    const windsUp = !race.cooperation && !rider.isPlayer && idle && !isHeld(rider.penalty);
    riders[taker] = { ...rider, effort, windUp: windsUp ? GAME.windUpSeconds : rider.windUp };
    events.push({ type: 'pickup', index, rider: taker, occurrence: `${pickup.id}#${lap}` });
    if (windsUp) events.push({ type: 'windUp', rider: taker });
    return { ...pickup, taken: true, readyAt: now + GAME.pickups.respawn };
  });
  player = riders[0] as Rider;

  const action = contextAction({
    effort: player.effort,
    held: isHeld(player.penalty),
  });
  const nextTime = race.time + dt;
  return {
    ...(race.effortMode && { effortMode: race.effortMode }),
    ...(race.refRule === 'gamble' && {
      refRule: race.refRule,
      formation: race.formation!,
      ...boxedState(race, riders, impeded),
    }),
    wind: race.wind,
    wild: race.wild,
    time: nextTime,
    ...((race.finalLapBellRung || finalLapBell) && { finalLapBellRung: true }),
    riders,
    moto,
    phase,
    action,
    komsTaken,
    primesWon,
    pickups,
    ...(race.cooperation
      ? {
          cooperation: stepCooperation(race.cooperation, riders, nextTime, finishLine(course).at),
          move:
            Math.floor(nextTime + 1e-6) > race.move.tick
              ? stepMove(
                  race.move,
                  readRace({ ...race, riders, time: nextTime }),
                  Math.floor(nextTime + 1e-6),
                )
              : race.move,
          allocation: NO_ALLOCATION,
        }
      : course.tactics
        ? tickTactics(race, riders, nextTime, finishLine(course).at - BLOCK_LAST)
        : { move: race.move, allocation: race.allocation }),
    events,
  };
}

/** Advances the race by one fixed step (`GAME.dt`). Pure: same race + control → same result. */
export function stepRace(
  race: Race,
  control: Control,
  track: Track,
  intents: IntentTable = INTENTS,
): Race {
  if (race.phase !== 'racing') return { ...race, events: [] };
  return advance(race, control, track, true, intents);
}

/**
 * Rides everyone still on the road to the finish under the real rules, so the
 * classification is what actually happens rather than a guess from current speeds.
 * The player's own time and penalties are already final and are not touched; their
 * rider simply rolls on in the lane, out of the ref's interest.
 */
export function settleRace(
  race: Race,
  track: Track,
  maxSeconds: number = settleSeconds(track.course),
  /** Told of every step ridden (the race before it, the race after): a lab's watcher. */
  onStep?: (before: Race, after: Race) => void,
  /** The intents the rest of the field rides with (the lab's own table, or the shipped one). */
  intents: IntentTable = INTENTS,
): Race {
  let current = race;
  for (let i = 0; i < maxSeconds / GAME.dt; i++) {
    if (current.riders.every((r) => r.finishTime !== null)) break;
    const me = current.riders[0];
    const steer = me
      ? clamp(
          (ESCORT_LANE - me.d) * 2 + holdLaneSteer(me.v, sampleAt(track, me.s).curvature),
          -1,
          1,
        )
      : 0;
    const before = current;
    current = advance(current, { steer, action: false }, track, false, intents);
    onStep?.(before, current);
  }
  const player = race.riders[0];
  const riders = current.riders.map((r, i) =>
    i === 0 && player ? { ...r, finishTime: player.finishTime, penalty: player.penalty } : r,
  );
  return { ...current, riders, phase: race.phase, events: [] };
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
 * The classification once the player's race is over. Everyone else is raced to the line
 * first (see `settleRace`); a rider who still hasn't finished after that — which the
 * course doesn't allow in practice — is placed from their speed as a last resort.
 */
export function results(race: Race, track: Track): Result[] {
  const finish = finishLine(track.course).at;
  const settled = race.phase === 'racing' ? race : settleRace(race, track);
  const placings = rankFinishers(
    settled.riders.map((r) => ({
      id: r.profile.id,
      finishTime:
        r.finishTime ??
        settled.time + Math.max(0, finish - r.s) / Math.max(r.v, PROJECTION_MIN_SPEED),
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

/**
 * The player's place on the road right now, 1-based, as the results will count it:
 * penalty seconds are time already lost, so a rider within that many seconds behind
 * is effectively ahead.
 */
export function livePlace(race: Race): number {
  const player = race.riders[0];
  if (!player) return 1;
  const owed = player.penalty.penaltySeconds;
  return 1 + race.riders.filter((r, i) => i > 0 && r.s + r.v * owed > player.s).length;
}
