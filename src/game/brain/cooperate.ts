import { fatigueMultiplier } from '../../sim';
import { closedPack } from '../megaPack';
import { COOPERATION_EFFORT } from '../../sim/cooperationEffort';
import { sampleAt } from '../../track/query';
import { windAt } from '../shelters';
import { freeSpeed } from './pace';
import { ridePlan, resourceLane } from './ride';
import { steerToward, type BrainView } from './view';
import type { Thought } from './intent';

/** Same pedals and brakes as the player: no added power or group speed multiplier. */
export function cooperatePlan(view: BrainView): Thought {
  const { index, me, race, track } = view;
  const plan = ridePlan(view, me.brain.memory, { script: false, sprint: false });
  const state = race.cooperation!;
  const group = state.groups.find((g) => g.riders.includes(index));
  if (!group) return plan;
  const defect =
    !plan.control.action && state.defect[index] && me.windUp === 0 && me.effort.attackTimeLeft <= 0;
  // Only shared dice start AI attacks here. A defection spends the same match as the player.
  if (plan.control.action || me.windUp > 0 || me.effort.attackTimeLeft > 0 || defect)
    return {
      ...plan,
      control: { ...plan.control, ...(defect && { action: true, opportunistic: true }) },
    };
  const pulling = group.puller === index;
  const front = race.riders[group.riders[0]!]!;
  const following = group.riders
    .map((i) => race.riders[i]!)
    .filter((r) => r.s < me.s - 0.1)
    .sort((a, b) => b.s - a.s)[0];
  const passing =
    pulling &&
    (me.s < front.s || (me.d > 1.8 && following !== undefined && me.s - following.s < 3));
  // Closed crits keep the wide pack, corner funnel and ordinary passing layers.
  // Cooperation chooses who works without folding that field into two road-race files.
  const lane = closedPack(track.course, race.riders.length)
    ? plan.lane!
    : resourceLane(view, passing ? 2.5 : 1.1);
  const ahead = group.riders
    .map((i) => race.riders[i]!)
    .filter((r) => r !== me && r.s > me.s + 0.1 && Math.abs(r.d - lane) < 0.6)
    .sort((a, b) => a.s - b.s)[0];
  const pace = freeSpeed(
    me.profile.strength,
    sampleAt(track, me.s).grade,
    windAt(race, track, me.s).head,
  );
  const sustainable = pace * Math.cbrt(fatigueMultiplier(me.effort, COOPERATION_EFFORT));
  const exposed = me.s >= front.s - 2;
  const stalled = group.puller < 0;
  const ease = stalled && exposed && me.v > sustainable * 0.7;
  const cap =
    pulling && exposed && following
      ? Math.max(0, following.v + (5 - (me.s - following.s)) * 0.5)
      : !pulling && ahead
        ? Math.max(0, ahead.v + (ahead.s - me.s - 3) * 0.5)
        : undefined;
  return {
    ...plan,
    lane,
    control: {
      ...plan.control,
      steer: steerToward(view, lane),
      push: pulling || (ahead !== undefined && ahead.s - me.s > 4),
      ease,
      ...(cap !== undefined && { cap }),
    },
  };
}
