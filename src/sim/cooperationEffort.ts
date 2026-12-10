import {
  tickEffort,
  fatigueMultiplier,
  powerMultiplier,
  type Effort,
  type EffortLoad,
} from './effort';
import { TUNING, type EffortTuning } from './tuning';

/** Opt-in shared physiology. Wind costs Legs; shelter pays for the next turn.
 * Matches buy acceleration, not recovery. No rider or group-specific power. */
export const COOPERATION_EFFORT: EffortTuning = {
  ...TUNING.effort,
  fatigueThreshold: 0.8,
  fatigueFloor: 0.55,
  attackMatchCost: 0.12,
};

export const COOPERATION_LOAD = { sustainable: 0.5, response: 0.24 };

/** Cruise cost follows aerodynamic work: slowing down is sustainable, shelter restores Legs.
 * airLoad is clear-air drag + rolling work relative to fresh cruising power. */
export function tickCooperationEffort(
  e: Effort,
  dt: number,
  load: EffortLoad,
  airLoad: number,
  powerLoad: number,
): Effort {
  const demand = Math.min(airLoad, powerLoad);
  return tickEffort(
    e,
    dt,
    { ...load, grade: Math.max(0, load.grade), pushing: false },
    {
      ...COOPERATION_EFFORT,
      cruiseRecovery: COOPERATION_LOAD.response * (COOPERATION_LOAD.sustainable - demand),
      draftRecovery: COOPERATION_LOAD.response * demand * TUNING.draft.maxReduction,
    },
  );
}

/** Matches are a separate short energy store, not restored sustainable power. */
export function cooperationPower(e: Effort, pushBonus: number): number {
  return (
    fatigueMultiplier(e, COOPERATION_EFFORT) * (1 + pushBonus + (powerMultiplier(e) - 1) * e.legs)
  );
}
