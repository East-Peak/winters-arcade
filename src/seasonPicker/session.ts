import type { CourseId } from '../track/course';
import { calendar } from './calendar';
import {
  createPicker,
  highlightedRace,
  reducePicker,
  rememberHighlight,
  PICKER_STORAGE_KEY,
  type PickerState,
  type PickerStorage,
} from './picker';

const SELECTIONS_KEY = 'season-picker.selections.v1';

/** Migrate courseMemory on first use; an explicit course URL wins over the saved highlight. */
export function restorePicker(
  storage: PickerStorage,
  course: CourseId,
  laps?: number,
  explicitCourse = false,
  trainingNew = false,
): PickerState {
  let state = createPicker(calendar, storage);
  const step = (action: Parameters<typeof reducePicker>[1]) => {
    state = reducePicker(state, action).state;
  };
  let remembered: unknown;
  let selections: unknown;
  try {
    remembered = JSON.parse(storage.getItem(PICKER_STORAGE_KEY) ?? 'null') as unknown;
    selections = JSON.parse(storage.getItem(SELECTIONS_KEY) ?? 'null') as unknown;
  } catch {
    /* Missing or forbidden storage uses the game's current choice. */
  }
  const anchor = highlightedRace(state)!.id;
  if (selections && typeof selections === 'object') {
    for (const race of calendar) {
      const value: unknown = (selections as Record<string, unknown>)[race.id];
      if (!value || typeof value !== 'object') continue;
      const selection = value as Record<string, unknown>;
      step({ type: 'jump', id: race.id });
      if (typeof selection.variant === 'string')
        step({ type: 'set-variant', variant: selection.variant });
      if (typeof selection.laps === 'number') step({ type: 'set-laps', laps: selection.laps });
    }
  }
  step({ type: 'jump', id: anchor });
  if (explicitCourse || !calendar.some((r) => r.id === remembered)) {
    const race = calendar.find((r) => r.courseId === (course === 'slice' ? 'winters' : course));
    if (race) {
      step({ type: 'jump', id: race.id });
      if (course === 'slice' || course === 'winters')
        step({ type: 'set-variant', variant: course === 'slice' ? 'cantelow' : 'full-lap' });
      if (laps !== undefined) step({ type: 'set-laps', laps });
    }
  }
  if (trainingNew && !explicitCourse && !calendar.some((r) => r.id === remembered))
    step({ type: 'jump', id: 'early-birds' });
  return state;
}

export function savePicker(state: PickerState, storage: PickerStorage): void {
  rememberHighlight(state, storage);
  try {
    storage.setItem(SELECTIONS_KEY, JSON.stringify(state.selections));
  } catch {
    /* The live selection remains usable in private or full storage. */
  }
}
