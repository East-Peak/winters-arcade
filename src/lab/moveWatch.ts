import { GAME } from '../game/config';
import { tacticsLine } from '../game/tacticsLine';
import type { Race } from '../game/types';

/**
 * What moves do in real play (B4 review, ruling 27): a watch the lab hangs on a race, one step at a time. It
 * reads the race and nothing else, and changes nothing. A move's life runs from the step it appears
 * (`race.move.move` goes from none to some) to the step it ends.
 */
export interface MoveLife {
  /** Race clock when it appeared, and every rider who was in it at any time. */
  readonly formedAt: number;
  readonly riders: readonly string[];
  readonly withPlayer: boolean;
  /** Seconds it was live. */
  readonly seconds: number;
  /** `caught` by the field, `race` (it held half the field), or `away`: still live at the finish. */
  readonly end: 'caught' | 'race' | 'away';
}

export interface WatchSummary {
  readonly moves: readonly MoveLife[];
  /** Seconds the player was in the live move. */
  readonly secondsInMove: number;
  /** Seconds each status line of the race panel would have shown (no move: no line). */
  readonly lineSeconds: {
    readonly blocking: number;
    readonly chase: number;
    readonly hesitating: number;
  };
}

export interface MoveWatch {
  /** Call once per step, with the race after it. */
  observe(race: Race): void;
  /** The summary; a move still live now is counted as having stayed away. */
  finish(): WatchSummary;
}

interface Open {
  formedAt: number;
  riders: Set<string>;
  withPlayer: boolean;
  steps: number;
}

export function createMoveWatch(): MoveWatch {
  const moves: MoveLife[] = [];
  const line = { blocking: 0, chase: 0, hesitating: 0 };
  let open: Open | null = null;
  let playerSteps = 0;

  const close = (end: MoveLife['end']): void => {
    if (open === null) return;
    moves.push({
      formedAt: open.formedAt,
      riders: [...open.riders],
      withPlayer: open.withPlayer,
      seconds: open.steps * GAME.dt,
      end,
    });
    open = null;
  };

  return {
    observe(race) {
      const live = race.move.move;
      if (live === null) {
        close(race.move.ended?.how ?? 'caught');
        return;
      }
      const player = race.riders[0]?.profile.id;
      open ??= { formedAt: race.time, riders: new Set(), withPlayer: false, steps: 0 };
      open.steps++;
      for (const id of live.riders) open.riders.add(id);
      if (player !== undefined && live.riders.includes(player)) {
        open.withPlayer = true;
        playerSteps++;
      }
      const shown = tacticsLine(race);
      if (shown) line[shown.kind] += GAME.dt;
    },
    finish() {
      close('away');
      return { moves, secondsInMove: playerSteps * GAME.dt, lineSeconds: { ...line } };
    },
  };
}
