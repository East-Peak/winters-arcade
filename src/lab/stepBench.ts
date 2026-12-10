import { megaRace } from './megaPack';
/**
 * What `stepRace` costs per step, as a workload a script can time (`npm run bench:step`). The
 * clock lives in the script (the lab never reads it); this only builds the same race every time:
 * `winters`, the prevailing wind, the shipped field, the competent persona at the controls, the
 * first `steps` steps. It returns a checksum so a run cannot be optimised away, and so two runs
 * can be seen to have ridden the same race.
 */
import { allocate, BLOCK_LAST } from '../game/allocation';
import { fieldPace } from '../game/brain/pace';
import { viewOf, type BrainView } from '../game/brain/view';
import { raceKey } from '../game/chance';
import { NO_MOVE, stepMove } from '../game/move';
import { createRace, stepRace } from '../game/race';
import { readRace } from '../game/raceRead';
import { shippedRoster } from '../game/field';
import { scene } from '../game/testScene';
import type { Race, Rider } from '../game/types';
import { finishLine } from '../track/course';
import { courseTrack } from './play';
import { makeBot } from './personas';
import { CALM } from '../sim';
import { courseDefinition } from '../track/courses';

export const BENCH_STEPS = 6000;

export function runStepBench(steps: number = BENCH_STEPS): number {
  const track = courseTrack('winters');
  const wind = courseDefinition('winters').winds[0]?.wind ?? CALM;
  const bot = makeBot('competent', 1);
  let race: Race = createRace(track, shippedRoster(track.course), wind);
  for (let i = 0; i < steps && race.phase === 'racing'; i++) {
    const control = bot.act({ now: race, seen: race, track });
    race = stepRace(race, control, track);
  }
  return race.riders.reduce((sum, r: Rider) => sum + r.s + r.v + r.effort.legs, 0);
}

/**
 * The move's own cost: a function that does, `calls` times, the work a tactical tick does (read the race once, run the
 * transition once) on the race as it stands after `steps` steps, so the script can time it and
 * divide by 60 for what it adds to each step.
 */
export function tickBench(steps = 600): (calls: number) => number {
  const track = courseTrack('winters');
  const bot = makeBot('competent', 1);
  let race: Race = createRace(track, shippedRoster(track.course), CALM);
  for (let i = 0; i < steps; i++) {
    race = stepRace(race, bot.act({ now: race, seen: race, track }), track);
  }
  const standing = race;
  return (calls) => {
    let state = NO_MOVE;
    for (let i = 0; i < calls; i++) state = stepMove(state, readRace(standing), i + 1);
    return state.tick;
  };
}

/**
 * The workloads: an ordinary race with nothing happening; a live move with chasing, blocking and sitting up
 * all in it; and a live move that nobody works to bring back (only the sitting up).
 */
export const WORKLOADS = ['idle', 'live', 'sitUp'] as const;
export type WorkloadName = (typeof WORKLOADS)[number];

const EAGER = { care: 1.5, willing: 1, bridges: false, pull: 12, floor: 0.4 };
const IDLE = { ...EAGER, willing: 0 };

/**
 * A field with a move live from the first second, on the opening flats of the full lap, the player sitting
 * still behind it: the Diesel up the road; the Featherweight and the Metronome eager to chase (or nobody, for
 * the sit-up), the Limpet, the Diesel's ally, on the front of the field to block.
 */
function movingField(name: Exclude<WorkloadName, 'idle'>): Race {
  const track = courseTrack('winters');
  const t = (willing: boolean) => (willing && name !== 'sitUp' ? EAGER : IDLE);
  return scene(
    [
      { s: 700, d: 1.8, v: 22 },
      { s: 1300, d: 1.3, v: 22 },
      { s: 1000, d: 1.2, v: 22, profile: { tactics: t(true), lane: 1.2 } },
      { s: 1000, d: 2.4, v: 22, profile: { tactics: t(true), lane: 2.4 } },
      { s: 1030, d: 1.8, v: 22, profile: { tactics: IDLE } },
      { s: 960, d: 1.9, v: 22, profile: { tactics: IDLE } },
    ],
    [],
    track,
  );
}

export interface WorkloadResult {
  readonly steps: number;
  /** Steps on which a move was live, a chase or bridge was on, a block held the front, a rider was sitting up. */
  readonly live: number;
  readonly chasing: number;
  readonly blocking: number;
  readonly sitting: number;
  readonly checksum: number;
}

/**
 * Rides a workload for `steps` steps and says which tactical paths ran, so a timing of it can say what it timed.
 * The idle workload is the ordinary race the benchmark has always ridden (`runStepBench`'s).
 */
export function runWorkload(name: WorkloadName, steps: number = BENCH_STEPS): WorkloadResult {
  const track = courseTrack('winters');
  const bot = makeBot('competent', 1);
  let race: Race =
    name === 'idle'
      ? createRace(
          track,
          shippedRoster(track.course),
          courseDefinition('winters').winds[0]?.wind ?? CALM,
        )
      : movingField(name);
  let live = 0;
  let chasing = 0;
  let blocking = 0;
  let sitting = 0;
  let ridden = 0;
  for (; ridden < steps && race.phase === 'racing'; ridden++) {
    const control =
      name === 'idle' ? bot.act({ now: race, seen: race, track }) : { steer: 0, action: false };
    race = stepRace(race, control, track);
    if (race.move.move !== null) live++;
    if (race.allocation.roles.some((r) => r === 'chase' || r === 'bridge')) chasing++;
    if (race.riders.some((r) => r.brain.intent === 'block' && r.brain.memory.hold === 1))
      blocking++;
    if (race.allocation.sitUp >= 0) sitting++;
  }
  const checksum = race.riders.reduce((sum, r: Rider) => sum + r.s + r.v + r.effort.legs, 0);
  return { steps: ridden, live, chasing, blocking, sitting, checksum };
}

/** A race of a workload after `steps` steps, for timing the pieces of a step apart. */
function standingRace(name: Exclude<WorkloadName, 'idle'>, steps = 900): Race {
  const track = courseTrack('winters');
  let race = movingField(name);
  for (let i = 0; i < steps; i++) race = stepRace(race, { steer: 0, action: false }, track);
  return race;
}

/**
 * The allocation's own cost, which `tickBench` leaves out: a function that runs `allocate` `calls` times on a
 * live move (the same inputs each time, so it is timing and nothing else).
 */
export function allocateBench(name: Exclude<WorkloadName, 'idle'>): (calls: number) => number {
  const track = courseTrack('winters');
  const race = standingRace(name);
  const key = raceKey(race.wind, race.wild);
  const limit = finishLine(track.course).at - BLOCK_LAST;
  return (calls) => {
    let sum = 0;
    for (let i = 0; i < calls; i++) {
      sum += allocate(
        race.allocation,
        race.riders,
        race.move,
        key,
        race.allocation.tick + 1 + i,
        limit,
      ).tick;
    }
    return sum;
  };
}

/**
 * The pace a blocker or a sitting rider reads every step: a function that reads it `calls` times for the
 * rider that is blocking or sitting up (the Limpet if none is) and sums the speeds.
 */
export function paceBench(name: Exclude<WorkloadName, 'idle'>): (calls: number) => number {
  const track = courseTrack('winters');
  const race = standingRace(name);
  const index = race.riders.findIndex((r) => r.brain.intent === 'block');
  const who = race.allocation.sitUp >= 0 ? race.allocation.sitUp : index >= 0 ? index : 4;
  const view = viewOf(who, race, track) as BrainView;
  return (calls) => {
    let sum = 0;
    for (let i = 0; i < calls; i++) sum += fieldPace(view) ?? 0;
    return sum;
  };
}

/** Fixed input per call: dense contact cannot disperse and make the corner benchmark cheap. */
export function fieldStepBench(size: 12 | 20 | 30 | 40, kind: 'straight' | 'dense-corner') {
  const { track, race: start } = megaRace(size);
  const at =
    kind === 'straight'
      ? track.samples.find((s) => Math.abs(s.curvature) < 1e-10)!
      : track.samples.reduce((a, b) => (Math.abs(b.curvature) > Math.abs(a.curvature) ? b : a));
  const race: Race = {
    ...start,
    riders: start.riders.map((r, i) => ({
      ...r,
      s: at.s + Math.floor(i / (size > 20 ? 8 : 6)) * (kind === 'dense-corner' ? 2.31 : 4),
      d: size > 20 ? -2.8 + (i % 8) * 0.8 : 0.7 + (i % 6) * 0.52,
      v: kind === 'dense-corner' ? 22 : 18,
    })),
  };
  return {
    race,
    curvature: at.curvature,
    step: (): number => {
      const after = stepRace(race, { steer: 0, action: false }, track);
      return after.riders.reduce((sum, r) => sum + r.s + r.v + r.d, 0);
    },
  };
}
