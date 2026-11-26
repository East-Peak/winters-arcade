import type { Track } from '../../track/types';
import type { Brain, Control, Race } from '../types';
import { DEFAULT_INTENT, INTENTS } from './intents';
import { viewOf } from './view';

export { INTENTS } from './intents';
export type { Intent, Thought } from './intent';

/** A fresh brain: riding, with nothing remembered. */
export function newBrain(): Brain {
  return { intent: DEFAULT_INTENT, memory: {} };
}

/** An AI rider's control for this step, and the brain it carries into the next. */
export interface Decision {
  readonly control: Control;
  readonly brain: Brain;
}

function intentNamed(name: string) {
  const intent = INTENTS[name];
  if (!intent) throw new Error(`no intent "${name}" in the INTENTS table`);
  return intent;
}

/**
 * What the rider at `index` does this step: its intent reads the race and the rider's memory,
 * and says what to do and what to carry on. A rider with no seat in the race gets a still hand.
 */
export function think(index: number, race: Race, track: Track): Decision {
  const view = viewOf(index, race, track);
  if (!view) return { control: { steer: 0, action: false }, brain: newBrain() };
  const { brain } = view.me;
  const thought = intentNamed(brain.intent).think(view, brain.memory);
  let next = brain.intent;
  if (thought.intent !== undefined) {
    intentNamed(thought.intent);
    next = thought.intent;
  }
  if (next === brain.intent && thought.memory === undefined) {
    return { control: thought.control, brain };
  }
  return {
    control: thought.control,
    brain: { intent: next, memory: thought.memory ?? brain.memory },
  };
}

/** One AI rider's control for this step. */
export function aiControl(index: number, race: Race, track: Track): Control {
  return think(index, race, track).control;
}
