import type { Race } from '../game/types';
import { createLeaderObserver } from './leaderRuleStudy';
import { loadTrack, type CourseId } from '../track';
import { finishLine } from '../track/course';
import { CALM } from '../sim';
import { NO_WILD } from '../track/wild';
import { createRace, stepRace } from '../game/race';
import { aiControl } from '../game/brain';
import { GAME } from '../game/config';
import { stepCooperation, workProbability, type WorkIncentives } from '../game/cooperation';
import { variedRoster } from './variation';
import { leaderFreeTrack } from '../game/leaderFree';

export type CooperationArm = 'organized' | 'committed' | 'mixed' | 'refusing' | 'bunch-refuses';
/** Matched physical intervention: same twelve riders, positions, legs and scripts in every arm.
 * First N riders start 50m clear with 1000m left. First legal finish resolves survival;
 * Survival uses the existing move observer (members may join or be dropped). Catch time is
 * first physical contact (<=1s) between the original break and any original chaser, including a bridge.
 */
export function cooperationScenario(
  course: CourseId,
  seed: number,
  size: number,
  arm: CooperationArm,
  controlled = false,
  onStep?: (race: Race) => void,
) {
  const track = leaderFreeTrack(loadTrack(course), true);
  const finish = finishLine(track.course).at;
  let race = createRace(track, variedRoster(seed, track.course), CALM, NO_WILD, {
    cooperation: true,
    seed,
  });
  race = {
    ...race,
    ...(controlled && { pickups: [] }),
    riders: race.riders.map((r, i) => ({
      ...r,
      isPlayer: false,
      ...(controlled && {
        profile: { ...r.profile, strength: 1, attacksAt: [], timid: true },
        effort: { ...r.effort, matches: 0 },
      }),
      s: finish - 1000 - (i < size ? i * 3 : 50 + (i - size) * 3),
      v: 22,
      attacksUsed: r.profile.attacksAt.filter(
        (at) => at < finish - 1000 - (i < size ? i * 3 : 50 + (i - size) * 3),
      ).length,
    })),
  };
  const probability = (x: WorkIncentives) => {
    if (arm === 'bunch-refuses') return x.ahead ? 1 : 0;
    if (arm === 'organized') return 1;
    if (arm === 'committed' && x.ahead) return 1;
    if (arm === 'refusing' && x.ahead) return 0;
    return workProbability(x);
  };
  race = {
    ...race,
    cooperation: stepCooperation(race.cooperation!, race.riders, 0, finish, probability),
  };
  const observer = createLeaderObserver(race);
  let catchTime: number | null = null,
    liveTime = 0,
    stalledTime = 0,
    maxWorkers = 0;
  let livePulls: readonly number[] = race.cooperation!.pulls;
  let stallRun = 0;
  while (race.time < 120 && !race.riders.some((r) => r.finishTime !== null)) {
    const before = race.cooperation!;
    const control = aiControl(0, race, track);
    const next = stepRace(race, control, track);
    observer.observe(race, next);
    race = {
      ...next,
      cooperation: stepCooperation(before, next.riders, next.time, finish, probability),
    };
    onStep?.(race);
    const episode = observer.result().moves[0];
    const wasLive = !episode || episode.end === 'censored' || episode.end === 'finish';
    const rear = Math.min(...race.riders.slice(0, size).map((r) => r.s));
    const fieldRider = race.riders.slice(size).reduce((a, b) => (a.s > b.s ? a : b));
    if (catchTime === null && rear - fieldRider.s <= Math.max(fieldRider.v, 5))
      catchTime = race.time;
    const chasing = race
      .cooperation!.groups.filter((g) => g.riders.some((i) => i >= size))
      .sort((a, b) => b.riders.length - a.riders.length)[0];
    maxWorkers = Math.max(maxWorkers, chasing?.queue.length ?? 0);
    if (wasLive) {
      liveTime += GAME.dt;
      livePulls = race.cooperation!.pulls;
      if (chasing?.queue.length === 0) {
        const was = stallRun;
        stallRun += GAME.dt;
        if (was < 6 && stallRun >= 6) stalledTime += stallRun;
        else if (was >= 6) stalledTime += GAME.dt;
      } else stallRun = 0;
    }
  }
  const finishers = race.riders
    .map((r, i) => ({ i, time: r.finishTime ?? Infinity }))
    .sort((a, b) => a.time - b.time);
  const resolved = Number.isFinite(finishers[0]!.time);
  return {
    seed,
    course,
    size,
    arm,
    survived: observer.result().moves[0]?.survived ?? false,
    resolved,
    catchTime,
    maxWorkers,
    liveTime,
    stalledTime,
    winnerFromBreak: resolved && finishers[0]!.i < size,
    pulls: livePulls,
  };
}

export function summarizeCooperation(
  rows: readonly {
    survived: boolean;
    resolved: boolean;
    catchTime: number | null;
    liveTime: number;
    stalledTime: number;
    pulls: readonly number[];
  }[],
) {
  const resolved = rows.filter((r) => r.resolved);
  const caught = rows.filter((r) => r.catchTime !== null);
  const pulls = rows.reduce<number[]>((sum, r) => r.pulls.map((n, i) => n + (sum[i] ?? 0)), []);
  const total = pulls.reduce((a, b) => a + b, 0);
  const live = rows.reduce((s, r) => s + r.liveTime, 0);
  return {
    races: rows.length,
    resolved: resolved.length,
    survival: resolved.length ? resolved.filter((r) => r.survived).length / resolved.length : null,
    catchRate: rows.length ? caught.length / rows.length : null,
    catchTime: caught.length ? caught.reduce((s, r) => s + r.catchTime!, 0) / caught.length : null,
    stallShare: live ? rows.reduce((s, r) => s + r.stalledTime, 0) / live : null,
    pullShares: pulls.map((p) => (total ? p / total : 0)),
  };
}
