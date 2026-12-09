import type { Race } from './calendar';
import { reducePicker, type PickerContext, type PickerState } from './picker';

const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const groupKey = (race: Race) => (race.group === 'season' ? `month-${race.month}` : race.group);

export function calendarGroups(races: readonly Race[]): { index: number; label: string }[] {
  return races.flatMap((race, index) => {
    if (index && groupKey(race) === groupKey(races[index - 1]!)) return [];
    return [
      {
        index,
        label:
          race.group === 'season'
            ? months[race.month! - 1]!
            : race.group === 'tutorial'
              ? 'TUTORIAL'
              : 'BRING IT BACK',
      },
    ];
  });
}
export type CalendarJump = 'previous' | 'next' | 'first' | 'last';
export function jumpTarget(races: readonly Race[], index: number, jump: CalendarJump): number {
  if (!races.length) return -1;
  if (jump === 'first') return 0;
  if (jump === 'last') return races.length - 1;
  const groups = calendarGroups(races);
  const current = Math.max(0, groups.filter((g) => g.index <= index).length - 1);
  return groups[Math.max(0, Math.min(groups.length - 1, current + (jump === 'previous' ? -1 : 1)))]!
    .index;
}

/** Pure schedule: increasing gaps sum to 900 ms; no consecutive repeated highlights. */
export function randomRiffle(
  state: PickerState,
  context: PickerContext,
): { id: string; at: number }[] {
  const chosen = reducePicker(state, { type: 'choose-for-me' }, context).state;
  if (chosen === state) return [];
  const random = context.random!();
  if (!Number.isFinite(random) || random < 0 || random >= 1)
    throw new RangeError('Random value must be in [0, 1)');
  const requested = 6 + Math.floor(random * 5);
  // With two races, an odd number of steps must land on the other one.
  const count = state.visible.length === 2 ? Math.min(9, requested | 1) : requested;
  const destination = chosen.anchorId!;
  let previous = state.anchorId;
  let at = 0;
  const weight = (count * (count + 1)) / 2;
  return Array.from({ length: count }, (_, i) => {
    // Sweep the season rather than blinking between the few playable courses.
    let index = (state.highlightedIndex + i + 1) % state.visible.length;
    while (
      state.visible[index]!.id === previous ||
      (i === count - 2 && state.visible[index]!.id === destination)
    )
      index = (index + 1) % state.visible.length;
    const id = i === count - 1 ? destination : state.visible[index]!.id;
    at += (900 * (i + 1)) / weight;
    previous = id;
    return { id, at: i === count - 1 ? 900 : at };
  });
}

export type UiSound = 'uiTap' | 'uiConfirm' | 'uiNope' | 'uiOption' | 'uiBack' | 'uiRandom';
export function uiSound(
  action: 'move' | 'confirm' | 'land' | 'option' | 'back',
  succeeded: boolean,
): UiSound | null {
  if (action === 'move') return succeeded ? 'uiTap' : null;
  if (action === 'option') return succeeded ? 'uiOption' : null;
  if (action === 'back') return succeeded ? 'uiBack' : null;
  return succeeded ? (action === 'land' ? 'uiRandom' : 'uiConfirm') : 'uiNope';
}

export function swipeDirection(dx: number, dy: number): 'left' | 'right' | null {
  return Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'right' : 'left') : null;
}
