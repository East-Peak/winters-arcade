import { results, settleRace, type Result } from '../game/race';
import { SURPRISE_PRIME_ID } from '../game/racePrimes';
import { MUSETTES, type Musette } from '../track/wild';
import { courseDefinition } from '../track/courses';
import { occurrenceIndex, padAt, type CourseDefinition } from '../track/course';
import type { Brain, Control, Race, RaceEvent, Rider } from '../game/types';
import type { Allocation } from '../game/allocation';
import type { MoveState } from '../game/move';
import { Track } from '../track/types';
import { createDigest } from './digest';
import type { Fixture } from './fixtures';
import { runFixture, type StepInfo } from './run';

/** A checkpoint every this many steps (one second of race). */
export const CHECKPOINT_EVERY = 60;

/** What a checkpoint says about each rider, in this order (a rider is a row of numbers). */
export const CHECKPOINT_FIELDS = [
  's',
  'd',
  'v',
  'legs',
  'matches',
  'attackTimeLeft',
  'stack',
  'busts',
  'finishTime',
  // The control the rider was given on the checkpoint's own step.
  'steer',
  'action',
  'ease',
  'push',
  // The speed ceiling an AI rider asked for (null: none), the braking channel.
  'cap',
] as const;

/** A course with launch pads adds this column: whether the rider is on a pad. */
export const PAD_CHECKPOINT_FIELDS = [...CHECKPOINT_FIELDS, 'onPad'] as const;

/**
 * A recording grows one column per feature, each switched on by the course having that piece, and
 * always in this order: a course with none (the slice) records exactly the columns it always did.
 */
export interface Features {
  /** The course has launch pads: `onPad`. */
  readonly pads: boolean;
  /** The course has primes: `primes`, how many each rider has won, and the race's prime winners. */
  readonly primes: boolean;
  /** The course lists wild cards: the draw (the surprise prime's place, the musette) is digested and recorded. */
  readonly wild: boolean;
  /**
   * The course races tactically (B4): every step digests each rider's intent and what it
   * remembers and whether a press was opportunistic, and the move; each checkpoint records the
   * move; the terminal state records the move and every brain.
   */
  readonly tactics: boolean;
}

export function featuresOf(course: CourseDefinition): Features {
  const marks = occurrenceIndex(course);
  return {
    pads: marks.pad.length > 0,
    primes: marks.prime.length > 0,
    wild: course.wild !== undefined,
    tactics: course.tactics === true,
  };
}

/** The checkpoint columns of a course with these features. */
export function checkpointFieldsFor(features: Features): readonly string[] {
  return [
    ...CHECKPOINT_FIELDS,
    ...(features.pads ? ['onPad'] : []),
    ...(features.primes ? ['primes'] : []),
  ];
}

export interface Checkpoint {
  /** Steps completed. */
  readonly step: number;
  readonly time: number;
  /** Roster order; each row is CHECKPOINT_FIELDS. */
  readonly riders: readonly (readonly (number | null)[])[];
  /** Each rider's intent name, in roster order. */
  readonly intents: readonly string[];
  /** The move and the jobs at this tick; a course with tactics only. */
  readonly move?: MoveState;
  readonly allocation?: Allocation;
  /** The running digest of every step so far: state, controls, moto and pick-ups. */
  readonly digest: string;
}

/** An event as recorded: the step it came in, and only the fields the game has always sent. */
export interface EventRecord {
  readonly step: number;
  readonly type: RaceEvent['type'];
  readonly rider?: number;
  readonly boost?: boolean;
  readonly index?: number;
  readonly busts?: number;
  /** Which showing of a set piece (`kom`, `grab`, `pickup`, `finish`…), from v2 on. */
  readonly occurrence?: string;
  /** What the musette held (a `grab` on a course with wild cards only). */
  readonly bag?: Musette;
}

export interface Terminal {
  readonly phase: Race['phase'];
  readonly time: number;
  /** What the player's one button does. */
  readonly action: Race['action'];
  readonly riders: readonly RiderState[];
  readonly moto: MotoState;
  readonly pickups: readonly PickupState[];
  /** The KOM showings (occurrence ids) won. */
  readonly komsTaken: readonly string[];
  /** Who won which prime showing; only a course with primes has the field. */
  readonly primesWon?: Race['primesWon'];
  /** The move and every rider's brain at the end; only a course with tactics has the field. */
  readonly tactics?: {
    readonly move: MoveState;
    readonly allocation: Allocation;
    readonly brains: readonly Brain[];
  };
  /** What was drawn and who won the surprise prime; only a course with wild cards has the field. */
  readonly wild?: {
    readonly surprise: number | null;
    readonly musette: Musette;
    readonly surpriseWinner: number | null;
  };
}

/** One row of the classification, with the fields it has always had (no more). */
export interface ResultRow {
  readonly id: string;
  readonly name: string;
  readonly isPlayer: boolean;
  readonly place: number;
  readonly totalTime: number | null;
  readonly penaltySeconds: number;
  readonly status: Result['status'];
}

export interface Golden {
  readonly fixture: string;
  /** Rider ids in roster order; index 0 is the player. */
  readonly ids: readonly string[];
  readonly steps: number;
  /** The recorder's own step cap ended the race. */
  readonly timedOut: boolean;
  readonly checkpointFields: readonly string[];
  readonly checkpoints: readonly Checkpoint[];
  readonly events: readonly EventRecord[];
  /** The digest over every step, to the end. */
  readonly finalDigest: string;
  readonly terminal: Terminal;
  readonly results: readonly ResultRow[];
  /** The digest of the race after `settleRace` rode the rest of the field in, so a change that only settling sees shows. */
  readonly settledDigest: string;
  /** Riders whose finish in `results` was projected, not ridden. */
  readonly projected: readonly string[];
}

/** Everything about a rider that the rules read or write, named, as plain numbers and flags. */
function riderState(r: Rider) {
  return {
    s: r.s,
    d: r.d,
    v: r.v,
    legs: r.effort.legs,
    matches: r.effort.matches,
    attackTimeLeft: r.effort.attackTimeLeft,
    stack: r.effort.stack,
    holdTimeLeft: r.penalty.holdTimeLeft,
    penaltySeconds: r.penalty.penaltySeconds,
    busts: r.penalty.busts,
    disqualified: r.penalty.disqualified,
    centerlineTimeOver: r.centerline.timeOver,
    centerlineReported: r.centerline.reported,
    cutSaved: r.cut.saved,
    cutLegalTime: r.cut.legalTime,
    // The feed showings whose bottle this rider was handed, by occurrence (v2; v1 held a flag).
    bottlesTaken: r.bottlesTaken,
    finishTime: r.finishTime,
    draft: r.draft,
    leader: r.leader,
    draftTime: r.draftTime,
    holdCap: r.holdCap,
    attacksUsed: r.attacksUsed,
    windUp: r.windUp,
    pushing: r.pushing,
    easing: r.easing,
    offRoad: r.offRoad,
    pedal: r.pedal,
    lean: r.lean,
  };
}
export type RiderState = ReturnType<typeof riderState>;

function motoState(m: Race['moto']) {
  return {
    offset: m.offset,
    s: m.s,
    d: m.d,
    suspicion: m.suspicion,
    watching: m.watching,
    glareLeft: m.glareLeft,
  };
}
type MotoState = ReturnType<typeof motoState>;

function pickupState(p: Race['pickups'][number]) {
  return { s: p.s, d: p.d, taken: p.taken, readyAt: p.readyAt };
}
type PickupState = ReturnType<typeof pickupState>;

function resultRow(r: Result): ResultRow {
  return {
    id: r.id,
    name: r.name,
    isPlayer: r.isPlayer,
    place: r.place,
    totalTime: r.totalTime,
    penaltySeconds: r.penaltySeconds,
    status: r.status,
  };
}

const REPORTED = ['none', 'closeCall', 'offense'] as const;
const PHASES = ['racing', 'finished', 'disqualified'] as const;
const ACTIONS = ['none', 'attack'] as const;

/** A flag, a missing value or a name as a number, for the digest. Nothing else is rounded. */
function bits(value: number | boolean | string | null): number {
  if (value === null) return -1;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string') return REPORTED.indexOf(value as (typeof REPORTED)[number]);
  return value;
}

/** An occurrence id as a number, for the digest: FNV-1a over its characters. */
function textBits(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

const flag = (on: boolean | undefined): number => (on === true ? 1 : 0);

/** The numbers a step is digested as. The order is part of the contract. */
function stepNumbers(
  race: Race,
  controls: readonly Control[],
  course: CourseDefinition | null = null,
  features: Features = { pads: false, primes: false, wild: false, tactics: false },
): number[] {
  const out: number[] = [
    race.time,
    PHASES.indexOf(race.phase),
    ACTIONS.indexOf(race.action),
    race.komsTaken.length,
    ...race.komsTaken.map(textBits),
  ];
  // The wild cards drawn for the race: the surprise prime's place (-1 for none) and the musette.
  if (features.wild) out.push(race.wild.surprise ?? -1, MUSETTES.indexOf(race.wild.musette));
  // Who has won which prime: each showing's name, then the rider.
  if (features.primes) {
    out.push(race.primesWon.length);
    for (const w of race.primesWon) out.push(textBits(w.occurrence), w.rider);
  }
  for (const r of race.riders) {
    for (const value of Object.values(riderState(r))) {
      // A list (the bottles taken) goes in as its length, then each id.
      if (typeof value === 'object' && value !== null)
        out.push(value.length, ...value.map(textBits));
      else out.push(bits(value));
    }
    // Each feature digests its own state only on a course that has the piece: a slice step is as it was.
    if (features.pads && course) out.push(flag(padAt(course, r.s) !== null));
  }
  for (const c of controls)
    out.push(c.steer, flag(c.action), flag(c.ease), flag(c.push), c.cap ?? -1);
  out.push(...Object.values(motoState(race.moto)).map(bits));
  for (const p of race.pickups) out.push(...Object.values(pickupState(p)).map(bits));
  // Last, so a course without tactics digests exactly what it always did.
  if (features.tactics) pushTactics(out, race, controls);
  return out;
}

/** An object's numbers in key order (the keys themselves, by their text, then the values). */
function pushMemory(out: number[], memory: Readonly<Record<string, number>>): void {
  const keys = Object.keys(memory).sort();
  out.push(keys.length);
  for (const key of keys) out.push(textBits(key), memory[key] as number);
}

/**
 * The tactical state of a step, as numbers: each rider's intent and memory, whether its press
 * was opportunistic (every step), and the move: its riders, when it formed, the gap and trend,
 * who is at its edge, and how the last one ended.
 */
function pushTactics(out: number[], race: Race, controls: readonly Control[]): void {
  for (const r of race.riders) {
    out.push(textBits(r.brain.intent));
    pushMemory(out, r.brain.memory);
  }
  for (const c of controls) out.push(flag(c.opportunistic));
  const { tick, move, ended } = race.move;
  out.push(tick, move ? 1 : 0);
  if (move) {
    out.push(move.riders.length, ...move.riders.map(textBits), move.since, move.gap, move.trend);
    pushMemory(out, move.streak);
  }
  out.push(ended ? 1 : 0);
  if (ended) {
    out.push(textBits(ended.how), ended.at, ended.riders.length, ...ended.riders.map(textBits));
  }
  // The jobs: whom each rider was asked to do what, since when, who is resting, how long a blocker has been
  // passed, who sits up, and where the field's bunch is: all of it steers a rider.
  const { allocation } = race;
  out.push(allocation.tick, allocation.roles.length, allocation.sitUp, allocation.bunchS);
  allocation.roles.forEach((role, i) =>
    out.push(
      textBits(role),
      allocation.since[i] as number,
      allocation.rest[i] as number,
      allocation.passed[i] as number,
      flag(allocation.members[i]),
    ),
  );
}

function checkpointRow(
  race: Race,
  index: number,
  c: Control,
  course: CourseDefinition,
  features: Features,
): (number | null)[] {
  const r = race.riders[index] as Rider;
  const row = [
    r.s,
    r.d,
    r.v,
    r.effort.legs,
    r.effort.matches,
    r.effort.attackTimeLeft,
    r.effort.stack,
    r.penalty.busts,
    r.finishTime,
    c.steer,
    flag(c.action),
    flag(c.ease),
    flag(c.push),
    c.cap ?? null,
  ];
  if (features.pads) row.push(flag(padAt(course, r.s) !== null));
  if (features.primes) row.push(race.primesWon.filter((w) => w.rider === index).length);
  return row;
}

function eventRecord(step: number, e: RaceEvent): EventRecord {
  return {
    step,
    type: e.type,
    ...('rider' in e && { rider: e.rider }),
    ...('boost' in e && { boost: e.boost }),
    ...('index' in e && { index: e.index }),
    ...('busts' in e && { busts: e.busts }),
    ...('occurrence' in e && { occurrence: e.occurrence }),
    ...('bag' in e && e.bag !== undefined && { bag: e.bag }),
  };
}

/** Collects a golden from the steps of one run: hand it each step, then ask for the rest. */
export function createRecorder(fixture: Fixture) {
  const digest = createDigest();
  const course = courseDefinition(fixture.course);
  const features = featuresOf(course);
  const checkpoints: Checkpoint[] = [];
  const events: EventRecord[] = [];
  let steps = 0;

  return {
    checkpoints,
    onStep({ step, controls, after }: StepInfo): void {
      steps = step;
      digest.add(stepNumbers(after, controls, course, features));
      for (const e of after.events) events.push(eventRecord(step, e));
      if (step % CHECKPOINT_EVERY === 0) {
        checkpoints.push({
          step,
          time: after.time,
          riders: after.riders.map((_, i) =>
            checkpointRow(after, i, controls[i] as Control, course, features),
          ),
          intents: after.riders.map((r) => r.brain.intent),
          ...(features.tactics && { move: after.move, allocation: after.allocation }),
          // Last, so a difference is first reported as the rider and field it shows in.
          digest: digest.hex(),
        });
      }
    },
    finish(end: Race, timedOut: boolean, track: Track): Golden {
      const settled = settleRace(end, track);
      const settledDigest = createDigest();
      settledDigest.add(stepNumbers(settled, [], course, features));
      return {
        fixture: fixture.id,
        ids: end.riders.map((r) => r.profile.id),
        steps,
        timedOut,
        checkpointFields: checkpointFieldsFor(features),
        checkpoints,
        events,
        finalDigest: digest.hex(),
        terminal: {
          phase: end.phase,
          time: end.time,
          action: end.action,
          riders: end.riders.map(riderState),
          moto: motoState(end.moto),
          pickups: end.pickups.map(pickupState),
          komsTaken: end.komsTaken,
          ...(features.primes && { primesWon: end.primesWon }),
          ...(features.tactics && {
            tactics: {
              move: end.move,
              allocation: end.allocation,
              brains: end.riders.map((r) => r.brain),
            },
          }),
          ...(features.wild && {
            wild: {
              surprise: end.wild.surprise,
              musette: end.wild.musette,
              surpriseWinner:
                end.primesWon.find((w) => w.occurrence === `${SURPRISE_PRIME_ID}#0`)?.rider ?? null,
            },
          }),
        },
        results: results(end, track).map(resultRow),
        settledDigest: settledDigest.hex(),
        // A rider thrown out of the race is not a projection; one nobody saw cross the line is.
        projected: settled.riders
          .filter((r, i) => r.finishTime === null && !(i === 0 && r.penalty.disqualified))
          .map((r) => r.profile.id),
      };
    },
  };
}

export function recordFixture(fixture: Fixture): Golden {
  const recorder = createRecorder(fixture);
  const run = runFixture(fixture, { onStep: recorder.onStep });
  return recorder.finish(run.end, run.timedOut, run.track);
}
