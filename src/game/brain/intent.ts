import type { Control, Memory } from '../types';
import type { BrainView } from './view';

/** What an intent decides for one step. */
export interface Thought {
  readonly control: Control;
  /** The lane the rider is steering for, when it has one (the braking channel asks whether that is a wheel's shelter). */
  readonly lane?: number;
  /** What to remember for next step; leave out to keep the memory as it is. */
  readonly memory?: Memory;
  /** The intent to ride next step; leave out to keep this one. */
  readonly intent?: string;
}

/**
 * One way an AI rider can be racing: a module that reads the view and the rider's memory and
 * says what to do. Stateless itself: whatever it must keep goes in `memory`, which the race
 * carries, so a step is still a pure function of the race.
 */
export interface Intent {
  think(view: BrainView, memory: Memory): Thought;
}

/** Intents by name. The real one (`INTENTS`) is frozen; a test passes its own to `think`. */
export type IntentTable = Readonly<Record<string, Intent>>;
