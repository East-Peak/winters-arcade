import { CALM } from '../sim';
import { loadTrack } from '../track';
import { NO_WILD } from '../track/wild';
import { createRace, stepRace } from '../game/race';
import { aiControl } from '../game/brain';
import { stepCooperation } from '../game/cooperation';
import { GAME } from '../game/config';

/** Flat/calm equal riders, no resources or attacks. Ten measured minutes after ten minutes settling. */
export function cooperationSpeed(size: number, mode: 'rotate' | 'fixed' | 'cruise' = 'rotate') {
  const full = loadTrack('winters');
  const track = {
    ...full,
    course: {
      ...full.course,
      pieces: full.course.pieces
        .filter((p) => p.kind === 'finish')
        .map((p) => ({ ...p, at: 100000 })),
    },
    samples: full.samples.map((s) => ({ ...s, grade: 0, curvature: 0 })),
  };
  let race = createRace(track, undefined, CALM, NO_WILD, { cooperation: true, seed: 1 });
  race = {
    ...race,
    pickups: [],
    riders: race.riders.slice(0, size).map((r, i) => ({
      ...r,
      isPlayer: false,
      s: 200 - i * 3,
      d: 1.1,
      v: 22,
      profile: { ...r.profile, strength: 1, attacksAt: [], takesBottle: false, timid: true },
      effort: { ...r.effort, matches: 0 },
    })),
  };
  const settling = 600;
  const measured = 600;
  let start = 0;
  let legs = 0;
  let exposed = 0;
  let splitSeconds = 0;
  let fixedFrontShare = 0;
  for (let frame = 0; frame < (settling + measured) / GAME.dt; frame++) {
    let state = stepCooperation(race.cooperation!, race.riders, race.time, 100000, () => 1);
    if (mode === 'fixed')
      state = {
        ...state,
        work: race.riders.map((_, i) => i === 0),
        groups: state.groups.map((g) => ({
          ...g,
          queue: g.riders.includes(0) ? [0] : [],
          puller: g.riders.includes(0) ? 0 : -1,
        })),
      };
    race = { ...race, cooperation: state };
    if (frame === settling / GAME.dt) start = Math.max(...race.riders.map((r) => r.s));
    const before = state;
    race = stepRace(
      race,
      mode === 'cruise' ? { steer: 0, action: false } : aiControl(0, race, track),
      track,
    );
    race = {
      ...race,
      cooperation: stepCooperation(before, race.riders, race.time, 100000, () => 1),
    };
    if (frame >= settling / GAME.dt) {
      if (race.cooperation!.groups.length !== 1) splitSeconds += GAME.dt;
      if (
        race.riders[0]!.s >= Math.max(...race.riders.map((r) => r.s)) - 2 &&
        race.riders[0]!.draft < 0.1
      )
        fixedFrontShare += GAME.dt / measured;
      legs += ((race.riders.reduce((s, r) => s + r.effort.legs, 0) / size) * GAME.dt) / measured;
      exposed +=
        (race.riders.filter((r) => r.pushing && r.draft < 0.1).length * GAME.dt) / measured;
    }
  }
  return {
    size,
    mode,
    speed: (Math.max(...race.riders.map((r) => r.s)) - start) / measured,
    legs,
    exposed,
    splitSeconds,
    fixedFrontShare,
    pullers: race.cooperation!.pulls.filter((s) => s > 1).length,
    finished: race.riders.some((r) => r.finishTime !== null),
    spread: Math.max(...race.riders.map((r) => r.s)) - Math.min(...race.riders.map((r) => r.s)),
  };
}
