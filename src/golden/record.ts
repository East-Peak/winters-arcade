import { results, settleRace, type Result } from '../game/race';
import type { Control, Race, RaceEvent, Rider } from '../game/types';
import type { Track } from '../track';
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
] as const;

export interface Checkpoint {
  /** Steps completed. */
  readonly step: number;
  readonly time: number;
  /** Roster order; each row is CHECKPOINT_FIELDS. */
  readonly riders: readonly (readonly (number | null)[])[];
  /** One rider-intent name per rider, once the rider brains have intents (absent until then). */
  readonly intents?: readonly string[];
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
}

export interface Terminal {
  readonly phase: Race['phase'];
  readonly time: number;
  readonly riders: readonly RiderState[];
  readonly moto: Race['moto'];
  readonly pickups: Race['pickups'];
  readonly komTaken: boolean;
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
  readonly results: readonly Result[];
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
    bottleTaken: r.bottleTaken,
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

const REPORTED = ['none', 'closeCall', 'offense'] as const;
const PHASES = ['racing', 'finished', 'disqualified'] as const;

/** A flag, a missing value or a name as a number, for the digest. Nothing else is rounded. */
function bits(value: number | boolean | string | null): number {
  if (value === null) return -1;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string') return REPORTED.indexOf(value as (typeof REPORTED)[number]);
  return value;
}

const flag = (on: boolean | undefined): number => (on === true ? 1 : 0);

/** The numbers a step is digested as. The order is part of the contract. */
function stepNumbers(race: Race, controls: readonly Control[]): number[] {
  const out: number[] = [race.time, PHASES.indexOf(race.phase), flag(race.komTaken)];
  for (const r of race.riders) out.push(...Object.values(riderState(r)).map(bits));
  for (const c of controls) out.push(c.steer, flag(c.action), flag(c.ease), flag(c.push));
  const { moto } = race;
  out.push(moto.offset, moto.s, moto.d, moto.suspicion, flag(moto.watching), moto.glareLeft);
  for (const p of race.pickups) out.push(p.s, p.d, flag(p.taken), p.readyAt);
  return out;
}

function checkpointRow(r: Rider, c: Control): (number | null)[] {
  return [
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
  ];
}

function eventRecord(step: number, e: RaceEvent): EventRecord {
  return {
    step,
    type: e.type,
    ...('rider' in e && { rider: e.rider }),
    ...('boost' in e && { boost: e.boost }),
    ...('index' in e && { index: e.index }),
    ...('busts' in e && { busts: e.busts }),
  };
}

/** Collects a golden from the steps of one run: hand it each step, then ask for the rest. */
export function createRecorder(fixture: Fixture) {
  const digest = createDigest();
  const checkpoints: Checkpoint[] = [];
  const events: EventRecord[] = [];
  let steps = 0;

  return {
    checkpoints,
    onStep({ step, controls, after }: StepInfo): void {
      steps = step;
      digest.add(stepNumbers(after, controls));
      for (const e of after.events) events.push(eventRecord(step, e));
      if (step % CHECKPOINT_EVERY === 0) {
        checkpoints.push({
          step,
          time: after.time,
          riders: after.riders.map((r, i) => checkpointRow(r, controls[i] as Control)),
          // Last, so a difference is first reported as the rider and field it shows in.
          digest: digest.hex(),
        });
      }
    },
    finish(end: Race, timedOut: boolean, track: Track): Golden {
      const settled = settleRace(end, track);
      return {
        fixture: fixture.id,
        ids: end.riders.map((r) => r.profile.id),
        steps,
        timedOut,
        checkpointFields: CHECKPOINT_FIELDS,
        checkpoints,
        events,
        finalDigest: digest.hex(),
        terminal: {
          phase: end.phase,
          time: end.time,
          riders: end.riders.map(riderState),
          moto: end.moto,
          pickups: end.pickups,
          komTaken: end.komTaken,
        },
        results: results(end, track),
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
