import type { SetPiece } from '../track/course';

/** Where the things a piece hangs on stand, in game metres along one lap. */
export interface Placement {
  readonly lap: number;
  readonly finish: number;
  /** The feed zone ends here: the foot of the climb it feeds. */
  readonly feedEnd: number;
  readonly kom: { readonly at: number; readonly label: string };
  /** The foot of the main climb. */
  readonly mainFoot: number;
  /** Sharp corners, game metres. */
  readonly corners: readonly number[];
}

/** The kilometre kite stands this far before the line: fifteen seconds out, as on Winters and Cantelow. */
export const KITE_BEFORE_FINISH = 400;
const FEED_LENGTH = 300;
const PAD_LENGTH = 100;
/** The early pad is where Winters has its own, on the opening road. */
const EARLY_PAD_AT = 450;
/** A corner's pad starts this far past the corner (Winters' corner 4: 50), the climb's past the feed (40). */
const CORNER_PAD_AFTER = 50;
const CLIMB_PAD_AFTER = 40;
const PAD_GAP = 50;
const FEED_CLEAR = 40;
const CUP_FIRST = 260;
/** Winters' eight cups over a 6,000 m lap stand a little over 700 m apart; its other pieces fill the gaps. */
const CUP_SPACING = 600;
const CUP_SIDES: readonly number[] = [2.8, 0.3];
const CUP_CORNER_CLEAR = 40;
const CUP_NUDGE = 10;
const CUP_NUDGE_MAX = 120;
const CUP_PIECE_CLEAR = 60;
const CUP_FINISH_CLEAR = 100;

type Range = readonly [number, number];
const overlaps = (a: Range, b: Range, gap: number): boolean =>
  a[0] < b[1] + gap && b[0] < a[1] + gap;

/** Where a piece begins along the lap, for ordering. */
export const positionOf = (p: SetPiece): number =>
  p.kind === 'feed' ? p.start : p.kind === 'pad' || p.kind === 'bales' ? p.from : p.at;

/** The stock pieces of a lap, placed by rule, sorted along it. The rules propose; a person approves. */
export function placePieces(input: Placement): SetPiece[] {
  const finishAt = Math.round(input.finish);
  const feedEnd = Math.round(input.feedEnd);
  const feed: SetPiece = {
    kind: 'feed',
    id: 'feed',
    start: Math.max(0, feedEnd - FEED_LENGTH),
    handUp: Math.max(0, feedEnd - FEED_LENGTH) + FEED_LENGTH / 2,
    end: feedEnd,
  };
  const fixed: SetPiece[] = [
    feed,
    { kind: 'kom', id: 'summit', at: Math.round(input.kom.at), label: input.kom.label },
    { kind: 'kite', id: 'kite', at: Math.max(0, finishAt - KITE_BEFORE_FINISH) },
    { kind: 'finish', id: 'finish', at: finishAt },
  ];

  const pads: SetPiece[] = [];
  const addPad = (id: string, from: number): void => {
    const range: Range = [Math.round(from), Math.round(from) + PAD_LENGTH];
    if (range[1] > input.lap) return;
    if (overlaps(range, [feed.start, feed.end], FEED_CLEAR)) return;
    if (overlaps(range, [finishAt - KITE_BEFORE_FINISH, finishAt], 0)) return;
    if (pads.some((p) => p.kind === 'pad' && overlaps(range, [p.from, p.to], PAD_GAP))) return;
    pads.push({ kind: 'pad', id, from: range[0], to: range[1] });
  };
  addPad('pad-early', EARLY_PAD_AT);
  input.corners.forEach((c, i) => addPad(`pad-corner-${i + 1}`, c + CORNER_PAD_AFTER));
  addPad('pad-climb', input.mainFoot + CLIMB_PAD_AFTER);

  const occupied: Range[] = [
    [feed.start - FEED_CLEAR, feed.end + FEED_CLEAR],
    ...pads.map((p): Range => [
      (p as { from: number }).from - CUP_PIECE_CLEAR,
      (p as { to: number }).to + CUP_PIECE_CLEAR,
    ]),
    [input.kom.at - CUP_PIECE_CLEAR, input.kom.at + CUP_PIECE_CLEAR],
    [
      finishAt - KITE_BEFORE_FINISH - CUP_PIECE_CLEAR,
      finishAt - KITE_BEFORE_FINISH + CUP_PIECE_CLEAR,
    ],
    [finishAt - CUP_FINISH_CLEAR, finishAt + CUP_FINISH_CLEAR],
  ];
  const free = (at: number): boolean =>
    !occupied.some(([a, b]) => at >= a && at <= b) &&
    input.corners.every((c) => Math.abs(at - c) >= CUP_CORNER_CLEAR);

  const cups: SetPiece[] = [];
  for (let at = CUP_FIRST; at < input.lap; at += CUP_SPACING) {
    for (let moved = 0; moved <= CUP_NUDGE_MAX; moved += CUP_NUDGE) {
      if (at + moved >= input.lap) break;
      if (!free(at + moved)) continue;
      const n = cups.length + 1;
      cups.push({
        kind: 'cup',
        id: `cup-${n}`,
        at: at + moved,
        d: CUP_SIDES[(n - 1) % CUP_SIDES.length] as number,
      });
      break;
    }
  }

  return [...fixed, ...pads, ...cups].sort(
    (a, b) => positionOf(a) - positionOf(b) || a.id.localeCompare(b.id),
  );
}
