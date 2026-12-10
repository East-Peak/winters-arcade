import { sampleAt } from '../../track/query';
import { windAt } from '../shelters';
import { freeSpeed } from './pace';
import { ridePlan, resourceLane } from './ride';
import { steerToward, type BrainView } from './view';
import type { Thought } from './intent';

/** Same pedals and brakes as the player: no added power or group speed multiplier. */
export function cooperatePlan(view: BrainView): Thought {
  const { index, me, race, track } = view;
  const plan = ridePlan(view);
  const state = race.cooperation!;
  const group = state.groups.find((g) => g.riders.includes(index));
  if (!group) return plan;
  const defect =
    !plan.control.action && state.defect[index] && me.windUp === 0 && me.effort.attackTimeLeft <= 0;
  // Preserve scripts, prime sprints and pickup attacks. A late defection spends a real match.
  if (plan.control.action || me.windUp > 0 || me.effort.attackTimeLeft > 0 || defect)
    return {
      ...plan,
      control: { ...plan.control, ...(defect && { action: true, opportunistic: true }) },
    };
  const pulling = group.puller === index;
  const front = race.riders[group.riders[0]!]!;
  const leader = race.riders[group.puller];
  const yielding = !pulling && leader !== undefined && me.s >= leader.s - 1;
  const lane = resourceLane(view, yielding || group.puller < 0 ? 2.5 : 1.1);
  const ahead = group.riders
    .map((i) => race.riders[i]!)
    .filter((r) => r !== me && r.s > me.s + 0.1 && Math.abs(r.d - lane) < 0.6)
    .sort((a, b) => a.s - b.s)[0];
  const pace = freeSpeed(
    me.profile.strength,
    sampleAt(track, me.s).grade,
    windAt(race, track, me.s).head,
  );
  const exposed = me.s >= front.s - 2;
  const stalled = group.puller < 0;
  const ease =
    !pulling && (yielding || (stalled && exposed)) && me.v > pace * (stalled ? 0.88 : 0.95);
  const cap = !pulling && ahead ? Math.max(0, ahead.v + (ahead.s - me.s - 3) * 0.5) : undefined;
  return {
    ...plan,
    lane,
    control: {
      ...plan.control,
      steer: steerToward(view, lane),
      push: pulling,
      ease,
      ...(cap !== undefined && { cap }),
    },
  };
}
