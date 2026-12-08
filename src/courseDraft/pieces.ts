import type { SetPiece } from '../track/course';

/** Where the things a piece hangs on stand, in game metres along one lap. */
export interface Placement {
  readonly lap: number;
  readonly finish: number;
  /** The feed zone ends here: the foot of the climb it feeds. */
  readonly feedEnd: number;
  readonly kom?: { readonly at: number; readonly label: string };
  /** The foot of the main climb. */
  readonly mainFoot?: number;
  /** Sharp corners, game metres. */
  readonly corners: readonly number[];
  /** The rolling stretches (neither climb nor descent) as game-metre ranges, adjoining sections joined. */
  readonly stretches: readonly (readonly [number, number])[];
  /**
   * The climbs (climb and kicker sectors) as game-metre ranges. On a climb the game road is
   * compressed eight to one, so a corner comes every 40 to 160 m and no pad could stand 30 m clear
   * of every one: a pad on a climb stands among its corners. Absent: none.
   */
  readonly climbs?: readonly (readonly [number, number])[];
}

/** The kilometre kite stands this far before the line: fifteen seconds out, as on Winters and Cantelow. */
export const KITE_BEFORE_FINISH = 400;
const FEED_LENGTH = 300;
const PAD_LENGTH = 100;
/** The early pad is where Winters has its own, on the opening road. */
const EARLY_PAD_AT = 450;
/** The climb's pad starts this far past the feed (Winters: 40). */
const CLIMB_PAD_AFTER = 40;
/** Winters' three pads over 6,000 m: the rest stand at this spacing along the lap, never within PAD_APART of another. */
const PAD_SPACING = 2000;
const PAD_APART = 600;
const PAD_GAP = 50;
const PAD_CORNER_CLEAR = 30;
/** A pad ends this far before the line. */
const FINISH_PAD_CLEAR = 30;
const PAD_NUDGE = 10;
const PAD_NUDGE_MAX = 300;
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
/** Winters has two primes a lap. Each stands this far from the feed zone, the KOM and the finish. */
const PRIME_COUNT = 2;
const PRIME_CLEAR = 400;
const PRIME_STEP = 10;
/** A cup keeps this far from a prime (Winters' own plan: 150); a pad this far. */
const PRIME_CUP_CLEAR = 150;
const PRIME_PAD_CLEAR = 60;

type Range = readonly [number, number];
const overlaps = (a: Range, b: Range, gap: number): boolean =>
  a[0] < b[1] + gap && b[0] < a[1] + gap;

/** Where a piece begins along the lap, for ordering. */
export const positionOf = (p: SetPiece): number =>
  p.kind === 'feed' ? p.start : p.kind === 'pad' || p.kind === 'bales' ? p.from : p.at;

const LABELS: Readonly<Record<string, string>> = {
  'pad-climb': 'Climb pad',
  'pad-early': 'Early pad',
  feed: 'Feed zone',
  summit: 'KOM',
  finish: 'Finish',
  kite: 'Kite',
};

/** A piece's name for a person: "Climb pad", "Cup 3", "Prime 1", not its id. */
export function pieceLabel(p: SetPiece): string {
  const named = LABELS[p.id];
  if (named) return named;
  const kind = p.kind.charAt(0).toUpperCase() + p.kind.slice(1);
  const rest = p.id.startsWith(`${p.kind}-`) ? p.id.slice(p.kind.length + 1) : p.id;
  return `${kind} ${rest.replaceAll('-', ' ')}`;
}

export interface Stock {
  readonly pieces: SetPiece[];
  /** What the rules could not place, and why. */
  readonly skipped: string[];
}

/** The stock pieces of a lap, placed by rule, sorted along it. The rules propose; a person approves. */
export const placePieces = (input: Placement): SetPiece[] => placeStock(input).pieces;

/** The same, with a note for each piece the rules had to leave out. */
export function placeStock(input: Placement): Stock {
  const skipped: string[] = [];
  const finishAt = Math.round(input.finish);
  const feedEnd = Math.round(input.feedEnd);
  const feed: SetPiece = {
    kind: 'feed',
    id: 'feed',
    start: Math.max(0, feedEnd - FEED_LENGTH),
    handUp: (Math.max(0, feedEnd - FEED_LENGTH) + feedEnd) / 2,
    end: feedEnd,
  };
  const fixed: SetPiece[] = [
    feed,
    ...(input.kom
      ? [
          {
            kind: 'kom' as const,
            id: 'summit',
            at: Math.round(input.kom.at),
            label: input.kom.label,
          },
        ]
      : []),
    { kind: 'kite', id: 'kite', at: Math.max(0, finishAt - KITE_BEFORE_FINISH) },
    { kind: 'finish', id: 'finish', at: finishAt },
  ];

  const kite = finishAt - KITE_BEFORE_FINISH;

  // Primes: the middle of the longest rolling stretches, moved along the stretch until clear.
  const primeClear = (at: number): boolean =>
    (at <= feed.start - PRIME_CLEAR || at >= feed.end + PRIME_CLEAR) &&
    (!input.kom || Math.abs(at - input.kom.at) >= PRIME_CLEAR) &&
    Math.abs(at - finishAt) >= PRIME_CLEAR;
  const primeAts: number[] = [];
  const longest = [...input.stretches].sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
  for (const [from, to] of longest) {
    if (primeAts.length === PRIME_COUNT) break;
    const mid = Math.round((from + to) / 2 / PRIME_STEP) * PRIME_STEP;
    for (let d = 0; mid - d >= from || mid + d <= to; d += PRIME_STEP) {
      const at = [mid + d, mid - d].find((x) => x >= from && x <= to && primeClear(x));
      if (at !== undefined) {
        primeAts.push(at);
        break;
      }
    }
  }
  if (primeAts.length < PRIME_COUNT) {
    skipped.push(`prime: room for ${primeAts.length} of ${PRIME_COUNT} in the rolling stretches`);
  }
  primeAts.sort((a, b) => a - b);
  const primes: SetPiece[] = primeAts.map((at, i) => ({ kind: 'prime', id: `prime-${i + 1}`, at }));

  const pads: SetPiece[] = [];
  const onClimb = (range: Range): boolean =>
    (input.climbs ?? []).some(([a, b]) => range[0] >= a && range[1] <= b);
  /**
   * The climb pad is the one pad that may stand past the kite: a finish on the climb's top puts the
   * kite in the approach, and the pad is the climb's own. It still ends before the line.
   */
  const padFits = (from: number, climbPad = false): boolean => {
    const range: Range = [from, from + PAD_LENGTH];
    return (
      range[1] <= (climbPad ? finishAt - FINISH_PAD_CLEAR : kite) &&
      !overlaps(range, [kite, kite], CUP_PIECE_CLEAR) &&
      !overlaps(range, [feed.start, feed.end], FEED_CLEAR) &&
      (!input.kom || !overlaps(range, [input.kom.at, input.kom.at], CUP_PIECE_CLEAR)) &&
      (onClimb(range) || !input.corners.some((c) => overlaps(range, [c, c], PAD_CORNER_CLEAR))) &&
      !primeAts.some((p) => overlaps(range, [p, p], PRIME_PAD_CLEAR)) &&
      !pads.some((p) => p.kind === 'pad' && overlaps(range, [p.from, p.to], PAD_GAP))
    );
  };
  /** Lays a pad at `from`, moving it on down the road until it fits. */
  const addPad = (id: string, from: number, climbPad = false): void => {
    for (let moved = 0; moved <= PAD_NUDGE_MAX; moved += PAD_NUDGE) {
      if (!padFits(Math.round(from) + moved, climbPad)) continue;
      pads.push({
        kind: 'pad',
        id,
        from: Math.round(from) + moved,
        to: Math.round(from) + moved + PAD_LENGTH,
      });
      return;
    }
    skipped.push(
      `${pieceLabel({ kind: 'pad', id, from: 0, to: 0 })}: no clear ${PAD_LENGTH} m within ${PAD_NUDGE_MAX} m of ${Math.round(from)}`,
    );
  };
  addPad('pad-early', EARLY_PAD_AT);
  if (input.mainFoot !== undefined) addPad('pad-climb', input.mainFoot + CLIMB_PAD_AFTER, true);
  for (let k = 1; EARLY_PAD_AT + k * PAD_SPACING < kite; k++) {
    const from = EARLY_PAD_AT + k * PAD_SPACING;
    if (pads.some((p) => p.kind === 'pad' && Math.abs(p.from - from) < PAD_APART)) continue;
    addPad(`pad-${k}`, from);
  }

  const occupied: Range[] = [
    [feed.start - FEED_CLEAR, feed.end + FEED_CLEAR],
    ...pads.map((p): Range => [
      (p as { from: number }).from - CUP_PIECE_CLEAR,
      (p as { to: number }).to + CUP_PIECE_CLEAR,
    ]),
    ...(input.kom
      ? [[input.kom.at - CUP_PIECE_CLEAR, input.kom.at + CUP_PIECE_CLEAR] as const]
      : []),
    [
      finishAt - KITE_BEFORE_FINISH - CUP_PIECE_CLEAR,
      finishAt - KITE_BEFORE_FINISH + CUP_PIECE_CLEAR,
    ],
    [finishAt - CUP_FINISH_CLEAR, finishAt + CUP_FINISH_CLEAR],
    ...primeAts.map((p): Range => [p - PRIME_CUP_CLEAR, p + PRIME_CUP_CLEAR]),
  ];
  const free = (at: number): boolean =>
    !occupied.some(([a, b]) => at >= a && at <= b) &&
    input.corners.every((c) => Math.abs(at - c) >= CUP_CORNER_CLEAR);

  const cups: SetPiece[] = [];
  for (let at = CUP_FIRST; at < input.lap; at += CUP_SPACING) {
    // A cup that finds no room is dropped without a note: cups are filler, and the next one follows.
    for (let moved = 0; moved <= CUP_NUDGE_MAX && at + moved < input.lap; moved += CUP_NUDGE) {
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

  const pieces = [...fixed, ...primes, ...pads, ...cups].sort(
    (a, b) => positionOf(a) - positionOf(b) || a.id.localeCompare(b.id),
  );
  return { pieces, skipped };
}
