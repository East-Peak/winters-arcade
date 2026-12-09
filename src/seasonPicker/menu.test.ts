import { expect, it } from 'vitest';
import { createMenu, menuItems, reduceMenu } from './menu';
it('defaults to Single Race and opens the picker only for the enabled item', () => {
  expect(menuItems.map((i) => i.id)).toEqual([
    'single-race',
    'campaign',
    'cal-cup',
    'season-ranking',
    'bike-shop',
  ]);
  expect(menuItems.filter((i) => i.enabled).map((i) => i.id)).toEqual(['single-race']);
  expect(createMenu()).toEqual({ view: 'menu', selected: 0, status: '' });
  expect(reduceMenu(createMenu(), { type: 'select' }).view).toBe('picker');
  for (let index = 1; index < 5; index++) {
    const s = reduceMenu(createMenu(), { type: 'highlight', index });
    expect(reduceMenu(s, { type: 'select' })).toEqual({ ...s, status: 'Coming soon' });
  }
});
it('wraps both ways, clears status on movement, ignores invalid indices and returns to the menu', () => {
  const last = reduceMenu(createMenu(), { type: 'move', step: -1 });
  expect(last.selected).toBe(4);
  expect(reduceMenu(last, { type: 'move', step: 1 })).toEqual(createMenu());
  expect(reduceMenu(last, { type: 'highlight', index: 9 })).toEqual(last);
  expect(reduceMenu(reduceMenu(last, { type: 'select' }), { type: 'move', step: 1 }).status).toBe(
    '',
  );
  const picker = reduceMenu(createMenu(), { type: 'select' });
  expect(reduceMenu(picker, { type: 'move', step: 1 })).toEqual(picker);
  expect(reduceMenu(picker, { type: 'back' })).toEqual(createMenu());
});
