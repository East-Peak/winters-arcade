import { cooperatePlan } from './cooperate';
import type { Track } from '../../track/types';
import type { Brain, Control, Memory, Race } from '../types';
import { anticipate } from './anticipate';
import type { IntentTable } from './intent';
import { DEFAULT_INTENT, INTENTS } from './intents';
import { viewOf } from './view';

export { INTENTS } from './intents';
export type { Intent, IntentTable, Thought } from './intent';

/** A fresh brain: riding, with nothing remembered. */
export function newBrain(): Brain {
  return { intent: DEFAULT_INTENT, memory: {} };
}

/** An AI rider's control for this step, and the brain it carries into the next. */
export interface Decision {
  readonly control: Control;
  readonly brain: Brain;
}

/** What a job remembers for itself: a bridge's one boost, a block's hold and the lane it holds. */
const JOB_MEMORY = ['bridged', 'hold', 'lane'] as const;

/** The memory with the last job's part forgotten; what is shared (the wheel, the prime) is kept. */
function withoutJob(memory: Memory): Memory {
  if (JOB_MEMORY.every((key) => memory[key] === undefined)) return memory;
  const kept: Record<string, number> = { ...memory };
  for (const key of JOB_MEMORY) delete kept[key];
  return kept;
}

function intentNamed(table: IntentTable, name: string) {
  const intent = table[name];
  if (!intent) throw new Error(`no intent "${name}" in the INTENTS table`);
  return intent;
}

/**
 * What the rider at `index` does this step: its intent reads the race and the rider's memory,
 * and says what to do and what to carry on. A rider with no seat in the race gets a still hand.
 */
export function think(
  index: number,
  race: Race,
  track: Track,
  intents: IntentTable = INTENTS,
): Decision {
  const view = viewOf(index, race, track);
  if (!view) return { control: { steer: 0, action: false }, brain: newBrain() };
  if (race.cooperation) {
    const plan = cooperatePlan(view);
    return {
      control: plan.control,
      brain: { intent: 'ride', memory: plan.memory ?? view.me.brain.memory },
    };
  }
  const { brain } = view.me;
  // The job the race handed out at its last tick, taken once: on the first step after the tick. A rider
  // that leaves it by itself (Legs at the floor) is not sent back before the next tick.
  let current = brain.intent;
  let held = brain.memory;
  const { allocation } = race;
  if (allocation.tick !== (held.tac ?? -1)) {
    const role = allocation.roles[index];
    if (role !== undefined) {
      // A new job starts with nothing remembered of the last; the same job going on keeps its own memory.
      if (role !== current) held = withoutJob(held);
      current = role;
      held = { ...held, tac: allocation.tick };
    }
  }
  const thought = intentNamed(intents, current).think(view, held);
  let next = current;
  if (thought.intent !== undefined) {
    intentNamed(intents, thought.intent);
    next = thought.intent;
  }
  // Braking is a channel of its own over whatever the intent chose, as attacking is: an intent
  // that sets its own ceiling keeps it.
  const cap =
    thought.control.cap === undefined
      ? anticipate(view, thought.control.steer, thought.lane)
      : undefined;
  const control = cap === undefined ? thought.control : { ...thought.control, cap };
  // Handing itself back (Legs at the floor) ends the job: what it remembered goes with it.
  let memory = next !== current ? withoutJob(thought.memory ?? held) : (thought.memory ?? held);
  // In the wind, remember which wheel the rider took shelter behind, and since when, so it keeps it.
  const { wheel } = view;
  if (race.wind.speed > 0 && wheel && wheel.lane !== null && memory.wheel !== wheel.index) {
    memory = { ...memory, wheel: wheel.index, since: race.time };
  }
  if (next === brain.intent && memory === brain.memory) return { control, brain };
  return { control, brain: { intent: next, memory } };
}

/** One AI rider's control for this step. */
export function aiControl(
  index: number,
  race: Race,
  track: Track,
  intents: IntentTable = INTENTS,
): Control {
  return think(index, race, track, intents).control;
}
