/**
 * The yellow line, measured one crossing at a time. The league and `npm run styles` say how a
 * race went (busts, disqualifications); this says how each trip over the line ended, because
 * that is what a rider weighs: is the ref there, and does it matter. It measures only; nothing
 * here changes a rule. `scripts/crossing-study.mjs` runs it.
 *
 * A crossing is an excursion over the line longer than the offense time (`TUNING.centerline`):
 * shorter dips are counted apart as brief. An excursion ends when the rider is back in lane and
 * the detector has cleared, so a dither is one crossing, as the rules judge it.
 */
import { GAME } from '../game/config';
import type { Race, Rider } from '../game/types';
import { TUNING } from '../sim';
import type { CourseId } from '../track/course';
import { realRoots, type OverrideRoots } from './overrides';
import { withOverrides } from './league/knobs';
import type { PersonaId } from './personas';
import { raceSeed } from './plan';
import { courseTrack, playRace } from './play';
import type { StyleId } from './styles';

/**
 * How a crossing ended: busted on `sight` (the ref was in range when the offense time ran out),
 * a `closeCall` (out of range: a glare, no penalty), busted by `count` (the close call that
 * filled the book), `upgraded` (a close call, then the ref arrived and busted it), or `nothing`
 * (no rule answered: the rider was already held).
 */
export type CrossingOutcome = 'sight' | 'closeCall' | 'count' | 'upgraded' | 'nothing';

export interface Crossing {
  /** Race time the excursion began, s. */
  readonly at: number;
  /** Seconds the rider spent left of the line in it. */
  readonly overSeconds: number;
  readonly outcome: CrossingOutcome;
  /** Metres from the rider to the ref (signed: ahead is positive) when the rules first answered; null if they never did. */
  readonly motoDistance: number | null;
}

export interface CrossingRace {
  readonly crossings: readonly Crossing[];
  /** Dips over the line too short to be judged. */
  readonly brief: number;
  /** Every bust, the ones the rules made (a re-armed offense counts again). */
  readonly busts: number;
  /** Seconds the player was racing, and how many of them the ref was within `motoRange`. */
  readonly raceSeconds: number;
  readonly inRangeSeconds: number;
}

/** What the watcher needs to know about one step of the player's race. */
export interface StepView {
  /** The player is still racing (not home, not out). */
  readonly racing: boolean;
  /** Left of the line right now. */
  readonly over: boolean;
  /** The detector's clock is back at zero. */
  readonly clear: boolean;
  /** The free lesson at the start: the ref glares, nothing is held against the rider. */
  readonly lesson: boolean;
  readonly motoDistance: number;
  readonly closeCall: boolean;
  readonly bust: 'offense' | 'repeat' | null;
}

export interface CrossingWatcher {
  step(view: StepView): void;
  finish(): CrossingRace;
}

interface Excursion {
  readonly at: number;
  readonly lesson: boolean;
  steps: number;
  outcome: CrossingOutcome | null;
  distance: number | null;
}

export function createCrossingWatcher(rules: {
  readonly dt: number;
  readonly offenseTime: number;
  readonly motoRange: number;
}): CrossingWatcher {
  const { dt, offenseTime, motoRange } = rules;
  const crossings: Crossing[] = [];
  let raceSteps = 0;
  let inRangeSteps = 0;
  let busts = 0;
  let brief = 0;
  let open: Excursion | null = null;

  const close = (): void => {
    if (!open) return;
    const overSeconds = open.steps * dt;
    if (!open.lesson) {
      if (open.outcome !== null || overSeconds > offenseTime + 1e-9) {
        crossings.push({
          at: open.at,
          overSeconds,
          outcome: open.outcome ?? 'nothing',
          motoDistance: open.distance,
        });
      } else {
        brief++;
      }
    }
    open = null;
  };

  return {
    step(view) {
      if (!view.racing) return;
      raceSteps++;
      if (Math.abs(view.motoDistance) <= motoRange) inRangeSteps++;
      if (view.bust !== null) busts++;
      if (view.over && !open) {
        open = {
          at: (raceSteps - 1) * dt,
          lesson: view.lesson,
          steps: 0,
          outcome: null,
          distance: null,
        };
      }
      const now = open as Excursion | null;
      if (!now) return;
      if (view.over) now.steps++;
      if (view.closeCall) {
        if (now.outcome === null) {
          now.outcome = 'closeCall';
          now.distance = view.motoDistance;
        }
        if (view.bust === 'repeat') now.outcome = 'count';
      } else if (view.bust === 'offense') {
        if (now.outcome === null) {
          now.outcome = 'sight';
          now.distance = view.motoDistance;
        } else if (now.outcome === 'closeCall') now.outcome = 'upgraded';
      }
      if (!view.over && view.clear) close();
    },
    finish() {
      close();
      return {
        crossings,
        brief,
        busts,
        raceSeconds: raceSteps * dt,
        inRangeSeconds: inRangeSteps * dt,
      };
    },
  };
}

/** One step of a race, as the watcher reads it. Tuning is read now, so a `--set` in force is the one judged. */
export function viewOf(before: Race, after: Race, lessonEnd: number): StepView {
  const was = before.riders[0] as Rider;
  const me = after.riders[0] as Rider;
  const bust = after.events.find((e) => e.type === 'bust');
  return {
    racing: before.phase === 'racing' && was.finishTime === null,
    over: me.d < TUNING.centerline.overLineD,
    clear: me.centerline.timeOver === 0,
    lesson: me.s < lessonEnd,
    motoDistance: after.moto.s - me.s,
    closeCall: after.events.some((e) => e.type === 'closeCall'),
    bust: bust ? (bust.type === 'bust' && bust.cause === 'repeat' ? 'repeat' : 'offense') : null,
  };
}

/** One race of a style on a course: what the record says, and what the watcher saw. */
export interface CrossingResult {
  readonly course: string;
  readonly style: string;
  readonly index: number;
  /** `dq` is a disqualification (the third bust). */
  readonly status: string;
  readonly place: number;
  readonly busts: number;
  readonly lineSec: number;
  readonly crossing: CrossingRace;
}

export interface CrossingSetup {
  readonly course: CourseId;
  readonly style: PersonaId | StyleId;
  /** The master seed: race `i` is `raceSeed(seed, i)`, as everywhere in the lab. */
  readonly seed: number;
  readonly field?: number;
  readonly laps?: number;
}

export interface CrossingJob extends CrossingSetup {
  readonly from: number;
  readonly to: number;
  /** `--set` specs in force for these races only. */
  readonly set: readonly string[];
}

/** Rides race `index` and watches the line. Rides under whatever tuning is in force. */
export function rideCrossingRace(setup: CrossingSetup, index: number): CrossingResult {
  const lessonEnd = courseTrack(setup.course).course.lesson.freeUntil;
  const watcher = createCrossingWatcher({
    dt: GAME.dt,
    offenseTime: TUNING.centerline.offenseTime,
    motoRange: TUNING.centerline.motoRange,
  });
  const record = playRace({
    seed: raceSeed(setup.seed, index),
    persona: setup.style,
    course: setup.course,
    onStep: (before, after) => watcher.step(viewOf(before, after, lessonEnd)),
    ...(setup.field !== undefined && { field: setup.field }),
    ...(setup.laps !== undefined && { laps: setup.laps }),
  });
  return {
    course: setup.course,
    style: setup.style,
    index,
    status: record.status,
    place: record.place,
    busts: record.busts,
    lineSec: record.lineSec,
    crossing: watcher.finish(),
  };
}

/** Races `from` to `to` of a job, under its tuning, which is put back after. Pure in the job. */
export function rideCrossingJob(
  job: CrossingJob,
  roots: OverrideRoots = realRoots(),
): CrossingResult[] {
  return withOverrides(job.set, roots, () => {
    const out: CrossingResult[] = [];
    for (let i = job.from; i < job.to; i++) out.push(rideCrossingRace(job, i));
    return out;
  });
}

export interface CrossingRow {
  readonly course: string;
  readonly style: string;
  readonly races: number;
  readonly crossings: number;
  readonly crossingsPerRace: number;
  /** Dips too short to be judged, per race. */
  readonly briefPerRace: number;
  /** Shares of crossings: busted on sight (a close call the ref then arrived to bust included), close call, bust by count, nothing at all. */
  readonly sightShare: number;
  readonly closeCallShare: number;
  readonly countShare: number;
  readonly freeShare: number;
  /** Mean seconds over the line per crossing, and mean metres to the ref when the rules answered. */
  readonly overSeconds: number;
  readonly refDistance: number;
  /** Share of race time the ref was within range. */
  readonly inRangeShare: number;
  readonly bustsPerRace: number;
  readonly dqRate: number;
  readonly winRate: number;
  readonly meanPlace: number;
  /** Against the honest rider on the same course (null when there is none): place, and win share. */
  readonly placeVsHonest: number | null;
  readonly winVsHonest: number | null;
  /** The same against the legal rider, the plain bot that never crosses: the fair control for the line-crosser and the sly one. */
  readonly placeVsLegal: number | null;
  readonly winVsLegal: number | null;
}

const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? 0 : xs.reduce((s, x) => s + x, 0) / xs.length;

/** One row per course and style, in the order they first appear in `results`. */
export function crossingRows(results: readonly CrossingResult[]): CrossingRow[] {
  const keys = [...new Set(results.map((r) => `${r.course}\u001f${r.style}`))];
  const raw = keys.map((key) => {
    const [course, style] = key.split('\u001f') as [string, string];
    const rs = results.filter((r) => r.course === course && r.style === style);
    const all = rs.flatMap((r) => r.crossing.crossings);
    const share = (...kinds: CrossingOutcome[]): number =>
      all.length === 0 ? 0 : all.filter((c) => kinds.includes(c.outcome)).length / all.length;
    const seen = all.flatMap((c) => (c.motoDistance === null ? [] : [Math.abs(c.motoDistance)]));
    return {
      course,
      style,
      races: rs.length,
      crossings: all.length,
      crossingsPerRace: all.length / rs.length,
      briefPerRace: mean(rs.map((r) => r.crossing.brief)),
      sightShare: share('sight', 'upgraded'),
      closeCallShare: share('closeCall'),
      countShare: share('count'),
      freeShare: share('nothing'),
      overSeconds: mean(all.map((c) => c.overSeconds)),
      refDistance: mean(seen),
      inRangeShare: mean(
        rs.map((r) =>
          r.crossing.raceSeconds === 0 ? 0 : r.crossing.inRangeSeconds / r.crossing.raceSeconds,
        ),
      ),
      bustsPerRace: mean(rs.map((r) => r.busts)),
      dqRate: mean(rs.map((r) => (r.status === 'dq' ? 1 : 0))),
      winRate: mean(rs.map((r) => (r.place === 1 ? 1 : 0))),
      meanPlace: mean(rs.map((r) => r.place)),
    };
  });
  return raw.map((row) => {
    const base = (style: string) => raw.find((o) => o.course === row.course && o.style === style);
    const honest = base('honest');
    const legal = base('legal-rider');
    return {
      ...row,
      placeVsHonest: honest ? row.meanPlace - honest.meanPlace : null,
      winVsHonest: honest ? row.winRate - honest.winRate : null,
      placeVsLegal: legal ? row.meanPlace - legal.meanPlace : null,
      winVsLegal: legal ? row.winRate - legal.winRate : null,
    };
  });
}

/** The table the study prints for one course under one `motoRange`. */
export function renderCrossingTable(
  course: string,
  motoRange: number,
  rows: readonly CrossingRow[],
): string {
  const head = [
    'style',
    'races',
    'cross/race',
    'brief/race',
    'sight %',
    'close call %',
    'count %',
    'free %',
    'over s',
    'ref m',
    'in range %',
    'busts/race',
    'DQ %',
    'win %',
    'place',
    'place vs honest',
    'win vs honest',
    'place vs legal',
    'win vs legal',
  ];
  const pct = (x: number): string => (x * 100).toFixed(1);
  const signed = (x: number | null, digits: number): string =>
    x === null ? '-' : `${x >= 0 ? '+' : ''}${x.toFixed(digits)}`;
  const body = rows
    .filter((r) => r.course === course)
    .map((r) => [
      r.style,
      String(r.races),
      r.crossingsPerRace.toFixed(2),
      r.briefPerRace.toFixed(2),
      pct(r.sightShare),
      pct(r.closeCallShare),
      pct(r.countShare),
      pct(r.freeShare),
      r.overSeconds.toFixed(2),
      r.refDistance.toFixed(0),
      pct(r.inRangeShare),
      r.bustsPerRace.toFixed(2),
      pct(r.dqRate),
      pct(r.winRate),
      r.meanPlace.toFixed(2),
      signed(r.placeVsHonest, 2),
      signed(r.winVsHonest === null ? null : r.winVsHonest * 100, 1),
      signed(r.placeVsLegal, 2),
      signed(r.winVsLegal === null ? null : r.winVsLegal * 100, 1),
    ]);
  const widths = head.map((h, i) =>
    Math.max(h.length, ...body.map((b) => (b[i] as string).length)),
  );
  const line = (cells: readonly string[]): string =>
    cells.map((c, i) => (i === 0 ? c.padEnd(widths[i]!) : c.padStart(widths[i]!))).join('  ');
  return [
    `== ${course}, motoRange ${motoRange} ==`,
    line(head),
    line(widths.map((w) => '-'.repeat(w))),
    ...body.map(line),
  ].join('\n');
}
