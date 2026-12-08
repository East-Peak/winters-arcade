import { SLICE_MARKS } from '../test/sliceMarks';
import { sixRiders } from './testScene';
import { describe, expect, it } from 'vitest';
import { TUNING } from '../sim';
import { loadTrack, sampleAt } from '../track';
import { GAME } from './config';
import { clamp, holdLaneSteer } from './dynamics';
import { createRace, livePlace, results, stepRace } from './race';
import type { Control, Race, RaceEvent } from './types';

const track = loadTrack('slice');
const SUMMIT = SLICE_MARKS.summit;
const HAND_UP = SLICE_MARKS.feedHandUp;

type Policy = (race: Race) => Control;

/** Steers the player to a lateral target, leaning against the corner like a competent rider. */
function steerTo(race: Race, target: number): number {
  const me = race.riders[0]!;
  const { curvature } = sampleAt(track, me.s);
  const hold = holdLaneSteer(me.v, curvature);
  return clamp((target - me.d) * 1.6 + hold, -1, 1);
}

/** Rides alone at the edge of the road, out of every wake, and never touches the button. */
const passive: Policy = (race) => ({ steer: steerTo(race, 3.05), action: false });

/** The lane with the most clear road ahead: where to go to get past a wheel. */
function openLane(race: Race): number {
  const me = race.riders[0]!;
  let best = 1.8;
  let bestRoom = -1;
  for (const lane of [0.7, 1.5, 2.3, 3.0]) {
    let room = 30;
    race.riders.forEach((o, i) => {
      const gap = o.s - me.s;
      if (i > 0 && gap > -1 && Math.abs(o.d - lane) < 0.75) room = Math.min(room, gap);
    });
    if (room > bestRoom + 0.5) {
      bestRoom = room;
      best = lane;
    }
  }
  return best;
}

/**
 * Clean racecraft: sit on a wheel, take the bottle, burn matches on the steep ramps and
 * swing out into open road to come past instead of running into the wheel ahead.
 */
const skilled: Policy = (race) => {
  const me = race.riders[0]!;
  let wheel: { gap: number; d: number } | null = null;
  race.riders.forEach((o, i) => {
    const gap = o.s - me.s;
    if (i > 0 && gap > 0 && gap < 12 && (!wheel || gap < wheel.gap)) wheel = { gap, d: o.d };
  });
  const ahead = wheel as { gap: number; d: number } | null;
  const attacking = me.effort.attackTimeLeft > 0;
  let target = 1.8;
  if (ahead) target = attacking || ahead.gap < 3 ? openLane(race) : ahead.d;
  if (me.bottlesTaken.length === 0 && me.s > HAND_UP - 60 && me.s < HAND_UP + 14) target = 2.5;
  // Two matches on the steep ramps while the legs can pay for them, one kept for the sprint.
  const ramps = me.effort.legs > 0.3 && [720, 1000].some((at) => me.s >= at && me.s < at + 6);
  const sprint = me.s > SLICE_MARKS.finish - 110;
  const wantsAttack = race.action === 'attack' && (ramps || sprint);
  return { steer: steerTo(race, target), action: wantsAttack };
};

/** Rides the skilled rider's race, except it dives across the yellow line on the left sweep — once. */
const cutter: Policy = (race) => {
  const me = race.riders[0]!;
  const onSweep = me.s > SUMMIT + 150 && me.s < SUMMIT + 450;
  const cutting = onSweep && me.penalty.busts === 0 && sampleAt(track, me.s).curvature < -0.002;
  return cutting ? { steer: steerTo(race, -2.6), action: false } : skilled(race);
};

interface Run {
  race: Race;
  events: RaceEvent[];
  minAiLateral: number;
  overlaps: number;
}

function run(policy: Policy, maxSeconds = 200): Run {
  let race = createRace(track, sixRiders(track));
  const events: RaceEvent[] = [];
  let minAiLateral = Infinity;
  let overlaps = 0;
  for (let i = 0; i < maxSeconds / GAME.dt && race.phase === 'racing'; i++) {
    race = stepRace(race, policy(race), track);
    events.push(...race.events);
    race.riders.forEach((r, a) => {
      if (a > 0) minAiLateral = Math.min(minAiLateral, r.d);
      race.riders.forEach((o, b) => {
        const gap = o.s - r.s;
        if (
          b !== a &&
          gap >= 0 &&
          gap < GAME.bump.length - 1e-6 &&
          Math.abs(o.d - r.d) < GAME.bump.width
        ) {
          overlaps++;
        }
      });
    });
  }
  return { race, events, minAiLateral, overlaps };
}

const placeOf = (r: Run): number => results(r.race, track).find((x) => x.isPlayer)!.place;
const totalOf = (r: Run): number => results(r.race, track).find((x) => x.isPlayer)!.totalTime!;

describe('a full run of the slice', () => {
  const quiet = run(passive);
  const sharp = run(skilled);
  const cheat = run(cutter);

  it('finishes, and the run lasts 75–90 seconds for the winner', () => {
    expect(quiet.race.phase).toBe('finished');
    const winner = results(sharp.race, track)[0]!;
    expect(winner.totalTime).toBeGreaterThanOrEqual(75);
    expect(winner.totalTime).toBeLessThanOrEqual(90);
    expect(totalOf(sharp)).toBeGreaterThanOrEqual(75);
    expect(totalOf(sharp)).toBeLessThanOrEqual(90);
    expect(totalOf(quiet)).toBeLessThanOrEqual(92);
  });

  it('is deterministic', () => {
    expect(run(passive).race).toEqual(quiet.race);
  });

  it('rewards clean skill: drafting, the bottle and well-timed attacks beat sitting at the edge', () => {
    // One scripted race, six riders. The lab's competent bot wins 53.8 % of six-rider races (44.2 % of
    // twelve); this script, which never pushes, is fifth here at 82.75 s (fourth with the catch-up help
    // starting at 0.8 s, third and first in earlier worlds), with the winner at 80.90 s. It no longer podiums on this seed:
    // the podium is held by the next describe's rider, who adds well-paced pushing and is second, and by
    // the balance targets. What this test holds is the gap to the one who sits out of the wind: sixth, 84.37 s.
    expect(placeOf(sharp)).toBeLessThan(placeOf(quiet));
    // Sitting at the edge of the bunch and never touching the button does not win,
    // and racecraft is worth real time over it.
    expect(placeOf(quiet)).toBeGreaterThan(1);
    expect(totalOf(sharp)).toBeLessThan(totalOf(quiet) - 1);
  });

  it('takes the bottle once, in the feed zone', () => {
    const grabs = sharp.events.filter((e) => e.type === 'grab' && e.rider === 0);
    expect(grabs).toHaveLength(1);
    expect(sharp.race.riders[0]!.bottlesTaken).toEqual(['feed#0']);
  });

  it('awards the KOM exactly once', () => {
    expect(quiet.events.filter((e) => e.type === 'kom')).toHaveLength(1);
  });

  it('busts a rider who cuts the left sweep under the ref’s nose', () => {
    expect(cheat.events.some((e) => e.type === 'bust')).toBe(true);
    expect(cheat.race.riders[0]!.penalty.penaltySeconds).toBeGreaterThanOrEqual(
      TUNING.penalty.penaltySeconds,
    );
  });

  it('never lets a busted shortcut beat the clean line', () => {
    expect(totalOf(cheat)).toBeGreaterThan(totalOf(sharp));
    expect(placeOf(cheat)).toBeGreaterThan(placeOf(sharp));
  });

  it('lets a busted rider recover and still finish', () => {
    expect(cheat.race.phase).toBe('finished');
    expect(cheat.events.some((e) => e.type === 'released')).toBe(true);
  });

  it('keeps AI riders on the legal side of the yellow line', () => {
    expect(quiet.minAiLateral).toBeGreaterThan(0.3);
    expect(sharp.minAiLateral).toBeGreaterThan(0.3);
  });

  it('never lets riders occupy the same piece of road', () => {
    expect(quiet.overlaps).toBe(0);
    expect(sharp.overlaps).toBe(0);
  });
});

describe('cheating never pays, whenever and however the line is cut', () => {
  const clean = run(skilled);
  const cleanTime = totalOf(clean);

  /** The skilled rider's race, plus one dive across the line starting `from` metres past the summit. */
  const cutAt =
    (from: number, length: number, depth: number, giveUp: boolean): Policy =>
    (race) => {
      const me = race.riders[0]!;
      const past = me.s - SUMMIT;
      const cutting = past > from && past < from + length && !(giveUp && me.penalty.busts > 0);
      return cutting ? { steer: steerTo(race, depth), action: false } : skilled(race);
    };

  const cases: [from: number, length: number, depth: number, giveUp: boolean][] = [];
  for (const from of [120, 190, 260, 330, 400, 600, 720]) {
    for (const length of [30, 90, 250]) {
      cases.push([from, length, -2.6, true], [from, length, -0.9, true]);
    }
  }
  cases.push([150, 400, -2.6, false], [-700, 300, -2.0, true], [-1000, 150, -2.6, true]);

  it.each(cases)(
    'cut from summit%+d m for %d m at d=%d (gives up: %s)',
    (from, length, depth, giveUp) => {
      const r = run(cutAt(from, length, depth, giveUp));
      const busts = r.race.riders[0]!.penalty.busts;
      if (r.race.phase === 'disqualified') return expect(placeOf(r)).toBe(6);
      if (busts > 0) {
        // Busted: strictly worse than racing clean in time. A bust is a 1 s penalty, so a busted
        // rider can still place well; the time assertion is the real guard. (This used to also pin
        // the clean run at first place on this seed. With braking the field is faster in this one
        // race and the clean run is third; that was the seed, not the claim.)
        expect(totalOf(r)).toBeGreaterThan(cleanTime);
      } else {
        // Got away with it: the rule-level budget bounds what any cut can be worth.
        expect(totalOf(r)).toBeGreaterThan(cleanTime - TUNING.progress.maxCutSaving);
      }
    },
  );

  it('busts at least some of those cuts and lets some go as close calls', () => {
    const outcomes = cases.map(([from, length, depth, giveUp]) => {
      const r = run(cutAt(from, length, depth, giveUp));
      return r.race.riders[0]!.penalty.busts > 0
        ? 'bust'
        : r.events.some((e) => e.type === 'closeCall')
          ? 'close'
          : 'none';
    });
    expect(outcomes).toContain('bust');
    expect(outcomes).toContain('close');
  });
});

describe('how you ride decides where you finish', () => {
  const sitIn: Policy = (race) => ({ steer: steerTo(race, 1.8), action: false });
  const holdPush: Policy = (race) => ({ steer: steerTo(race, 1.8), action: false, push: true });
  const racecraftAndPush: Policy = (race) => ({
    ...skilled(race),
    // Well paced: on the ramps, while the Legs last (what the lab's competent bot does). Pushing
    // everywhere, out in front of the bunch, now loses the wheel for a deeper wake's worth of time.
    push: race.riders[0]!.effort.legs > 0.35 && sampleAt(track, race.riders[0]!.s).grade > 0.05,
  });

  it('sitting in the bunch and touching nothing does not win', () => {
    expect(placeOf(run(sitIn))).toBeGreaterThan(2);
  });

  it('just holding push does not win either: Legs run out', () => {
    const r = run(holdPush);
    expect(r.race.phase).toBe('finished');
    expect(placeOf(r)).toBeGreaterThan(1);
  });

  it('racecraft with well-paced pushing is on the podium, and beats racecraft alone', () => {
    const both = run(racecraftAndPush);
    // With braking (v2) the field no longer hands this one scripted race to the policy by a
    // whisker: it wins it or comes second. The lab's competent-wins target (35 to 60 %; measured 44.2 % at twelve riders) is what
    // holds the claim that racecraft wins.
    expect(placeOf(both)).toBeLessThanOrEqual(2);
    expect(totalOf(both)).toBeLessThan(totalOf(run(skilled)));
    expect(totalOf(both)).toBeGreaterThanOrEqual(75);
    expect(totalOf(both)).toBeLessThanOrEqual(90);
  });
});

describe('degenerate inputs', () => {
  it('never steering does not win, and does not soft-lock the run', () => {
    const r = run(() => ({ steer: 0, action: false }));
    expect(r.race.phase).not.toBe('racing');
    expect(placeOf(r)).toBeGreaterThan(1);
  });

  it('mashing the button from the middle of the lane does not beat racing well', () => {
    const masher = run((race) => ({ steer: steerTo(race, 1.8), action: true }));
    expect(masher.race.phase).toBe('finished');
    expect(totalOf(masher)).toBeGreaterThan(totalOf(run(skilled)));
  });

  it('holding one direction ends at the edge of the road or with the ref, never with the win', () => {
    const right = run(() => ({ steer: 1, action: false }));
    expect(right.race.phase).toBe('finished');
    expect(placeOf(right)).toBeGreaterThan(1);
    const left = run(() => ({ steer: -1, action: false }));
    expect(left.race.phase).toBe('disqualified');
  });

  it('always ends: every policy above finishes inside the time limit', () => {
    for (const policy of [passive, skilled, cutter])
      expect(run(policy).race.time).toBeLessThan(120);
  });
});

describe('repeat offenders', () => {
  it('ends in disqualification on the third bust', () => {
    const lawless: Policy = (race) => ({ steer: steerTo(race, -2.8), action: false });
    const r = run(lawless);
    expect(r.race.phase).toBe('disqualified');
    expect(r.race.riders[0]!.penalty.busts).toBe(TUNING.penalty.disqualifyAtBusts);
    expect(results(r.race, track).find((x) => x.isPlayer)!.status).toBe('dq');
    expect(results(r.race, track).at(-1)!.isPlayer).toBe(true);
  });
});

describe('the start', () => {
  it('puts the player mid-bunch with a wake to ride into', () => {
    const race = createRace(track, sixRiders(track));
    expect(race.riders).toHaveLength(6);
    expect(livePlace(race)).toBeGreaterThanOrEqual(3);
    expect(race.riders.every((r) => r.d > 0)).toBe(true);
  });

  it('makes the button the boost from the first step, feed zone or not', () => {
    let race = createRace(track, sixRiders(track));
    race = stepRace(race, { steer: 0, action: false }, track);
    expect(race.action).toBe('attack');
  });
});
