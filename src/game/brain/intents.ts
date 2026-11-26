import type { Intent } from './intent';
import { rideIntent } from './ride';

/**
 * Every intent a rider can hold, by name. A new intent is one module that implements `Intent`
 * and one entry here.
 */
export const INTENTS: Record<string, Intent> = {
  ride: rideIntent,
};

/** The intent every rider starts on: today's policy. */
export const DEFAULT_INTENT = 'ride';
