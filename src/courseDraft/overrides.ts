import type { SetPiece } from '../track/course';
import type { Override } from './source';

const DEFAULT_CUP_D = 1.5;

/** The same piece with its marks moved so that its anchor mark (see `anchor` in course.ts) lands on `at`. */
function movedTo(piece: SetPiece, at: number): SetPiece {
  switch (piece.kind) {
    case 'feed':
      // A feed zone is met at its hand-up, but the feature it hangs on is its end: the foot of a climb.
      return {
        ...piece,
        start: at - (piece.end - piece.start),
        handUp: at - (piece.end - piece.handUp),
        end: at,
      };
    case 'pad':
    case 'bales':
      return { ...piece, from: at, to: at + (piece.to - piece.from) };
    default:
      return { ...piece, at };
  }
}

/**
 * Applies the hand touches in order. Each names a feature; `gameAt` resolves it to a game metre
 * last, and throws on a feature that does not exist. A missing piece or a repeated id throws too.
 */
export function applyOverrides(
  pieces: readonly SetPiece[],
  overrides: readonly Override[],
  gameAt: (anchor: string) => number,
): SetPiece[] {
  let out = [...pieces];
  const index = (id: string): number => {
    const i = out.findIndex((p) => p.id === id);
    if (i < 0) throw new RangeError(`override: no piece "${id}"`);
    return i;
  };
  for (const o of overrides) {
    if (o.op === 'remove') {
      out.splice(index(o.id), 1);
    } else if (o.op === 'move') {
      const i = index(o.id);
      out[i] = movedTo(out[i] as SetPiece, gameAt(o.anchor) + (o.offset ?? 0));
    } else {
      if (out.some((p) => p.id === o.piece.id))
        throw new RangeError(`override: piece "${o.piece.id}" already exists`);
      const at = gameAt(o.anchor) + (o.offset ?? 0);
      out = [
        ...out,
        o.piece.kind === 'cup'
          ? { kind: 'cup', id: o.piece.id, at, d: o.piece.d ?? DEFAULT_CUP_D }
          : { kind: 'prime', id: o.piece.id, at },
      ];
    }
  }
  return out;
}
