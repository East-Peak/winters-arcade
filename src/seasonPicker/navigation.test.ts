import { expect, it } from 'vitest';
import { calendar } from './calendar';
import { createPicker, reducePicker } from './picker';
import { calendarGroups, jumpTarget, randomRiffle, swipeDirection, uiSound } from './navigation';

it('groups dated months separately from tutorial and revival races', () => {
  const races = createPicker().visible;
  const groups = calendarGroups(races);
  expect(groups[0]).toEqual({ index: 0, label: 'TUTORIAL' });
  expect(groups[1]).toEqual({ index: 1, label: 'JAN' });
  expect(groups.at(-1)).toEqual({
    index: races.findIndex((r) => r.group === 'bring-it-back'),
    label: 'BRING IT BACK',
  });
  for (const { index } of groups.slice(1, -1))
    expect(races[index]?.month).not.toBe(races[index - 1]?.month);
});
it('jumps to the adjacent group first race even from inside a month; clamps edges', () => {
  const races = createPicker().visible;
  const groups = calendarGroups(races);
  const feb = groups.find((g) => g.label === 'FEB')!.index;
  const mar = groups.find((g) => g.label === 'MAR')!.index;
  expect(jumpTarget(races, feb + 1, 'previous')).toBe(1);
  expect(jumpTarget(races, feb + 1, 'next')).toBe(mar);
  expect(jumpTarget(races, 0, 'previous')).toBe(0);
  expect(jumpTarget(races, races.length - 1, 'next')).toBe(groups.at(-1)!.index);
  expect(jumpTarget(races, feb, 'first')).toBe(0);
  expect(jumpTarget(races, feb, 'last')).toBe(races.length - 1);
  expect(jumpTarget([], -1, 'next')).toBe(-1);
});
it.each([0, 0.5, 0.999])(
  'riffles 6–10 distinct consecutive highlights, decelerating to a different playable race (%s)',
  (value) => {
    const state = createPicker();
    const before = JSON.stringify(state);
    const steps = randomRiffle(state, { random: () => value });
    expect(steps.length).toBe(6 + Math.floor(value * 5));
    expect(steps.at(-1)!.at).toBe(900);
    let previous = state.anchorId;
    let time = 0,
      delay = 0;
    for (const step of steps) {
      expect(step.id).not.toBe(previous);
      expect(step.at - time).toBeGreaterThan(delay);
      delay = step.at - time;
      time = step.at;
      previous = step.id;
    }
    const final = reducePicker(state, { type: 'jump', id: steps.at(-1)!.id }).state;
    expect(reducePicker(final, { type: 'confirm' }).start).not.toBeNull();
    expect(final.anchorId).not.toBe(state.anchorId);
    expect(JSON.stringify(state)).toBe(before);
  },
);
it('never lands on locked races and does nothing with zero or one playable, even from a coming race', () => {
  const state = createPicker();
  const rules = {
    alwaysOpen: [],
    rules: [
      {
        raceId: 'berkeley-hills-road-race',
        requires: { raceId: 'winters-road-race', requirement: 'win' as const },
      },
    ],
  };
  expect(randomRiffle(state, { rules, random: () => 0 }).at(-1)!.id).toBe(
    'pescadero-coastal-classic',
  );
  const one = createPicker(calendar.filter((r) => r.courseId === null || r.courseId === 'winters'));
  expect(randomRiffle(one, { random: () => 0 })).toEqual([]);
  const coming = reducePicker(one, { type: 'jump', id: 'early-birds' }).state;
  expect(reducePicker(coming, { type: 'choose-for-me' }, { random: () => 0 }).state).toBe(coming);
  expect(randomRiffle(createPicker([]), { random: () => 0 })).toEqual([]);
});
it.each([-1, 1, NaN])('rejects invalid injected random values %s', (value) => {
  expect(() => randomRiffle(createPicker(), { random: () => value })).toThrow();
});
it('maps actions to tick, confirm, nope or silence', () => {
  expect(uiSound('move', true)).toBe('uiTap');
  expect(uiSound('move', false)).toBeNull();
  expect(uiSound('confirm', true)).toBe('uiConfirm');
  expect(uiSound('confirm', false)).toBe('uiNope');
  expect(uiSound('land', true)).toBe('uiRandom');
});
it('accepts only horizontal swipes at least 40 px long', () => {
  expect(swipeDirection(-40, 5)).toBe('right');
  expect(swipeDirection(40, 5)).toBe('left');
  expect(swipeDirection(39, 0)).toBeNull();
  expect(swipeDirection(50, 60)).toBeNull();
});
it('handles a two-race calendar without repeats or a stalled sequence', () => {
  const state = createPicker(
    calendar.filter((r) => r.courseId === 'winters' || r.courseId === 'berkeley'),
  );
  const steps = randomRiffle(state, { random: () => 0 });
  expect(steps.length).toBeGreaterThanOrEqual(6);
  expect(steps.length).toBeLessThanOrEqual(10);
  expect(steps.at(-1)!.id).not.toBe(state.anchorId);
  expect(steps.every((step, i) => step.id !== (i ? steps[i - 1]!.id : state.anchorId))).toBe(true);
});

it('maps option, back and random landing to distinct sounds', () => {
  expect(uiSound('option', true)).toBe('uiOption');
  expect(uiSound('option', false)).toBeNull();
  expect(uiSound('back', true)).toBe('uiBack');
  expect(uiSound('land', true)).toBe('uiRandom');
});
