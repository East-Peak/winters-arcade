import { GAME } from '../game/config';
import { clamp, holdLaneSteer } from '../game/dynamics';
import { sheltersOf } from '../game/shelters';
import type { Control, Race, Rider } from '../game/types';
import { NO_SHELTER, shelterLane, TUNING } from '../sim';
import { racePrimes } from '../game/racePrimes';
import {
  finishLine,
  nextAhead,
  nextShowingAhead,
  occurrenceIndex,
  occurrences,
} from '../track/course';
import { sampleAt } from '../track/query';
import { type Track } from '../track/types';
import { createRng } from './rng';
import { LAB, pushRestart } from './policy';

/**
 * What a player at the controls can use. `seen` is the race as it was `delaySteps` ago:
 * the world (the field, the cups, the moto, the prompt on the button) arrives that late.
 * `now` is only for what the rider feels in the legs: where they are, how fast, their
 * Legs and boosts. A bot acts on nothing else and only through `Control`.
 */
export interface BotView {
  readonly now: Race;
  readonly seen: Race;
  readonly track: Track;
}

export interface BotInstance {
  /** How stale `seen` is, in fixed steps (the persona's reaction time). */
  readonly delaySteps: number;
  act(view: BotView): Control;
}

export type PushStyle = 'random' | 'someClimb' | 'ramps';
export type BoostStyle = 'random' | 'prompted' | 'sprint' | 'stack';

/** Everything that makes one rider a first-timer and another an expert. */
export interface Skill {
  /** Mean reaction time, ms; each race jitters it by ±20%. */
  readonly reactionMs: number;
  /** Steer per metre of lane error. */
  readonly steerGain: number;
  /** Share of the corner's push the rider leans against in advance (1 = all of it). */
  readonly feedForward: number;
  /** Per-step steering noise, sd in stick units. */
  readonly steerNoise: number;
  /** Lane wander: an Ornstein–Uhlenbeck walk, sd in metres and time constant in seconds. */
  readonly wanderSd: number;
  readonly wanderTau: number;
  readonly laneCentre: number;
  /** Chance that a press the rider means to make is dropped (they retry shortly). */
  readonly missPress: number;
  /** Shortest gap between two of the rider's presses, s. */
  readonly pressGap: number;
  /** Chance the rider goes for the bottle at all. */
  readonly bottleChance: number;
  /**
   * Rides in the draft of the wheel ahead: null = never. `slack` is how far the lane may
   * stray from the wheel's (0 = its exact lane); a wheel is worth taking if it is no more than
   * `lateral + lateralPerMetre × gap` to one side; `holdOut` is how long, in seconds, the rider
   * sits within 3 m of the wheel (closing on it, held at its speed) before pulling out to pass.
   */
  readonly wheel: null | {
    readonly slack: number;
    readonly lateral: number;
    readonly lateralPerMetre: number;
    readonly holdOut: number;
  };
  /** Cups worth steering for: nearer than `ahead` metres and no more than `across` m to one side. */
  readonly cups: null | { readonly ahead: number; readonly across: number };
  /** Lane on the inside of a right-hand and of a left-hand bend; null = ignores bends. */
  readonly corner: null | { readonly right: number; readonly left: number };
  /** The least lateral position the rider will aim for (keeps them off the yellow line). */
  readonly minLane: number;
  readonly push: PushStyle;
  readonly boost: BoostStyle;
  /** Boosts held back for the sprint when answering attacks. */
  readonly reserve: number;
  /** Goes for the KOM boost. */
  readonly kom: boolean;
  /**
   * Sprints for a prime (on a course that has them): decided once at the bell, when the leader is
   * 300 m out. The rider sprints if it holds at least `minBoosts` (a boost to spare, above what it
   * keeps for the finish) and is within `field` m of the front. null = never.
   */
  readonly primes: null | { readonly minBoosts: number; readonly field: number };
  /**
   * Lights a boost it was about to light within `reach` m before a launch pad on the pad instead
   * (a boost lit on a pad lasts half as long again). null = lights it wherever it is.
   */
  readonly pads: null | { readonly reach: number };
}

/** Lab-only: the rider simply doesn't use a mechanic. Everything is done through the controls. */
export interface AblationFlags {
  readonly noDraft?: boolean;
  readonly noPush?: boolean;
  readonly noBoost?: boolean;
  readonly noCups?: boolean;
  readonly noCut?: boolean;
  /**
   * What the rider does about primes: 'sprint' lights one boost `GAME.prime.sprintLead` metres
   * before the course's first prime (once, if it holds one and is not already burning, whatever the
   * persona); 'ignore' never sprints for one; absent, the persona's own habit (`Skill.primes`)
   * for every prime. The rider takes the prize if it is first across, either way: it is automatic.
   */
  readonly prime?: 'sprint' | 'ignore';
}

const LANE_MAX = 3.3;
/** How far to one side of a wake a rider keeps when they refuse to sit in it, m. */
const WAKE_CLEAR = 1.1;
/** How far to one side of a cup a rider keeps when they refuse to take it, m. */
const CUP_CLEAR = 1.3;
/** A rider pulling out to pass rides this far to one side of the wheel, m (outside its 0.8 m wake). */
const PASS_OFFSET = 1.3;
/** A pass that has not been completed after this long is given up, s. */
const PASS_TIMEOUT = 8;
/** Closer than this behind a wheel the rider stops pushing: the middle of the draft is further back. */
const DRAFT_EASE_GAP = 3;
/** The wheel ahead is worth following up to this far, m. */
const WHEEL_RANGE = 12;
/** A boost meant for a pad is lit when its ignition is this far into the pad, m. */
const PAD_MARGIN = 10;
/** An attack answered no more than this far ahead of the rider, m. */
const ATTACK_RANGE = 25;
/** A casual rider taught the new tempo control follows only obvious nearby wheels,
 * and waits longer than the skilled riders before trying to get around one. */
const SIT_IN_CASUAL_WHEEL = { slack: 0.3, lateral: 0.5, lateralPerMetre: 0.025, holdOut: 1.5 };

interface Seen {
  readonly gap: number;
  readonly rider: Rider;
  /**
   * The lane that shelters a rider behind this one: its own lane in calm air, swung downwind in a
   * crosswind (the shelter rule's own function, so the bot sits where the rules shelter it).
   */
  readonly lane: number;
  /** Whether that lane is worth taking: always in calm air; in the wind, only if the shelter reaches the road. */
  readonly reachable: boolean;
}

/** Riders up the road from `me`, nearest first. */
function ridersAhead(race: Race, me: Rider, track: Track, minLane: number): Seen[] {
  const shelters = sheltersOf(race, track);
  return race.riders
    .map((rider, i) => ({ rider, i }))
    .filter(({ rider }) => rider !== me && rider.s > me.s)
    .map(({ rider, i }) => {
      const gap = rider.s - me.s;
      if (!shelters || TUNING.wind.followShelter !== 1) {
        return { gap, rider, lane: rider.d, reachable: true };
      }
      // The shelter has a width: aim inside where it overlaps the legal lane.
      const aim = shelterLane(rider.d, gap, shelters[i] ?? NO_SHELTER, minLane, LANE_MAX);
      return { gap, rider, lane: aim ?? rider.d, reachable: aim !== null };
    })
    .sort((a, b) => a.gap - b.gap);
}

function attacking(r: Rider): boolean {
  return r.windUp > 0 || r.effort.attackTimeLeft > 0;
}

/** Steps the lane target to the nearest side of `d`, `clear` m away, if it is in the way. */
function stepAside(target: number, d: number, clear: number, lo: number): number {
  if (Math.abs(target - d) >= clear) return target;
  const left = d - clear;
  const right = d + clear;
  const canLeft = left >= lo;
  const canRight = right <= LANE_MAX;
  if (canLeft && canRight) return Math.abs(left - target) < Math.abs(right - target) ? left : right;
  if (canLeft) return left;
  if (canRight) return right;
  return target;
}

/**
 * The human-shaped policy all four personas share. What differs is `Skill`: how stale the
 * bot's picture of the road is, how well it holds a line, whether it thinks to follow a
 * wheel, grab a cup, cut a corner, save its boosts. Each source of randomness has its
 * own seeded stream, drawn at a fixed rate, so two variants of one race (an ablation, an
 * incident) wobble the same way until their behaviour really differs.
 */
export function humanBot(skill: Skill, seed: number, flags: AblationFlags = {}): BotInstance {
  const dt = GAME.dt;
  const root = createRng(seed);
  const reaction = (skill.reactionMs / 1000) * root.range(0.8, 1.2);
  const delaySteps = Math.max(0, Math.round(reaction / dt));
  const wanderRng = createRng(root.int(0, 2 ** 31));
  const steerRng = createRng(root.int(0, 2 ** 31));
  const pressRng = createRng(root.int(0, 2 ** 31));
  const pushRng = createRng(root.int(0, 2 ** 31));
  const wantsBottle = root.chance(skill.bottleChance);
  // A first-timer's boosts go off at moments of their own: 0, 1 or 2 of them, anywhere.
  const randomBoosts = ((): number[] => {
    if (skill.boost !== 'random') return [];
    const roll = root.next();
    const n = roll < 0.3 ? 0 : roll < 0.7 ? 1 : 2;
    return Array.from({ length: n }, () => root.range(8, 85)).sort((a, b) => a - b);
  })();

  let wander = wanderRng.normal(0, skill.wanderSd);
  let lastPress = -Infinity;
  let retryAt = -Infinity;
  let pushing = false;
  let pushNextAt = pushRng.range(3, 10);
  let pushUntil = -Infinity;
  let climbOn = true;
  let climbSwitchAt = pushRng.range(3, 8);
  let randomUsed = 0;
  let attackLatch = false;
  let attackPending = false;
  let lastAnswer = -Infinity;
  let passing: { id: string; side: number; until: number } | null = null;
  let closeTime = 0;
  let sprintStarted = false;
  /** Primes (by their place) this rider has sprinted for, and the ones it decided to sprint for. */
  const primeLit = new Set<number>();
  const primeChosen = new Map<number, boolean>();

  /** A press the rider means to make: paced, and now and then dropped. */
  const tryPress = (t: number, gap: number = skill.pressGap): boolean => {
    if (t - lastPress < gap || t < retryAt) return false;
    if (pressRng.chance(skill.missPress)) {
      retryAt = t + 0.25;
      return false;
    }
    lastPress = t;
    return true;
  };

  // Where the line and the kite are on the course being ridden: asked once, not every step.
  let line: { track: Track; finish: number; kiteAt: number } | null = null;

  const act = ({ now, seen, track }: BotView): Control => {
    const me = now.riders[0] as Rider;
    const eye = seen.riders[0] as Rider;
    const t = now.time;
    const { course } = track;
    if (line?.track !== track) {
      line = {
        track,
        finish: finishLine(course).at,
        kiteAt: occurrences(course, 'kite')[0]?.at ?? Infinity,
      };
    }
    const { finish, kiteAt } = line;

    wander += (-wander / skill.wanderTau) * dt;
    wander += skill.wanderSd * Math.sqrt((2 / skill.wanderTau) * dt) * wanderRng.normal();
    const noise = steerRng.normal(0, skill.steerNoise);

    // ---- pushing on ----------------------------------------------------------------
    let push = false;
    const grade = sampleAt(track, me.s).grade;
    const legs = me.effort.legs;
    if (!flags.noPush) {
      if (skill.push === 'random') {
        if (t >= pushNextAt) {
          if (pushRng.chance(0.7)) pushUntil = t + pushRng.range(0.8, 2.5);
          pushNextAt = t + pushRng.range(6, 16);
        }
        push = t < pushUntil;
      } else if (skill.push === 'someClimb') {
        if (t >= climbSwitchAt) {
          climbOn = !climbOn;
          climbSwitchAt = t + (climbOn ? pushRng.range(5, 9) : pushRng.range(4, 8));
        }
        push = climbOn && grade > 0.04 && legs > 0.15;
      } else {
        const sprinting = finish - me.s < 350;
        if (sprinting) pushing = legs > TUNING.effort.pushFloor;
        else if (grade > 0.05) pushing = pushing ? legs > LAB.reserve : legs > pushRestart();
        else pushing = false;
        push = pushing;
      }
    }

    // Opt-in controls: keep the persona's climb/sprint habits, but answer visible
    // attacks with Push as well. Otherwise no key is tempo; Brake is never rest.
    if (now.effortMode === 'sit-in' && !flags.noPush && skill.push !== 'random') {
      const answering = seen.riders.some(
        (r) => r !== eye && attacking(r) && r.s - eye.s > -8 && r.s - eye.s < ATTACK_RANGE,
      );
      push = push || (legs > 0.15 && (answering || me.effort.attackTimeLeft > 0));
    }

    // ---- where to ride -------------------------------------------------------------
    const here = sampleAt(track, me.s + me.v * 0.15);
    let target = skill.laneCentre;
    if (skill.corner && !flags.noCut) {
      const ahead = sampleAt(track, me.s + 12 + me.v * 0.4).curvature;
      const weight = clamp(Math.abs(ahead) / 0.005, 0, 1);
      const inside = ahead > 0 ? skill.corner.right : skill.corner.left;
      target += weight * (inside - skill.laneCentre);
    } else if (skill.corner) {
      target = (TUNING.centerline.overLineD + GAME.steering.roadEdge) / 2;
    }

    const field = ridersAhead(seen, eye, track, skill.minLane);
    // Riding a wheel the way a rider does: sit in the draft at a gap, ease the push as the gap
    // closes, and when the wheel is slower than we are (held on it for a while) or we want to
    // go (pushing a ramp, boosting, the sprint) pull out to the freer side, pass, look for the next.
    let followGap: number | null = null;
    const wantsGo = push || me.effort.attackTimeLeft > 0 || finish - me.s < 350;
    // The no-draft rider keeps the whole overtaking policy; what it gives up is sitting in a wake.
    const wheelSkill =
      skill.wheel ??
      (now.effortMode === 'sit-in' && skill.push === 'someClimb' ? SIT_IN_CASUAL_WHEEL : null);
    if (wheelSkill) {
      const w = wheelSkill;
      if (passing) {
        const rival = seen.riders.find((r) => r.profile.id === passing?.id);
        if (!rival || eye.s > rival.s + 2.5 || t > passing.until) passing = null;
      }
      const passLane = (rivalD: number, side: number): number =>
        clamp(rivalD + side * PASS_OFFSET, skill.minLane, LANE_MAX);
      if (passing) {
        const rival = seen.riders.find((r) => r.profile.id === passing?.id) as Rider;
        target = passLane(rival.d, passing.side);
      } else {
        const wheel = field.find(
          (f) =>
            f.gap >= 2 &&
            f.gap <= WHEEL_RANGE &&
            Math.abs(f.lane - me.d) <= w.lateral + w.lateralPerMetre * f.gap &&
            // In the wind only shelter that reaches the road is worth taking.
            f.reachable,
        );
        closeTime = wheel && wheel.gap < 3 ? closeTime + dt : 0;
        if (wheel) {
          if (wantsGo || closeTime > w.holdOut) {
            // Pull out to whichever side is free (nobody alongside), nearer the lane's middle.
            const options = [-1, 1]
              .map((side) => ({ side, lane: wheel.rider.d + side * PASS_OFFSET }))
              .filter((o) => o.lane >= skill.minLane && o.lane <= LANE_MAX)
              .map((o) => ({
                ...o,
                blocked: seen.riders.some(
                  (r) =>
                    r !== eye &&
                    r !== wheel.rider &&
                    Math.abs(r.s - eye.s) < 6 &&
                    Math.abs(r.d - o.lane) < 0.9,
                ),
              }))
              .sort(
                (a, b) =>
                  Number(a.blocked) - Number(b.blocked) ||
                  Math.abs(a.lane - skill.laneCentre) - Math.abs(b.lane - skill.laneCentre),
              );
            const pick = options[0];
            if (pick) {
              passing = { id: wheel.rider.profile.id, side: pick.side, until: t + PASS_TIMEOUT };
              target = passLane(wheel.rider.d, pick.side);
            }
          }
          if (!passing && !flags.noDraft) {
            followGap = wheel.gap;
            target =
              w.slack === 0
                ? wheel.lane
                : clamp(target, wheel.lane - w.slack, wheel.lane + w.slack);
          }
        }
      }
    }
    if (followGap !== null && followGap < DRAFT_EASE_GAP) push = false;
    if (skill.cups && !flags.noCups && eye.effort.matches < TUNING.effort.maxMatches) {
      // The nearest cup up the road that is on offer and nearly in line.
      let cupAt = Infinity;
      let cupD: number | null = null;
      for (const p of seen.pickups) {
        if (p.taken || !(Math.abs(p.d - me.d) < skill.cups.across)) continue;
        const at = nextShowingAhead(course, p.s, eye.s);
        if (at - eye.s < skill.cups.ahead && at < cupAt) {
          cupAt = at;
          cupD = p.d;
        }
      }
      if (cupD !== null) target = cupD;
    }
    if (wantsBottle) {
      for (const f of occurrences(course, 'feed')) {
        if (
          !me.bottlesTaken.includes(f.occurrence) &&
          me.s > f.handUp - 70 &&
          me.s < f.handUp + TUNING.feed.halfLength
        ) {
          target = Math.max(target, 2.5);
          break;
        }
      }
    }
    if (flags.noDraft) {
      // Never in a wake: ride clear of every rider just ahead (a pass lane is already further out).
      for (const f of field) {
        if (f.gap > 0.5 && f.gap < 10) target = stepAside(target, f.rider.d, WAKE_CLEAR, 0.5);
      }
    }
    if (flags.noCups) {
      for (const p of seen.pickups) {
        if (!p.taken && nextShowingAhead(course, p.s, eye.s) - eye.s < 30) {
          target = stepAside(target, p.d, CUP_CLEAR, 0.5);
        }
      }
    }
    target = clamp(target, skill.minLane, LANE_MAX) + wander;

    const lean = skill.feedForward * holdLaneSteer(me.v, here.curvature);
    const steer = clamp((target - me.d) * skill.steerGain + lean + noise, -1, 1);

    /** The prime this rider is sprinting for, if there is one and it wants to: the first (forced) or the next ahead (its habit). */
    const nextPrime = (self: Rider, world: Race, view: Rider): { at: number } | undefined => {
      if (flags.prime === 'ignore') return undefined;
      if (flags.prime === 'sprint') return occurrences(course, 'prime')[0];
      const habit = skill.primes;
      if (!habit) return undefined;
      const front = world.riders.reduce((best, r) => Math.max(best, r.s), -Infinity);
      // Only a prime whose bell has rung is known (the drawn one's place is nothing before it).
      const prime = racePrimes(occurrenceIndex(course), world.wild).find(
        (p) =>
          p.at > self.s &&
          front >= p.at - GAME.prime.announce &&
          !world.primesWon.some((w) => w.occurrence === p.occurrence),
      );
      if (!prime) return undefined;
      let chosen = primeChosen.get(prime.at);
      if (chosen === undefined) {
        chosen = self.effort.matches >= habit.minBoosts && front - view.s <= habit.field;
        primeChosen.set(prime.at, chosen);
      }
      return chosen ? prime : undefined;
    };

    /**
     * Waits to light the boost: a pad is just ahead and a press now would land before it. The
     * player's boost lights at the press; a computer rider's a wind-up later.
     */
    const holdForPad = (self: Rider): boolean => {
      if (!skill.pads) return false;
      const ignition = self.isPlayer ? self.s : self.s + self.v * GAME.windUpSeconds;
      const pad = occurrences(course, 'pad').find((p) => p.to > ignition);
      return (
        pad !== undefined &&
        ignition < pad.from + PAD_MARGIN &&
        pad.from - ignition <= skill.pads.reach
      );
    };

    const boostPress = (
      clock: number,
      self: Rider,
      view: Rider,
      world: Race,
      fieldAhead: Seen[],
    ): boolean => {
      const toLine = finish - self.s;
      const boosting = self.effort.attackTimeLeft > 0;
      const others = world.riders.filter((r) => r !== view);
      // A prime the rider has chosen to sprint for: one press, just before the line.
      const prime = nextPrime(self, world, view);
      if (
        prime &&
        !primeLit.has(prime.at) &&
        !boosting &&
        self.windUp === 0 &&
        prime.at - self.s <= GAME.prime.sprintLead &&
        self.s < prime.at &&
        tryPress(clock)
      ) {
        primeLit.add(prime.at);
        return true;
      }
      if (skill.boost === 'random') {
        const due = randomBoosts[randomUsed];
        if (due !== undefined && clock >= due && tryPress(clock)) {
          randomUsed++;
          return true;
        }
        return false;
      }
      const attacker = others.find(
        (r) => attacking(r) && r.s - view.s < ATTACK_RANGE && r.s - view.s > -8,
      );
      if (skill.boost === 'prompted') {
        // A casual rider answers what they see: an attack nearby, then the red kite.
        if (attacker && !attackLatch) {
          attackLatch = true;
          attackPending = pressRng.chance(0.7);
        }
        if (!attacker) attackLatch = false;
        const kite = self.s >= kiteAt;
        if ((attackPending && !boosting) || (kite && !boosting)) {
          if (tryPress(clock)) {
            attackPending = false;
            return true;
          }
        }
        return false;
      }
      // sprint / stack: held for the line, spent early only on an attack that must be answered.
      if (skill.boost === 'stack') {
        // Deliberately stacked: all at once, timed so the stack burns out at the line.
        if (toLine > 0 && toLine <= self.v * TUNING.effort.attackDuration * 1.05 + 5) {
          return tryPress(clock);
        }
      } else {
        // One after another: each fires as the last burns out, started so the last one ends at
        // the line (distance = speed × the boost-seconds still to burn).
        if (!sprintStarted) {
          const plan = Math.min(self.effort.matches, TUNING.effort.maxStack);
          const reach = self.v * TUNING.effort.attackDuration * plan * 1.05;
          if (toLine > 0 && toLine <= reach) sprintStarted = true;
        }
        if (sprintStarted) {
          return toLine > 0 && self.effort.attackTimeLeft === 0 ? tryPress(clock) : false;
        }
      }
      // The KOM still to be won ahead of the rider, if it has not been won already.
      const top = nextAhead(course, 'kom', view.s);
      if (
        skill.kom &&
        top &&
        !world.komsTaken.includes(top.occurrence) &&
        view.s > top.at - 110 &&
        self.effort.matches > 0 &&
        !boosting &&
        !holdForPad(self)
      ) {
        const near = fieldAhead.find((f) => f.gap < 12);
        const behind = others.find((r) => r.s < view.s && view.s - r.s < 8);
        if ((near || behind) && tryPress(clock)) return true;
      }
      if (
        attacker &&
        !boosting &&
        self.effort.matches > skill.reserve &&
        clock - lastAnswer > 6 &&
        !holdForPad(self) &&
        tryPress(clock)
      ) {
        lastAnswer = clock;
        return true;
      }
      return false;
    };

    // ---- the one button ------------------------------------------------------------
    let action = false;
    // The hand-up is automatic (no press): wanting the bottle only means steering to the
    // soigneurs' side above, so every press here is a boost.
    if (!flags.noBoost && me.effort.matches > 0) {
      action = boostPress(t, me, eye, seen, field);
    }

    return { steer, action, push };
  };

  return { delaySteps, act };
}
