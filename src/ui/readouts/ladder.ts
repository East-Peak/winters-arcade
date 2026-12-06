/**
 * The race ladder's labels: who they are about, what they say, and where they stand. Pure.
 * Dots sit at the truthful gap height; labels may slide along the lane to stay readable, but
 * only away from you, and a label that has slid far enough gets a leader line back to its dot.
 */
import type { RiderReadout } from '../../game/readout';
import type { RaceGroup } from '../../game/situation';
import { onWheel } from './bunch';
import { formatSeconds } from './format';
import type { GapTrend } from './trend';

export type TrendWord = '' | '▲ closing' | '▼ dropping' | "▲ you're gaining" | '▼ pulling away';

/**
 * What the gap between a rider and you did, in words (see trend.ts). Behind you the rider is
 * closing or dropping; ahead of you, you are gaining or they are pulling away. Steady says
 * nothing.
 */
export function trendWord(gap: number, trend: GapTrend): TrendWord {
  if (!Number.isFinite(gap) || trend === 'steady') return '';
  const behind = gap < 0;
  if (trend === 'closing') return behind ? '▲ closing' : "▲ you're gaining";
  return behind ? '▼ dropping' : '▼ pulling away';
}

export type LabelKind = 'you' | 'group' | 'lone' | 'ref';

export interface LadderEntry {
  readonly key: string;
  readonly kind: LabelKind;
  /** Index into the situation's groups, or −1 for the ref. */
  readonly groupIndex: number;
  /** A lone rider's kit index; −1 for the others. */
  readonly kit: number;
  readonly title: string;
  /** The line under your name: where you are in the field. */
  readonly sub: string;
  /** "−0.9s", "+3.0s", or '' when there is no real gap. */
  readonly gap: string;
  /** The same gap in signed seconds (+ up the road); NaN when there is no real gap. */
  readonly seconds: number;
  readonly hasGap: boolean;
  readonly trend: TrendWord;
  /** Lines the whole label takes: the title row, and a second row when there is more to say. */
  readonly lines: 1 | 2;
}

const MINUS = '−';
/** Signed seconds: + up the road, − behind; never a signed zero. */
function signedGap(seconds: number): string {
  if (!Number.isFinite(seconds)) return '';
  const text = formatSeconds(seconds);
  if (Number(text) === 0) return '0.0s';
  return `${seconds > 0 ? '+' : MINUS}${text}s`;
}

type LadderRider = Pick<RiderReadout, 'kit' | 'name' | 's' | 'gap' | 'isPlayer'>;

const nearness = (gap: number): number => (Number.isFinite(gap) ? Math.abs(gap) : Infinity);

/** Closing on you or pulling away is bad news; dropping or you gaining is good. */
export function trendTone(trend: TrendWord): 'bad' | 'good' | '' {
  if (trend === '') return '';
  return trend === '▲ closing' || trend === '▼ pulling away' ? 'bad' : 'good';
}

/**
 * One entry per label, in priority order: you, then the groups, then the lone riders, nearest
 * first within each, then the ref. A group is a pill and one label, "BUNCH ×4", whose gap and
 * trend are its nearest rider's. A lone rider is a rival alone in their group, or one of your
 * own group who is not on your wheel (a chain of wheels can stretch a group over several
 * seconds): a name, a signed gap, a trend.
 */
export function ladderEntries(
  groups: readonly RaceGroup[],
  riders: readonly LadderRider[],
  /** What a rider's gap to you has been doing; the default claims nothing. */
  trendOf: (kit: number) => GapTrend = () => 'steady',
): LadderEntry[] {
  const byKit = new Map(riders.map((r) => [r.kit, r]));
  const meS = riders.find((r) => r.isPlayer)?.s;
  const mine = groups.findIndex((g) => g.hasPlayer);
  const entries: LadderEntry[] = [];
  const own = groups[mine];
  if (own) {
    const leading = mine === 0 && groups.length > 1;
    const company = own.size > 1 ? `with ${own.size - 1}` : 'alone';
    entries.push({
      key: 'you',
      kind: 'you',
      groupIndex: mine,
      kit: -1,
      title: 'You',
      sub: leading ? `leading · ${company}` : company,
      gap: '',
      seconds: Number.NaN,
      hasGap: false,
      trend: '',
      lines: 2,
    });
  }
  const lone = (groupIndex: number, r: LadderRider): LadderEntry => {
    const trend = trendWord(r.gap, trendOf(r.kit));
    return {
      key: `k${r.kit}`,
      kind: 'lone',
      groupIndex,
      kit: r.kit,
      title: r.name,
      sub: '',
      gap: signedGap(r.gap),
      seconds: Number.isFinite(r.gap) ? r.gap : Number.NaN,
      hasGap: Number.isFinite(r.gap),
      trend,
      lines: trend === '' ? 1 : 2,
    };
  };
  const pills: LadderEntry[] = [];
  const singles: LadderEntry[] = [];
  groups.forEach((g, groupIndex) => {
    const members = g.riders.map((r) => byKit.get(r.kit)).filter((r) => r !== undefined);
    if (g.hasPlayer) {
      for (const r of members)
        if (!r.isPlayer && !onWheel(meS, r.s)) singles.push(lone(groupIndex, r));
      return;
    }
    const nearest = members.reduce<LadderRider | undefined>(
      (best, r) => (best === undefined || nearness(r.gap) < nearness(best.gap) ? r : best),
      undefined,
    );
    if (g.size === 1 && nearest) return void singles.push(lone(groupIndex, nearest));
    const trend = trendWord(g.gap, nearest ? trendOf(nearest.kit) : 'steady');
    pills.push({
      key: `g${nearest?.kit ?? groupIndex}`,
      kind: 'group',
      groupIndex,
      kit: -1,
      title: `BUNCH ×${g.size}`,
      sub: '',
      gap: signedGap(g.gap),
      seconds: Number.isFinite(g.gap) ? g.gap : Number.NaN,
      hasGap: Number.isFinite(g.gap),
      trend,
      // BUNCH ×n over the gap (and the trend beside it): two rows even when steady.
      lines: 2,
    });
  });
  const gapOf = (e: LadderEntry): number =>
    nearness(
      e.kind === 'group'
        ? (groups[e.groupIndex]?.gap ?? Number.NaN)
        : (byKit.get(e.kit)?.gap ?? Number.NaN),
    );
  const rest = [
    ...pills.sort((a, b) => gapOf(a) - gapOf(b)),
    ...singles.sort((a, b) => gapOf(a) - gapOf(b)),
  ];
  // Priority, which is what survives a crowded lane: you, the nearest label up the road and the
  // nearest down it, the ref, then everyone else (groups before lone riders, nearest first).
  const nearest = (up: boolean): LadderEntry | undefined =>
    rest
      .filter((e) => Number.isFinite(e.seconds) && e.seconds >= 0 === up)
      .reduce<LadderEntry | undefined>(
        (best, e) =>
          best === undefined || Math.abs(e.seconds) < Math.abs(best.seconds) ? e : best,
        undefined,
      );
  const near = [nearest(true), nearest(false)].filter((e) => e !== undefined);
  entries.push(...near);
  entries.push({
    key: 'ref',
    kind: 'ref',
    groupIndex: -1,
    kit: -1,
    title: 'REF MOTO',
    sub: '',
    gap: '',
    seconds: Number.NaN,
    hasGap: false,
    trend: '',
    lines: 1,
  });
  entries.push(...rest.filter((e) => !near.includes(e)));
  return entries;
}

/**
 * A phone's ladder is a thin rail read at a glance: the dots say who is where, and only you and
 * your nearest rival up the road and down it get a label, on one line each. No ref chip.
 */
export function phoneEntries(entries: readonly LadderEntry[]): LadderEntry[] {
  const nearest = (ahead: boolean): LadderEntry | undefined =>
    entries
      .filter((e) => e.hasGap && Number.isFinite(e.seconds) && e.seconds >= 0 === ahead)
      .reduce<LadderEntry | undefined>(
        (best, e) =>
          best === undefined || Math.abs(e.seconds) < Math.abs(best.seconds) ? e : best,
        undefined,
      );
  return [entries.find((e) => e.kind === 'you'), nearest(true), nearest(false)]
    .filter((e) => e !== undefined)
    .map((e) => ({ ...e, lines: 1 as const }));
}

export interface LabelInput {
  readonly key: string;
  readonly kind: LabelKind;
  /** Where its dot is, px down the lane (the centre the label would like). */
  readonly y: number;
  readonly lines: 1 | 2;
  readonly hasGap: boolean;
}

export interface LabelSize {
  /** One line of label text, and the padding around a label, px. */
  readonly line: number;
  readonly pad: number;
  readonly laneH: number;
  /** A label moved more than this far from its dot gets a leader line. */
  readonly leader: number;
}

export interface LabelOut {
  readonly key: string;
  readonly mode: 'full' | 'gap' | 'none';
  readonly top: number;
  readonly height: number;
  readonly centre: number;
  readonly leader: boolean;
}

type Mode = LabelOut['mode'];
/** Labels shown in full: you and four more. The next shows its gap alone, the rest nothing. */
const FULL_LABELS = 5;
const EPS = 1e-6;

/**
 * Where each label goes. `inputs` are in priority order (you first). Everyone starts level
 * with their dot; going outward from you, a label that would sit closer than one label height
 * to the one before it is pushed further out, never toward you, and the stack is held inside
 * the lane. A lone rider whose label had to move shortens to the gap alone, which is what
 * lets the group labels stay whole.
 */
export function layoutLabels(inputs: readonly LabelInput[], size: LabelSize): LabelOut[] {
  const modes: Mode[] = inputs.map((l, i) =>
    i < FULL_LABELS ? 'full' : i === FULL_LABELS && l.hasGap ? 'gap' : 'none',
  );
  const youAt = inputs.findIndex((l) => l.kind === 'you');
  const yOf = (i: number): number => (inputs[i] as LabelInput).y;
  const pivotY = youAt >= 0 ? yOf(youAt) : size.laneH / 2;

  const place = (): { tops: number[]; h: number[] } => {
    const h = inputs.map((l, i) =>
      modes[i] === 'none' ? 0 : (modes[i] === 'gap' ? 1 : l.lines) * size.line + size.pad,
    );
    const tops = inputs.map((l, i) => l.y - (h[i] as number) / 2);
    const pivot = pivotY;
    const shown = inputs.map((_, i) => i).filter((i) => i !== youAt && modes[i] !== 'none');
    // Nearest to you first, ties by priority.
    const above = shown.filter((i) => yOf(i) < pivot).sort((a, b) => yOf(b) - yOf(a) || a - b);
    const below = shown.filter((i) => yOf(i) >= pivot).sort((a, b) => yOf(a) - yOf(b) || a - b);
    const youTop = youAt >= 0 ? (tops[youAt] as number) : pivot;
    const youBottom = youAt >= 0 ? youTop + (h[youAt] as number) : pivot;

    let limit = youTop;
    for (const i of above) {
      tops[i] = Math.min(tops[i] as number, limit - (h[i] as number));
      limit = tops[i] as number;
    }
    limit = youBottom;
    for (const i of below) {
      tops[i] = Math.max(tops[i] as number, limit);
      limit = (tops[i] as number) + (h[i] as number);
    }
    // Hold the stack inside the lane, working in from the outermost label.
    let floor = 0;
    for (const i of [...above].reverse()) {
      tops[i] = Math.max(tops[i] as number, floor);
      floor = (tops[i] as number) + (h[i] as number);
    }
    let ceiling = size.laneH;
    for (const i of [...below].reverse()) {
      tops[i] = Math.min(tops[i] as number, ceiling - (h[i] as number));
      ceiling = tops[i] as number;
    }
    return { tops, h };
  };

  const heightOf = (i: number): number =>
    modes[i] === 'none'
      ? 0
      : (modes[i] === 'gap' ? 1 : (inputs[i] as LabelInput).lines) * size.line + size.pad;
  /** Would this label sit on a higher-priority one if both stood level with their dots? */
  const collides = (i: number): boolean =>
    inputs.some(
      (other, j) =>
        j < i &&
        other.kind !== 'ref' &&
        modes[j] !== 'none' &&
        Math.abs(yOf(i) - other.y) < (heightOf(i) + heightOf(j)) / 2,
    );
  // A lone rider whose label would collide with a group, you or a nearer rider shortens to its
  // gap alone, which is what lets the group labels stay whole.
  for (let pass = 0; pass < 3; pass++) {
    let shortened = false;
    inputs.forEach((l, i) => {
      if (l.kind === 'lone' && modes[i] === 'full' && l.hasGap && collides(i)) {
        modes[i] = 'gap';
        shortened = true;
      }
    });
    if (!shortened) break;
  }
  let placed = place();

  // A lane too short for the stack: labels may not touch, so the lowest priority goes first.
  const touching = (): boolean => {
    const shown = inputs
      .map((_, i) => i)
      .filter((i) => modes[i] !== 'none')
      .sort((a, b) => (placed.tops[a] as number) - (placed.tops[b] as number));
    return shown.some((i, n) => {
      const prev = shown[n - 1];
      return (
        prev !== undefined &&
        (placed.tops[i] as number) <
          (placed.tops[prev] as number) + (placed.h[prev] as number) - EPS
      );
    });
  };
  // Held inside the lane, a label may sit up to half its height toward you (hanging off the lane
  // end), plus the height of the labels stacked beyond it on its side (they are what pushes it in:
  // groups pinned at the same end); further than that there is no room, and it is never pulled in
  // closer. Its leader line still points at the dot.
  const pulledIn = (): boolean =>
    inputs.some((l, i) => {
      if (i === youAt || modes[i] === 'none') return false;
      const centre = (placed.tops[i] as number) + (placed.h[i] as number) / 2;
      const toward = l.y < pivotY ? centre - l.y : l.y - centre;
      const reach = (j: number): number => Math.abs(yOf(j) - pivotY);
      const beyond = inputs.reduce(
        (sum, other, j) =>
          j !== i &&
          j !== youAt &&
          modes[j] !== 'none' &&
          other.y < pivotY === l.y < pivotY &&
          reach(j) >= reach(i)
            ? sum + (placed.h[j] as number)
            : sum,
        0,
      );
      return toward > (placed.h[i] as number) / 2 + beyond + EPS;
    });
  while (touching() || pulledIn()) {
    const drop = modes
      .map((m, i) => (m !== 'none' && i !== youAt ? i : -1))
      .reduce((a, b) => Math.max(a, b), -1);
    if (drop < 0) break;
    modes[drop] = 'none';
    placed = place();
  }

  return inputs.map((l, i) => {
    const mode = modes[i] as Mode;
    const height = placed.h[i] as number;
    const top = mode === 'none' ? l.y : (placed.tops[i] as number);
    const centre = top + height / 2;
    return {
      key: l.key,
      mode,
      top,
      height,
      centre,
      leader: mode !== 'none' && Math.abs(centre - l.y) > size.leader,
    };
  });
}
