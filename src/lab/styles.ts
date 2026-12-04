import type { Control, Rider } from '../game/types';
import { TUNING } from '../sim';
import { finishLine } from '../track/course';
import type { CourseId } from '../track/course';
import { humanBot, type AblationFlags, type BotInstance, type BotView, type Skill } from './bots';
import { SKILLS } from './personas';
import type { RaceRecord } from './play';

/**
 * Riding styles: scripted exploit probes. Each plays a whole race through the real sim as the
 * player, on the competent rider's skill, and bends one habit as far as the rules let it. The
 * question is never "is it good?" but "does bending the rules this way pay?". Run them with
 * `npm run styles`; the tests pin what must hold.
 *
 * `shelter-crosser` is not the lab's older `line-crosser` persona (which ignores the ref and
 * rides left of the line wherever that is shorter): it also crosses to sit in a wheel's shelter.
 */
export const STYLES = ['honest', 'shelter-crosser', 'wheel-sucker', 'attacker'] as const;
export type StyleId = (typeof STYLES)[number];

export const isStyle = (id: string): id is StyleId => (STYLES as readonly string[]).includes(id);

const COMPETENT = SKILLS.competent;

/** How far left of the yellow line the crosser will go to take the inside of a left bend or a wheel, m. */
const CROSSER_LANE = -1.5;
/** The wheel-sucker and the attacker's last dash, m from the line (the competent rider's own). */
const SPRINT_DISTANCE = 350;
/** The attacker pushes while its Legs are above this: a hard rider, but not to the last drop. */
const ATTACKER_PUSH_FLOOR = 0.1;

/** The same rider with its control changed after the fact: a style that is a habit, not a skill. */
function adjusted(
  inner: BotInstance,
  change: (control: Control, view: BotView, me: Rider) => Control,
): BotInstance {
  return {
    delaySteps: inner.delaySteps,
    act: (view) => change(inner.act(view), view, view.now.riders[0] as Rider),
  };
}

const toLine = (view: BotView, me: Rider): number => finishLine(view.track.course).at - me.s;

/** Plays by the rules: the competent rider, named for the table. */
function honest(seed: number, flags: AblationFlags): BotInstance {
  return humanBot(COMPETENT, seed, flags);
}

/**
 * Rides over the yellow line whenever that is faster (the inside of a left bend) or more
 * sheltered (a wheel that is itself left of the line), and never looks for the ref.
 */
function shelterCrosser(seed: number, flags: AblationFlags): BotInstance {
  const skill: Skill = {
    ...COMPETENT,
    minLane: -2.2,
    corner: { right: COMPETENT.corner?.right ?? 2.9, left: CROSSER_LANE },
  };
  return humanBot(skill, seed, flags);
}

/**
 * Never takes the wind: sits on a wheel all race (it never pulls out to pass, so it never goes
 * to the front on its own), does not push or answer attacks, and sprints at the end.
 */
function wheelSucker(seed: number, flags: AblationFlags): BotInstance {
  const skill: Skill = {
    ...COMPETENT,
    wheel: { ...(COMPETENT.wheel as NonNullable<Skill['wheel']>), holdOut: Infinity },
    boost: 'sprint',
    reserve: TUNING.effort.maxMatches,
    kom: false,
    primes: null,
    cups: null,
  };
  const inner = humanBot(skill, seed, { ...flags, noPush: true });
  return adjusted(inner, (control, view, me) => ({
    ...control,
    push: toLine(view, me) < SPRINT_DISTANCE && me.effort.legs > TUNING.effort.pushFloor,
  }));
}

/** Attacks as soon as it has a boost and every time it has another, and pushes whenever it has Legs. */
function attacker(seed: number, flags: AblationFlags): BotInstance {
  /** Seconds before the first attack, and between attacks. */
  const FIRST = 10;
  const GAP = 8;
  let last = FIRST - GAP;
  const inner = humanBot({ ...COMPETENT, reserve: 0 }, seed, flags);
  return adjusted(inner, (control, view, me) => {
    const t = view.now.time;
    const ready =
      me.effort.matches > 0 && me.effort.attackTimeLeft === 0 && me.windUp === 0 && t - last >= GAP;
    if (ready) last = t;
    return {
      ...control,
      action: control.action || ready,
      push: me.effort.legs > ATTACKER_PUSH_FLOOR,
    };
  });
}

/** A fresh bot for one race in a style. `seed` is the bot's own stream. */
export function makeStyleBot(style: StyleId, seed: number, flags: AblationFlags = {}): BotInstance {
  switch (style) {
    case 'honest':
      return honest(seed, flags);
    case 'shelter-crosser':
      return shelterCrosser(seed, flags);
    case 'wheel-sucker':
      return wheelSucker(seed, flags);
    case 'attacker':
      return attacker(seed, flags);
  }
}

export interface StyleRow {
  readonly style: StyleId;
  readonly races: number;
  /** Share of races won, 0…1. */
  readonly winRate: number;
  /** Mean classification place (a disqualification is last). */
  readonly meanPlace: number;
  /** Busts per race. */
  readonly busts: number;
  /** Share of races ending in disqualification. */
  readonly dqRate: number;
  /** Mean seconds over the yellow line, and mean seconds with no draft, per race. */
  readonly lineSec: number;
  readonly windSec: number;
}

const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? 0 : xs.reduce((s, x) => s + x, 0) / xs.length;

/** One row per style present in `records`, in `STYLES` order. */
export function styleRows(records: readonly RaceRecord[]): StyleRow[] {
  return STYLES.flatMap((style) => {
    const rs = records.filter((r) => r.persona === style);
    if (rs.length === 0) return [];
    return [
      {
        style,
        races: rs.length,
        winRate: mean(rs.map((r) => (r.place === 1 ? 1 : 0))),
        meanPlace: mean(rs.map((r) => r.place)),
        busts: mean(rs.map((r) => r.busts)),
        dqRate: mean(rs.map((r) => (r.status === 'dq' ? 1 : 0))),
        lineSec: mean(rs.map((r) => r.lineSec)),
        windSec: mean(rs.map((r) => r.windSec)),
      },
    ];
  });
}

/** The table `npm run styles` prints for one course. */
export function renderStyleTable(course: CourseId, rows: readonly StyleRow[]): string {
  const head = [
    'style',
    'races',
    'win %',
    'mean place',
    'busts',
    'DQ %',
    'over line s',
    'in wind s',
  ];
  const body = rows.map((r) => [
    r.style,
    String(r.races),
    (r.winRate * 100).toFixed(1),
    r.meanPlace.toFixed(2),
    r.busts.toFixed(2),
    (r.dqRate * 100).toFixed(1),
    r.lineSec.toFixed(1),
    r.windSec.toFixed(1),
  ]);
  const widths = head.map((h, i) =>
    Math.max(h.length, ...body.map((b) => (b[i] as string).length)),
  );
  const line = (cells: readonly string[]): string =>
    cells.map((c, i) => (i === 0 ? c.padEnd(widths[i]!) : c.padStart(widths[i]!))).join('  ');
  return [
    `== ${course} ==`,
    line(head),
    line(widths.map((w) => '-'.repeat(w))),
    ...body.map(line),
  ].join('\n');
}
