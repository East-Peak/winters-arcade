import { courseDefinition, lapChoices } from '../track/courses';
import { calendar, FEATURED_RACE_ID, type Race, type RaceKind } from './calendar';
import { raceState, type PlayerProgress, type UnlockRules } from './state';
import type { CourseId } from '../track/course';

export type PickerFilter = 'all' | RaceKind | 'playable';
export interface Selection {
  readonly variant: string | null;
  readonly laps: number;
}
export interface CourseOption {
  readonly variant: string | null;
  readonly courseId: CourseId;
  readonly laps: readonly number[];
  readonly defaultLaps: number;
}
/** Cantelow is a course of its own in the game, but a variant of the Winters event. */
const options: Readonly<Record<CourseId, readonly CourseOption[]>> = {
  winters: [
    { variant: 'full-lap', courseId: 'winters', laps: [1, 2, 3], defaultLaps: 1 },
    { variant: 'cantelow', courseId: 'slice', laps: [1], defaultLaps: 1 },
  ],
  berkeley: [{ variant: null, courseId: 'berkeley', laps: [1, 2, 3], defaultLaps: 2 }],
  slice: [{ variant: null, courseId: 'slice', laps: [1], defaultLaps: 1 }],
  pescadero: [{ variant: null, courseId: 'pescadero', laps: [2], defaultLaps: 2 }],
};
export interface PickerState {
  readonly ordered: readonly Race[];
  readonly visible: readonly Race[];
  /** Index into visible; -1 when the filter has no matches. */
  readonly highlightedIndex: number;
  /** Retained through an empty filter to restore the nearest race later. */
  readonly anchorId: string | null;
  readonly selections: Readonly<Record<string, Selection>>;
  readonly filter: PickerFilter;
}
export interface PickerContext {
  readonly progress?: PlayerProgress;
  readonly rules?: UnlockRules;
  /** Required when choose-for-me has candidates; must return a value in [0, 1). */
  readonly random?: () => number;
}
export type PickerAction =
  | { type: 'left' | 'right' | 'choose-for-me' | 'confirm' }
  | { type: 'jump'; id: string }
  | { type: 'set-filter'; filter: PickerFilter }
  | { type: 'set-variant'; variant: string }
  | { type: 'set-laps'; laps: number };
export interface PickerResult {
  readonly tutorial?: true;
  readonly state: PickerState;
  readonly start: (Selection & { readonly courseId: CourseId }) | null;
  readonly reason: 'locked' | 'coming' | 'empty' | null;
}
export interface PickerStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export const PICKER_STORAGE_KEY = 'season-picker.highlight.v1';

export function highlightedRace(state: PickerState): Race | undefined {
  return state.visible[state.highlightedIndex];
}

export function createPicker(
  races: readonly Race[] = calendar,
  storage?: PickerStorage,
): PickerState {
  const ordered = (['tutorial', 'season', 'bring-it-back'] as const).flatMap((group) =>
    races.filter((r) => r.group === group),
  );
  let remembered: unknown;
  try {
    remembered = JSON.parse(storage?.getItem(PICKER_STORAGE_KEY) ?? 'null') as unknown;
  } catch {
    // Missing or inaccessible storage uses the featured race.
  }
  const picked =
    ordered.find((r) => r.id === remembered) ??
    ordered.find((r) => r.id === FEATURED_RACE_ID) ??
    ordered[0];
  const selections = Object.fromEntries(
    ordered.flatMap((r) => {
      const first = r.courseId === null ? undefined : courseOptions(r)[0];
      return first ? [[r.id, { variant: first.variant, laps: first.defaultLaps }]] : [];
    }),
  );
  return {
    ordered,
    visible: ordered,
    highlightedIndex: picked ? ordered.indexOf(picked) : -1,
    anchorId: picked?.id ?? null,
    selections,
    filter: 'all',
  };
}

/** Storage is an explicit boundary: call after adopting a reducer result. */
export function rememberHighlight(state: PickerState, storage: PickerStorage): void {
  const race = highlightedRace(state);
  if (!race) return;
  try {
    storage.setItem(PICKER_STORAGE_KEY, JSON.stringify(race.id));
  } catch {
    // The in-memory highlight remains usable when storage is full or forbidden.
  }
}

function move(state: PickerState, index: number): PickerState {
  const race = state.visible[index];
  return race ? { ...state, highlightedIndex: index, anchorId: race.id } : state;
}

function filtered(state: PickerState, filter: PickerFilter, context: PickerContext): PickerState {
  const visible = state.ordered.filter(
    (r) =>
      filter === 'all' ||
      (filter === 'playable'
        ? raceState(r, context.progress, context.rules) === 'playable'
        : r.kind === filter),
  );
  const anchor = state.ordered.findIndex((r) => r.id === state.anchorId);
  // Full-list distance, not circular distance; ties keep the earlier race.
  let distance = Infinity;
  let highlightedIndex = -1;
  visible.forEach((r, index) => {
    const candidate = Math.abs(state.ordered.indexOf(r) - anchor);
    if (candidate < distance) {
      distance = candidate;
      highlightedIndex = index;
    }
  });
  return {
    ...state,
    visible,
    filter,
    highlightedIndex,
    anchorId: visible[highlightedIndex]?.id ?? state.anchorId,
  };
}

/** Pure transition; confirmation is returned as data and never starts the game itself. */
export function reducePicker(
  state: PickerState,
  action: PickerAction,
  context: PickerContext = {},
): PickerResult {
  const result = (next: PickerState): PickerResult => ({ state: next, start: null, reason: null });
  const race = highlightedRace(state);
  switch (action.type) {
    case 'left':
    case 'right':
      return result(
        move(
          state,
          (state.highlightedIndex + (action.type === 'left' ? -1 : 1) + state.visible.length) %
            state.visible.length,
        ),
      );
    case 'jump':
      return result(
        move(
          state,
          state.visible.findIndex((r) => r.id === action.id),
        ),
      );
    case 'set-filter':
      return result(filtered(state, action.filter, context));
    case 'choose-for-me': {
      const playable = state.visible.filter(
        (r) =>
          r.group !== 'tutorial' && raceState(r, context.progress, context.rules) === 'playable',
      );
      if (playable.length <= 1) return result(state);
      const candidates = playable.filter((r) => r.id !== race?.id);
      if (!candidates.length) return result(state);
      if (!context.random)
        throw new TypeError('choose-for-me requires an injected random function');
      const random = context.random();
      if (!Number.isFinite(random) || random < 0 || random >= 1)
        throw new RangeError('Random value must be in [0, 1)');
      return result(
        move(state, state.visible.indexOf(candidates[Math.floor(random * candidates.length)]!)),
      );
    }
    case 'confirm': {
      if (!race) return { ...result(state), reason: 'empty' };
      const availability = raceState(race, context.progress, context.rules);
      if (availability !== 'playable') return { ...result(state), reason: availability };
      if (race.id === 'early-birds' && race.group === 'tutorial')
        return { ...result(state), tutorial: true };
      const selection = state.selections[race.id]!;
      const option = courseOptions(race).find((o) => o.variant === selection.variant)!;
      return { ...result(state), start: { ...selection, courseId: option.courseId } };
    }
    case 'set-variant':
    case 'set-laps': {
      if (!race || race.courseId === null) return result(state);
      const selected = state.selections[race.id]!;
      const option = courseOptions(race).find(
        (o) => o.variant === (action.type === 'set-variant' ? action.variant : selected.variant),
      );
      if (!option) return result(state);
      const laps =
        action.type === 'set-laps'
          ? action.laps
          : option.laps.includes(selected.laps)
            ? selected.laps
            : option.laps[0]!;
      if (!option.laps.includes(laps)) return result(state);
      return result({
        ...state,
        selections: { ...state.selections, [race.id]: { variant: option.variant, laps } },
      });
    }
  }
}

/** The same options used by the reducer, exposed for the title controls. */
export function courseOptions(race: Race): readonly CourseOption[] {
  if (race.courseId === null) return [];
  return (
    options[race.courseId] ?? [
      {
        variant: null,
        courseId: race.courseId,
        laps: lapChoices(race.courseId),
        defaultLaps: courseDefinition(race.courseId).laps,
      },
    ]
  );
}
