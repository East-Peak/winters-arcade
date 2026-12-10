import { describe, expect, it, vi } from 'vitest';
import { calendar, FEATURED_RACE_ID, type Race } from './calendar';
import {
  createPicker,
  reducePicker,
  highlightedRace,
  rememberHighlight,
  PICKER_STORAGE_KEY,
  type PickerState,
  type PickerAction,
  type PickerContext,
} from './picker';

const berkeley = 'berkeley-hills-road-race';
const context: PickerContext = {
  progress: {},
  rules: {
    alwaysOpen: [FEATURED_RACE_ID, 'early-birds'],
    rules: [{ raceId: berkeley, requires: { raceId: FEATURED_RACE_ID, requirement: 'win' } }],
  },
};
const step = (state: PickerState, action: PickerAction, ctx?: PickerContext) =>
  reducePicker(state, action, ctx).state;
const jump = (state: PickerState, id: string) => step(state, { type: 'jump', id });
const id = (state: PickerState) => highlightedRace(state)?.id;

describe('picker navigation and filters', () => {
  it('orders tutorial first, then season calendar order, then returning races; starts on Winters', () => {
    const s = createPicker();
    expect(s.ordered.map((r) => r.id)).toEqual([
      'early-birds',
      ...calendar.filter((r) => r.group === 'season').map((r) => r.id),
      ...calendar.filter((r) => r.group === 'bring-it-back').map((r) => r.id),
    ]);
    expect(id(s)).toBe(FEATURED_RACE_ID);
  });
  it('wraps both ways, highlighting coming and locked races', () => {
    const first = jump(createPicker(), 'early-birds');
    const last = step(first, { type: 'left' });
    expect(id(last)).toBe('watsonville-criterium');
    expect(id(step(last, { type: 'right' }))).toBe('early-birds');
    expect(id(step(first, { type: 'right' }))).toBe('cal-aggie-criterium');
    const s = jump(first, berkeley);
    expect(id(step(step(s, { type: 'left' }, context), { type: 'right' }, context))).toBe(berkeley);
    expect(jump(s, 'missing')).toEqual(s);
  });
  it('preserves the highlight when possible and chooses the closest survivor otherwise', () => {
    const s = createPicker();
    expect(id(step(s, { type: 'set-filter', filter: 'road' }))).toBe(FEATURED_RACE_ID);
    expect(id(step(s, { type: 'set-filter', filter: 'criterium' }))).toBe('winters-criterium');
    const playable = step(s, { type: 'set-filter', filter: 'playable' }, context);
    expect(playable.visible.map((r) => r.id)).toEqual([
      'early-birds',
      'pescadero-coastal-classic',
      FEATURED_RACE_ID,
    ]);
    expect(jump(playable, berkeley)).toEqual(playable);
    expect(
      step(s, { type: 'set-filter', filter: 'circuit' }).visible.every((r) => r.kind === 'circuit'),
    ).toBe(true);
    expect(step(playable, { type: 'set-filter', filter: 'all' }).visible).toHaveLength(37);
  });
  it('handles empty filters and restores the anchor after clearing one', () => {
    const races: Race[] = [{ ...calendar[0]!, id: 'only', kind: 'road' }];
    const empty = step(createPicker(races), { type: 'set-filter', filter: 'circuit' });
    expect(empty.highlightedIndex).toBe(-1);
    for (const type of ['left', 'right', 'choose-for-me'] as const)
      expect(step(empty, { type }, { random: () => 0 })).toEqual(empty);
    expect(reducePicker(empty, { type: 'confirm' }).reason).toBe('empty');
    expect(id(step(empty, { type: 'set-filter', filter: 'all' }))).toBe('only');
    expect(createPicker([]).highlightedIndex).toBe(-1);
  });
  it('chooses another playable race deterministically, within the filter', () => {
    const s = createPicker();
    expect(id(step(s, { type: 'choose-for-me' }, { random: () => 0 }))).toBe(berkeley);
    expect(id(step(s, { type: 'choose-for-me' }, { ...context, random: () => 0 }))).toBe(
      'pescadero-coastal-classic',
    );
    const coming = jump(s, 'cal-aggie-criterium');
    expect(id(step(coming, { type: 'choose-for-me' }, { random: () => 0 }))).toBe(berkeley);
    expect(id(step(coming, { type: 'choose-for-me' }, { random: () => 0.999 }))).toBe(
      FEATURED_RACE_ID,
    );
    const crits = step(coming, { type: 'set-filter', filter: 'criterium' });
    expect(step(crits, { type: 'choose-for-me' }, { random: () => 0 })).toEqual(crits);
    expect(() => step(s, { type: 'choose-for-me' }, { random: () => 1 })).toThrow();
  });
});

describe('course options and confirmation', () => {
  it('preserves Berkeley’s shipped two-lap default', () => {
    expect(reducePicker(jump(createPicker(), berkeley), { type: 'confirm' }).start?.laps).toBe(2);
  });
  it('starts full Winters, Cantelow slice, and Berkeley with supported laps', () => {
    let s = createPicker();
    expect(reducePicker(s, { type: 'confirm' }).start).toEqual({
      courseId: 'winters',
      variant: 'full-lap',
      laps: 1,
    });
    s = step(s, { type: 'set-laps', laps: 3 });
    s = step(s, { type: 'set-variant', variant: 'cantelow' });
    expect(reducePicker(s, { type: 'confirm' }).start).toEqual({
      courseId: 'slice',
      variant: 'cantelow',
      laps: 1,
    });
    expect(step(s, { type: 'set-laps', laps: 3 })).toEqual(s);
    expect(step(s, { type: 'set-variant', variant: 'bogus' })).toEqual(s);
    s = jump(s, berkeley);
    s = step(s, { type: 'set-laps', laps: 2 });
    expect(reducePicker(s, { type: 'confirm' }).start).toEqual({
      courseId: 'berkeley',
      variant: null,
      laps: 2,
    });
    s = jump(s, FEATURED_RACE_ID);
    expect(reducePicker(s, { type: 'confirm' }).start?.variant).toBe('cantelow');
    expect(reducePicker(jump(s, berkeley), { type: 'confirm' }).start?.laps).toBe(2);
  });
  it('does not start a locked or coming race and never mutates its input', () => {
    const s = jump(createPicker(), berkeley);
    const before = JSON.stringify(s);
    expect(reducePicker(s, { type: 'confirm' }, context)).toMatchObject({
      start: null,
      reason: 'locked',
    });
    expect(reducePicker(jump(s, 'early-birds'), { type: 'confirm' })).toMatchObject({
      start: null,
      reason: null,
      tutorial: true,
    });
    step(s, { type: 'set-laps', laps: 3 });
    expect(JSON.stringify(s)).toBe(before);
    expect(step(s, { type: 'set-laps', laps: 0 })).toEqual(s);
  });
});

describe('injected highlight storage', () => {
  it('uses a versioned key, restores a race, and persists highlights without starting', () => {
    const getItem = vi.fn(() => JSON.stringify(berkeley));
    const setItem = vi.fn();
    const store = { getItem, setItem };
    const s = createPicker(calendar, store);
    expect(id(s)).toBe(berkeley);
    expect(getItem).toHaveBeenCalledWith(PICKER_STORAGE_KEY);
    expect(PICKER_STORAGE_KEY).toMatch(/v1/);
    rememberHighlight(jump(s, 'early-birds'), store);
    expect(setItem).toHaveBeenCalledWith(PICKER_STORAGE_KEY, JSON.stringify('early-birds'));
  });
  it.each([null, '', '{', 'null', '42', '"missing"', '"slice"', '{}'])(
    'falls back on corrupt or unknown storage: %s',
    (raw) => {
      expect(id(createPicker(calendar, { getItem: () => raw, setItem: () => {} }))).toBe(
        FEATURED_RACE_ID,
      );
    },
  );
  it('tolerates inaccessible storage and empty lists', () => {
    const store = {
      getItem: () => {
        throw new Error('unavailable');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    const s = createPicker(calendar, store);
    expect(id(s)).toBe(FEATURED_RACE_ID);
    expect(() => rememberHighlight(s, store)).not.toThrow();
    expect(() => rememberHighlight(createPicker([]), store)).not.toThrow();
  });
});
