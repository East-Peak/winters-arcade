import type { Intent } from './intent';
import { ridePlan } from './ride';

/** The Legs floor of a rider whose record names none. */
const DEFAULT_FLOOR = 0.4;

/**
 * Chase a move: ride as the rider always rides (the script's attacks fire, a prime sprint is
 * allowed, the lane layers all apply) but with push held, paid for in Legs like the player's, and
 * coming through every wheel at once (`comesThrough`). The rider is sent here, and swung off, by the
 * race's allocation once a second; the one exit it takes for itself is the one only it can see:
 * its Legs reaching its floor, and that is immediate.
 */
export const chaseIntent: Intent = {
  think: (view, memory) => {
    const plan = ridePlan(view, memory);
    const floor = view.me.profile.tactics?.floor ?? DEFAULT_FLOOR;
    if (view.me.effort.legs <= floor) return { ...plan, intent: 'ride' };
    return { ...plan, control: { ...plan.control, push: true } };
  },
};
