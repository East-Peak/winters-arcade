import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { holdLaneSteer } from '../game/dynamics';
import { createRace, stepRace } from '../game/race';
import { sheltersOf } from '../game/shelters';
import { raceSituation } from '../game/situation';
import type { Control, Race, Rider } from '../game/types';
import { CALM, inFeedWindow, strongestDraft, TUNING, type Wind } from '../sim';
import { occurrences, pieces } from '../track/course';
import { courseDefinition } from '../track/courses';
import { sampleAt } from '../track/query';
import type { Track } from '../track/types';
import { courseTrack } from './play';
import { makeBot } from './personas';
import { deriveSeed } from './rng';
import { variedRoster } from './variation';

/**
 * Goal B3, "selective late": the help for a rider who has lost the wheel fades through the lap, so
 * a rider dropped past the KOM does not get back, while one dropped on the flats does. Each half is
 * a measurement first, then a check that can fail, with a control that must: the taper switched off
 * (`GAME.chase.taper` at 0, full help all lap) must let the late rider back. With SELECTIVE_REPORT
 * set to a path, the numbers are also written there as JSON.
 *
 * The experiment. A real field rides a real race (a varied roster from the seed, the course's own
 * wind). When the third computer rider from the front (by distance; the third of eleven in the default field) crosses the drop place, the
 * main bunch is the group that rider is in (riders within a second of the next wheel); the NAMED bunch
 * rider is the last rider of that group (the wheel a dropped rider reaches first), fixed for the race,
 * and the lab rider is put exactly three seconds behind it (metres over its speed). In the early
 * half the dropped rider is the ordinary competent persona, riding as it would: it drafts, pushes
 * and may boost. In the late half and its control it is the lab's scripted rider: it holds a lane clear of every
 * cup, of every wheel and of every wake, and never presses the button, so it does not boost, and it drafts only
 * as a wake it cannot avoid (the run counts both: zero boosts; at most one second of wake if it regained the
 * bunch, twelve seconds if it did not, see `draftAllowed`). "Regains the bunch" is being within the
 * draft's reach (`TUNING.draft.maxGap`, 10 m, ahead or behind) of the named rider for five seconds
 * running, at any time before the finish. It is not a finishing-time margin.
 */
const course = courseDefinition('winters');
const track = courseTrack('winters');
/** The same lap with tactics off: no move, no jobs, no alliances. The proof is about the catch-up help. */
const untactical: Track = { ...track, course: { ...course, tactics: false } };
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const WINDS: readonly Wind[] = [CALM, ...course.winds.map((o) => o.wind)];
const SLOW = 600_000;
const GAP_SECONDS = 3;
const REGAIN_SECONDS = 5;
const REACH = TUNING.draft.maxGap;
const KOM = occurrences(course, 'kom')[0]!.at;
/** The late drop: the named rider crosses this just past the KOM, so the whole 3 s gap lies beyond it. */
const LATE_AT = KOM + 100;
/** The early drop: the named rider crosses this before 600 m, so the whole 3 s gap lies before it. */
const EARLY_AT = 580;
const LANES = [3.3, 3.0, 2.7, 2.4, 2.1, 1.8, 1.5, 1.2, 0.9];
const cups = pieces(course, 'cup');

const report: Record<string, unknown> = {};

/** Run `fn` with the taper switched off (full help all lap), and put it back. */
function withTaperOff<T>(fn: () => T): T {
  const chase = GAME.chase as { taper: number };
  const saved = chase.taper;
  chase.taper = 0;
  try {
    return fn();
  } finally {
    chase.taper = saved;
  }
}

/** How far ahead, metres, the lab rider looks when it picks a lane. */
const LOOK = [0, 4, 8, 12, 20, 30];
const handUps = occurrences(course, 'feed').map((f) => f.handUp);

/**
 * The lane (metres right of the yellow line) the lab rider rides: the one nearest where it is that
 * keeps it out of every wake (judged by the game's own draft rule, now and a few metres on), out of
 * every cup's reach, and out of the soigneurs' window. Nothing but the road and the others' lanes.
 */
function clearLane(race: Race, on: Track, me: Rider): number {
  const shelters = sheltersOf(race, on);
  const others = race.riders.slice(1);
  /** What a lane costs: a missed cup or hand-up is the worst (it would be a boost), a wake next, a wheel alongside last. */
  const cost = (lane: number): number => {
    let c = 0;
    for (const k of LOOK) {
      const self = { s: me.s + k, d: lane };
      if (handUps.some((h) => inFeedWindow(self, { handUpS: h }))) c += 1000;
      if (strongestDraft(self, others, TUNING.draft, shelters?.slice(1)).reduction > 0) c += 10;
      if (others.some((o) => Math.abs(o.s - self.s) < 6 && Math.abs(o.d - lane) < 1.3)) c += 1;
    }
    for (const cup of cups) {
      if (
        cup.at > me.s - 4 &&
        cup.at < me.s + 40 &&
        Math.abs(cup.d - lane) < GAME.pickups.reach.across + 0.4
      )
        c += 1000;
    }
    return c + Math.abs(lane - me.d) * 0.01;
  };
  return LANES.reduce((best, l) => (cost(l) < cost(best) ? l : best));
}

/** The scripted rider's controls: a clear lane, never the button. */
function scripted(race: Race, on: Track): Control {
  const me = race.riders[0]!;
  const lane = clearLane(race, on, me);
  const { curvature } = sampleAt(on, me.s);
  return {
    steer: Math.max(-1, Math.min(1, (lane - me.d) * 1.6 + holdLaneSteer(me.v, curvature))),
    action: false,
  };
}

/** Who rides the dropped rider: the lab's scripted rider, or the ordinary competent persona. */
type Rides = 'scripted' | 'competent';

interface Outcome {
  seed: number;
  wind: string;
  /** Roster id of the named bunch rider: the last rider of the main bunch when the drop happened. */
  named: string;
  /** How many riders the main bunch had (the named rider included). */
  bunch: number;
  /** Where the lab rider was put, and the named rider's distance then. */
  from: number;
  at: number;
  /** The gap as built, seconds at the named rider's speed. */
  gap: number;
  regained: boolean;
  /** Race distance of the named rider when five seconds within reach was first complete. */
  regainedAt: number | null;
  /** Steps in a wake, and boosts lit or picked up, after the drop (zero boosts for the scripted rider). */
  drafting: number;
  boosts: number;
  /** The closest the lab rider came to the named rider after the drop: metres, and seconds at the named rider's speed. */
  closest: number;
  closestSeconds: number;
}

/**
 * The main bunch at the moment of the drop: the group (riders within a second of the next wheel, the
 * game's own read) that holds the median computer rider, without the lab rider. Its last rider by
 * distance is the named one.
 */
function namedBunchRider(race: Race, on: Track, median: Rider): { named: number; size: number } {
  const { groups } = raceSituation(race, on);
  const at = race.riders.indexOf(median);
  const group = groups.find((g) => g.riders.some((m) => m.kit === at));
  const members = (group?.riders ?? []).map((m) => m.kit).filter((k) => k !== 0);
  if (members.length === 0) members.push(at);
  const last = members.reduce((back, k) => (race.riders[k]!.s < race.riders[back]!.s ? k : back));
  return { named: last, size: members.length };
}

/** One race: the lab rider dropped three seconds off the named bunch rider when the median rider reaches `dropAt`. */
function dropped(
  seed: number,
  wind: Wind,
  dropAt: number,
  by: Rides = 'scripted',
  tactics = false,
): Outcome {
  const on = tactics ? track : untactical;
  const roster = variedRoster(seed, on.course);
  let race = createRace(on, roster, wind);
  const bot =
    by === 'competent' ? makeBot('competent', deriveSeed(seed, 'bot', 'competent')) : null;
  const history: Race[] = [race];
  let named = -1;
  let bunch = 0;
  let from = 0;
  let at = 0;
  let gap = 0;
  let within = 0;
  let regainedAt: number | null = null;
  let drafting = 0;
  let boosts = 0;
  let closest = Infinity;
  let closestSeconds = Infinity;
  let matches = 0;
  const dt = GAME.dt;
  while (race.phase === 'racing') {
    let control: Control;
    if (bot) {
      const seen = history[Math.max(0, history.length - 1 - bot.delaySteps)] as Race;
      control = bot.act({ now: race, seen, track: on });
    } else control = scripted(race, on);
    race = stepRace(race, control, on);
    history.push(race);
    if (history.length > (bot?.delaySteps ?? 0) + 2) history.shift();
    if (named < 0) {
      const ai = race.riders.slice(1).sort((a, b) => b.s - a.s);
      const median = ai[2]!;
      if (median.s < dropAt) continue;
      const found = namedBunchRider(race, on, median);
      named = found.named;
      bunch = found.size;
      const ref = race.riders[named]!;
      const speed = Math.max(ref.v, 1);
      const s = ref.s - GAP_SECONDS * speed;
      const blocked = (): boolean =>
        race.riders.some(
          (r, i) =>
            i !== 0 && Math.abs(r.s - s) < GAME.bump.length * 1.3 && Math.abs(r.d - 2) < 1.5,
        );
      // The gap is built exactly: if a rider is in the way of the place, wait a step and try again
      // (never move the rider back, which would make the gap bigger than three seconds).
      // A late drop lies wholly past the KOM: the rider's own place counts, not just the median's.
      const beforeKom = dropAt > KOM && s < KOM;
      if (beforeKom || blocked()) {
        named = -1;
        continue;
      }
      from = s;
      at = ref.s;
      gap = (ref.s - s) / speed;
      const placed = {
        ...race,
        riders: race.riders.map((r, i) => (i === 0 ? { ...r, s, v: speed } : r)),
      };
      // The scripted rider is put on the lane it would choose, so the drop itself never puts it in a wake.
      race = bot
        ? placed
        : {
            ...placed,
            riders: placed.riders.map((r, i) =>
              i === 0 ? { ...r, d: clearLane(placed, on, r) } : r,
            ),
          };
      history.length = 0;
      history.push(race);
      matches = race.riders[0]!.effort.matches;
      continue;
    }
    const lab = race.riders[0]!;
    const ref = race.riders[named]!;
    if (lab.finishTime !== null || ref.finishTime !== null) break;
    const wake = strongestDraft(lab, race.riders, TUNING.draft, sheltersOf(race, on));
    // Counted until the bunch is regained: once in it, a wake is all there is.
    if (regainedAt === null && wake.reduction > 0) drafting++;
    if (
      (regainedAt === null && lab.effort.matches > matches) ||
      race.events.some((e) => e.type === 'attack' && e.rider === 0)
    )
      boosts++;
    matches = lab.effort.matches;
    const apart = Math.abs(ref.s - lab.s);
    if (apart < closest) {
      closest = apart;
      closestSeconds = apart / Math.max(ref.v, 1);
    }
    within = apart <= REACH ? within + dt : 0;
    if (regainedAt === null && within >= REGAIN_SECONDS) regainedAt = ref.s;
  }
  return {
    seed,
    wind: `${wind.from}/${wind.speed}`,
    named: roster[named]!.id,
    bunch,
    from,
    at,
    gap,
    regained: regainedAt !== null,
    regainedAt,
    drafting,
    boosts,
    closest,
    closestSeconds,
  };
}

/** How far from three seconds the gap as built may be: it is built exactly, so this is only rounding. */
const GAP_TOLERANCE = 0.01;
/**
 * The wake a rider may sit in, by what it did. A rider who regained the bunch is held to one second (60 steps):
 * a wake is the one thing that could have carried it back, so it must not have had one. A rider who did not
 * regain it may have twelve seconds (720 steps): no lane is always free of a wake, and with twelve riders there
 * are stragglers between the dropped rider and the bunch whose wheels it passes (measured 65 to 670 steps in 14 of
 * the 32 laps the suite rides, the worst 11.2 s behind a rider who is himself behind the bunch). A wake that did
 * not bring the rider back cannot help the claim "it does not get back", so the wider allowance is only given there.
 */
const DRAFT_IF_REGAINED = 60;
const DRAFT_IF_NOT = 720;
const draftAllowed = (o: Pick<Outcome, 'regained'>): number =>
  o.regained ? DRAFT_IF_REGAINED : DRAFT_IF_NOT;

/**
 * The premises of a late arm (the taper on, and the control with it off), each checked the same
 * way: the three seconds is built within tolerance, the whole gap lies past the KOM, and the rider
 * neither boosted nor drafted beyond the stated tolerance. A control that regained the bunch by
 * drafting would say nothing about the taper, so it is held to the same premises.
 */
function lateProblems(arm: readonly Outcome[]): string[] {
  return arm.flatMap((o) => {
    const bad: string[] = [];
    if (Math.abs(o.gap - GAP_SECONDS) > GAP_TOLERANCE) bad.push(`gap ${o.gap}`);
    if (o.from < KOM) bad.push(`drop starts at ${o.from}, before the KOM`);
    if (o.boosts !== 0) bad.push(`${o.boosts} boosts`);
    if (o.drafting > draftAllowed(o)) bad.push(`drafted ${o.drafting} steps`);
    return bad.length > 0 ? [`${o.wind} seed ${o.seed}: ${bad.join(', ')}`] : [];
  });
}

describe('the wake allowance', () => {
  const rider = (regained: boolean, drafting: number): Outcome => ({
    seed: 1,
    wind: 'calm',
    named: 'x',
    bunch: 4,
    from: KOM + 50,
    at: KOM + 100,
    gap: GAP_SECONDS,
    regained,
    regainedAt: regained ? 6000 : null,
    drafting,
    boosts: 0,
    closest: 20,
    closestSeconds: 1,
  });

  it('is one second for a rider who regained the bunch, and twelve for one who did not', () => {
    expect(lateProblems([rider(true, 60)])).toEqual([]);
    expect(lateProblems([rider(true, 61)])).toHaveLength(1);
    expect(lateProblems([rider(false, 720)])).toEqual([]);
    expect(lateProblems([rider(false, 721)])).toHaveLength(1);
  });
});

const field = (dropAt: number, by: Rides = 'scripted', tactics = false): Outcome[] =>
  WINDS.flatMap((wind) => SEEDS.map((seed) => dropped(seed, wind, dropAt, by, tactics)));
const count = (o: readonly Outcome[]): number => o.filter((x) => x.regained).length;
const windKey = (w: Wind): string => `${w.from}/${w.speed}`;
const byWind = (o: readonly Outcome[]): Record<string, string> =>
  Object.fromEntries(
    WINDS.map((w) => {
      const mine = o.filter((x) => x.wind === windKey(w));
      return [windKey(w), `${count(mine)}/${mine.length}`];
    }),
  );
/** The closest approach per wind: the mean over the seeds, in metres and in seconds. */
const closestByWind = (
  o: readonly Outcome[],
): Record<string, { metres: number; seconds: number }> =>
  Object.fromEntries(
    WINDS.map((w) => {
      const mine = o.filter((x) => x.wind === windKey(w));
      const mean = (f: (x: Outcome) => number): number =>
        Math.round((100 * mine.reduce((n, x) => n + f(x), 0)) / mine.length) / 100;
      return [
        windKey(w),
        { metres: mean((x) => x.closest), seconds: mean((x) => x.closestSeconds) },
      ];
    }),
  );

describe(
  'selective late: a rider dropped by 3 s',
  () => {
    const late = field(LATE_AT);
    // Ruling 19: the proof is about the catch-up help, so the arms above ride with tactics off (as shipped).
    // With tactics on, a rider dropped past the KOM may get back when the field sits up: reported, gated.
    const lateWithTactics = field(LATE_AT, 'scripted', true);

    // The early half asks only for the gap: its rider is the ordinary competent persona, riding as it would.
    const early = field(EARLY_AT, 'competent');

    // The control's arm, ridden once for the measured test and the control.
    let taperOff: Outcome[] | undefined;
    const off = (): Outcome[] => (taperOff ??= withTaperOff(() => field(LATE_AT)));

    it('the experiment is what it says: a real 3 s gap on the right side of its line; the late rider does not boost and drafts only within its wake allowance', () => {
      for (const o of early)
        expect(Math.abs(o.gap - GAP_SECONDS)).toBeLessThanOrEqual(GAP_TOLERANCE);
      expect(lateProblems(late)).toEqual([]);
      for (const o of early) expect(o.at, JSON.stringify(o)).toBeLessThanOrEqual(600);
    });

    it('dropped 3 s just past the KOM, the rider does not regain the bunch by the finish', () => {
      report['late'] = {
        at: LATE_AT,
        regained: count(late),
        of: late.length,
        byWind: byWind(late),
        closest: closestByWind(late),
        late,
      };
      expect(count(late), JSON.stringify(late)).toBe(0);
    });

    // Measured: 27 of 32 (calm 6, 225/4 8, 225/7 7, northerly 6 of 8). The rider is the competent persona,
    // riding as it would: it drafts, pushes and may boost.
    it('dropped 3 s before 600 m, the rider regains the bunch in at least half the seeds', () => {
      report['early'] = {
        at: EARLY_AT,
        regained: count(early),
        of: early.length,
        byWind: byWind(early),
        closest: closestByWind(early),
        early,
      };
      expect(count(early) / early.length, JSON.stringify(early)).toBeGreaterThanOrEqual(0.5);
    });

    it('with tactics on, a rider dropped 3 s just past the KOM gets back in no more than 15% of races', () => {
      expect(lateProblems(lateWithTactics)).toEqual([]);
      report['late-tactics-on'] = {
        at: LATE_AT,
        regained: count(lateWithTactics),
        of: lateWithTactics.length,
        byWind: byWind(lateWithTactics),
        closest: closestByWind(lateWithTactics),
        lateWithTactics,
      };
      expect(
        count(lateWithTactics) / lateWithTactics.length,
        JSON.stringify(lateWithTactics),
      ).toBeLessThanOrEqual(0.15);
    });

    it('measured, not asserted: the scripted rider early; the late closest approach with the taper on and off', () => {
      const scriptedEarly = field(EARLY_AT);
      report['early-scripted'] = {
        regained: count(scriptedEarly),
        of: scriptedEarly.length,
        byWind: byWind(scriptedEarly),
      };
      report['late-closest'] = {
        taperOn: { closest: closestByWind(late), regained: count(late) },
        taperOff: { closest: closestByWind(off()), regained: count(off()) },
      };
      expect(Object.keys(report)).toContain('late-closest');
      // What the taper does even where "regains the bunch" cannot show it: without it the dropped rider
      // gets less than half as near the named rider in every wind.
      const near = closestByWind(late);
      const nearOff = closestByWind(off());
      for (const w of WINDS)
        expect(nearOff[windKey(w)]!.metres, windKey(w)).toBeLessThan(near[windKey(w)]!.metres / 2);
    });

    it('control: with the taper off (full help all lap) the late rider DOES regain the bunch, so the late half fails', () => {
      const control = off();
      // The same premises as the taper-on arm: no catching through a wake or a boost, the same gap.
      expect(lateProblems(control)).toEqual([]);
      report['control'] = {
        at: LATE_AT,
        regained: count(control),
        of: control.length,
        byWind: byWind(control),
        control,
      };
      // Marginal, and said so: two of 32 regain it (northerly, two seeds), so the zero bar fails but only
      // just. Where the regain definition cannot show the taper's work, the closest approach does (the
      // measured test above: about 65 m with the taper, 18 to 28 m without).
      expect(count(control), JSON.stringify(control)).toBeGreaterThan(0);
    });

    it('writes its numbers when asked', () => {
      if (process.env.SELECTIVE_REPORT)
        writeFileSync(process.env.SELECTIVE_REPORT, JSON.stringify(report, null, 1));
    });
  },
  SLOW,
);
