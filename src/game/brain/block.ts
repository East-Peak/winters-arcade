import { powerMultiplier } from '../../sim';
import { sampleAt } from '../../track/query';
import { GAME } from '../config';
import { acceleration } from '../dynamics';
import { windAt } from '../shelters';
import type { Memory, Rider } from '../types';
import type { Intent } from './intent';
import { ridePlan } from './ride';
import type { BrainView } from './view';
import { steerToward } from './view';

/** A blocker holding the front never goes under this share of the pace the field would ride. */
export const BLOCK_FLOOR = 0.85;
/** It starts to ease again this far (m/s) above the floor, so the floor is never crossed. */
const EASE_MARGIN = 0.3;
/** Riders this far behind (m) are the ones whose lane the blocker holds. */
const LANE_LOOK = 40;
/** The Legs floor of a rider whose record names none. */
const DEFAULT_FLOOR = 0.4;

/**
 * The speed at which a rider of this strength stops accelerating on this road (grade, and the
 * headwind in m/s), riding in clear air with no boost: where the equation of motion balances.
 */
export function freeSpeed(strength: number, grade: number, headwind: number): number {
  let low = 0.5;
  let high: number = GAME.dynamics.maxSpeed;
  const f = (v: number): number => acceleration(v, grade, strength, 0, GAME.dynamics, headwind);
  if (f(high) >= 0) return high;
  if (f(low) <= 0) return low;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (f(mid) > 0) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/**
 * The pace the field would ride here without this blocker: the free speed of the riders who are not
 * in the move, at the blocker's own place, by their strength. It is the physics, not what the field
 * is doing, so a field slowed by the blocker does not drag the floor down with it. Null when the field
 * has nobody in it.
 */
export function fieldPace(view: BrainView): number | null {
  const { index, race, track, me } = view;
  const { members } = race.allocation;
  let sum = 0;
  let n = 0;
  race.riders.forEach((r, j) => {
    if (j === index || members[j] === true || r.finishTime !== null) return;
    sum += r.profile.strength * powerMultiplier({ ...r.effort, attackTimeLeft: 0, stack: 0 });
    n++;
  });
  if (n === 0) return null;
  const { grade } = sampleAt(track, me.s);
  return freeSpeed(sum / n, grade, windAt(race, track, me.s).head);
}

/**
 * The lane the chasers are using: the mean lane of the riders of the field behind the blocker, within
 * LANE_LOOK metres, or the blocker's own if there is nobody. Held in the middle of them, each has room
 * to come round on its own side.
 */
function chasersLane(view: BrainView): number {
  const { index, me, race } = view;
  const { members } = race.allocation;
  let sum = 0;
  let n = 0;
  race.riders.forEach((r: Rider, j) => {
    const behind = me.s - r.s;
    if (j === index || members[j] === true || r.finishTime !== null) return;
    if (behind > 0 && behind < LANE_LOOK) {
      sum += r.d;
      n++;
    }
  });
  return n === 0 ? me.d : sum / n;
}

/**
 * Block for an ally in the move, with the controls a player has (steer, push, ease) and never a speed
 * ceiling. **Approach:** until it has the front of the field, ride as a chaser would (push while it
 * has the Legs, come through every wheel) with no slowing. **Hold:** on the front it stops pushing,
 * takes the middle of the lanes of the field behind it (once, and keeps it: a rider that steered across to
 * mirror the chasers would be a wall) and eases whenever it is above 85% of the pace the field would ride;
 * the chasers must come round. **Release** is the allocation's: when the move is caught, an ally
 * leaves it, the blocker has been passed for more than two seconds or is inside the last stretch.
 * Its scripted attacks wait (they fire when it rides again) and it never sprints for a prime; what it
 * remembers about a prime is carried through. Memory: `hold` (1 once it has the front) and `lane`.
 */
export const blockIntent: Intent = {
  think: (view, memory) => {
    const plan = ridePlan(view, memory, { sprint: false, script: false });
    const { index, me, race } = view;
    const { members } = race.allocation;
    const carried: Memory = plan.memory ?? memory;
    let front = true;
    for (let j = 0; j < race.riders.length; j++) {
      const r = race.riders[j] as Rider;
      if (j !== index && members[j] !== true && r.finishTime === null && r.s > me.s) front = false;
    }
    if (!front && memory.hold !== 1) {
      const push = me.effort.legs > (me.profile.tactics?.floor ?? DEFAULT_FLOOR);
      return { ...plan, control: { ...plan.control, ...(push && { push: true }) } };
    }
    const lane = memory.hold === 1 ? (memory.lane as number) : chasersLane(view);
    const pace = fieldPace(view);
    const ease = pace !== null && me.v > BLOCK_FLOOR * pace + EASE_MARGIN;
    const held: Memory = memory.hold === 1 ? carried : { ...carried, hold: 1, lane };
    return {
      control: { steer: steerToward(view, lane), action: false, ...(ease && { ease: true }) },
      lane,
      memory: held,
    };
  },
};
