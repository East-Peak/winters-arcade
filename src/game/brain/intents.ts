import { blockIntent } from './block';
import { bridgeIntent } from './bridge';
import { chaseIntent } from './chase';
import type { IntentTable } from './intent';
import { rideIntent } from './ride';

/**
 * Every intent a rider can hold, by name. A new intent is one module that implements `Intent`
 * and one entry here.
 */
export const INTENTS: IntentTable = Object.freeze({
  ride: rideIntent,
  chase: chaseIntent,
  bridge: bridgeIntent,
  block: blockIntent,
});

/** The intent every rider starts on: today's policy. */
export const DEFAULT_INTENT = 'ride';
