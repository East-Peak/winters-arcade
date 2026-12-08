import type { SetPiece } from '../track/course';
import type { SectorConfig } from '../track/types';
import { gameToReal, realToGame } from './mapping';
import { positionOf } from './pieces';
import type { CompareNote } from './source';

export interface PieceMatch {
  readonly pairs: readonly { shipped: SetPiece; draft: SetPiece; delta: number }[];
  /** Ship, and the draft has nothing of that kind within reach. */
  readonly missing: readonly SetPiece[];
  /** The draft adds these. */
  readonly extra: readonly SetPiece[];
}

/** Pairs each shipped piece with the nearest unused draft piece of its kind within `reach` game metres. */
export function matchPieces(
  shipped: readonly SetPiece[],
  draft: readonly SetPiece[],
  reach: number,
): PieceMatch {
  const used = new Set<SetPiece>();
  const pairs: { shipped: SetPiece; draft: SetPiece; delta: number }[] = [];
  const missing: SetPiece[] = [];
  for (const s of shipped) {
    let best: SetPiece | undefined;
    for (const d of draft) {
      if (d.kind !== s.kind || used.has(d)) continue;
      if (
        !best ||
        Math.abs(positionOf(d) - positionOf(s)) < Math.abs(positionOf(best) - positionOf(s))
      )
        best = d;
    }
    if (best && Math.abs(positionOf(best) - positionOf(s)) <= reach) {
      used.add(best);
      pairs.push({ shipped: s, draft: best, delta: positionOf(best) - positionOf(s) });
    } else missing.push(s);
  }
  return { pairs, missing, extra: draft.filter((d) => !used.has(d)) };
}

/** The same piece with every mark sent through `f`. */
function remap(p: SetPiece, f: (g: number) => number): SetPiece {
  switch (p.kind) {
    case 'feed':
      return { ...p, start: f(p.start), handUp: f(p.handUp), end: f(p.end) };
    case 'pad':
    case 'bales':
      return { ...p, from: f(p.from), to: f(p.to) };
    default:
      return { ...p, at: f(p.at) };
  }
}

const SCALES = ['turnScale', 'maxCurvature', 'gradeScale', 'maxGrade', 'musicLift'] as const;
const PIECE_REACH = 150;
/** A curvature cap reads as the radius it stands for (1/60), not a long decimal. */
const scale = (key: (typeof SCALES)[number], v: number): string =>
  key === 'maxCurvature' ? `1/${Math.round(1 / v)}` : String(v);

export interface CompareInput {
  readonly title: string;
  readonly draft: {
    readonly sectors: readonly SectorConfig[];
    readonly pieces: readonly SetPiece[];
  };
  readonly shipped: {
    readonly sectors: readonly SectorConfig[];
    readonly pieces: readonly SetPiece[];
  };
  readonly notes?: readonly CompareNote[];
}

const lap = (s: readonly SectorConfig[]): number => (s[s.length - 1] as SectorConfig).gameEnd;
const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));
const cell = (p: SetPiece | undefined): string => (p ? String(positionOf(p)) : '');

/** Where the draft differs from what ships, as markdown. Each difference is a rule to fix or a hand touch to record. */
export function compareToShipped({ title, draft, shipped, notes = [] }: CompareInput): string {
  const sectorRows = shipped.sectors.map((s) => {
    const d = draft.sectors.find((x) => x.name === s.name);
    if (!d)
      return `| ${s.name} | none | ${s.gameStart} to ${s.gameEnd} | | ${s.gameEnd - s.gameStart} | | missing in the draft |`;
    const dl = d.gameEnd - d.gameStart;
    const sl = s.gameEnd - s.gameStart;
    const diffs = SCALES.filter((k) => d[k] !== s[k]).map(
      (k) => `${k} ${scale(k, d[k])} against ${scale(k, s[k])}`,
    );
    return `| ${s.name} | ${d.gameStart} to ${d.gameEnd} | ${s.gameStart} to ${s.gameEnd} | ${dl} | ${sl} | ${signed(dl - sl)} | ${diffs.join('; ') || 'same'} |`;
  });
  // Same place on the road, not the same game metre: sectors of another length shift everything after them.
  const inDraft = (g: number): number =>
    Math.round(realToGame(draft.sectors, gameToReal(shipped.sectors, g)));
  const there = new Map(shipped.pieces.map((p) => [p, remap(p, inDraft)]));
  const match = matchPieces([...there.values()], draft.pieces, PIECE_REACH);
  const original = (p: SetPiece): SetPiece =>
    shipped.pieces.find((s) => there.get(s) === p) as SetPiece;
  const pieceRows = [
    ...match.pairs.map(
      (p) =>
        `| ${p.shipped.kind} | ${p.shipped.id} | ${cell(original(p.shipped))} | ${cell(p.shipped)} | ${cell(p.draft)} | ${signed(p.delta)} |`,
    ),
    ...match.missing.map(
      (p) =>
        `| ${p.kind} | ${p.id} | ${cell(original(p))} | ${cell(p)} | none within ${PIECE_REACH} m | |`,
    ),
    ...match.extra.map((p) => `| ${p.kind} | ${p.id} (draft only) | | | ${cell(p)} | |`),
  ];
  return [
    `# ${title}: the draft against what ships`,
    '',
    `Lap length: draft ${lap(draft.sectors)} game metres, ships ${lap(shipped.sectors)}.`,
    '',
    'Each difference is a rule to fix or a hand touch to record.',
    '',
    '## Sectors',
    '',
    '| Sector | Draft game m | Ships game m | Draft length | Ships length | Difference | Scales |',
    '|---|---|---|---|---|---|---|',
    ...sectorRows,
    '',
    `## Pieces (a draft piece pairs with a shipped one of its kind within ${PIECE_REACH} m of the same place on the road)`,
    '',
    '| Kind | Piece | Ships at | Same place, in draft metres | Draft at | Difference |',
    '|---|---|---|---|---|---|',
    ...pieceRows,
    '',
    ...(notes.length
      ? [
          '## Reading',
          '',
          '| About | Verdict | Note |',
          '|---|---|---|',
          ...notes.map((n) => `| ${n.about} | ${n.verdict} | ${n.note} |`),
          '',
        ]
      : []),
  ].join('\n');
}
