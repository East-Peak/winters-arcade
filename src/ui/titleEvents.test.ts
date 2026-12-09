// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PICKER_ORDER, courseDefinition, featuredCourse, lapChoices, pickerEvent } from '../track';
import type { CourseId } from '../track/course';
import { COPY } from './copy';
import { trackKeys } from './pressGate';
import { titleScreen, type ScreenHandlers } from './screens';

/** The title as the game builds it: the picker's courses, their own labels and laps. */
const game = (picked: CourseId = 'winters', over: Partial<ScreenHandlers> = {}) => {
  let laps = 1;
  const h: ScreenHandlers = {
    courses: PICKER_ORDER.map((id) => ({
      id,
      labels: courseDefinition(id).labels,
      ...(pickerEvent(id) && { event: pickerEvent(id) }),
      laps: lapChoices(id),
      defaultLaps: courseDefinition(id).laps,
    })),
    selected: () => picked,
    laps: () => laps,
    lapsChosen: () => false,
    onLaps: vi.fn((n: number) => void (laps = n)),
    onStart: vi.fn(),
    onReplay: vi.fn(),
    onRegister: vi.fn(),
    ...over,
  };
  return h;
};
/** The title on the page, as the keys need it. */
const shown = (h: ScreenHandlers): HTMLElement => {
  const s = titleScreen(h);
  document.body.append(s);
  return s;
};
const rows = (s: HTMLElement) => [...s.querySelectorAll<HTMLButtonElement>('button.choice')];
const variants = (s: HTMLElement) => [
  ...s.querySelectorAll<HTMLButtonElement>('.laps button.variant:not([hidden])'),
];
const lapBtns = (s: HTMLElement) => [
  ...s.querySelectorAll<HTMLButtonElement>('.laps button.lap:not(.variant)'),
];
/** What follows what inside the list: each row by its place, and the options line. */
const order = (s: HTMLElement): string[] =>
  [...s.querySelector('.choices')!.children].map((c) =>
    c.classList.contains('laps') ? 'laps' : `row:${rows(s).indexOf(c as HTMLButtonElement)}`,
  );
// Count events from the input data, not from the rendered rows being checked.
const eventIds = [...new Set(PICKER_ORDER.map((id) => pickerEvent(id)!.id))];
const optionsOrder = (selected: number) =>
  eventIds.flatMap((_, i) => (i === selected ? [`row:${i}`, 'laps'] : [`row:${i}`]));
const selectedRow = (selected: number) => eventIds.map((_, i) => String(i === selected));
const pressed = (bs: HTMLElement[]) => bs.map((b) => b.getAttribute('aria-pressed'));

let untrack: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  untrack = trackKeys(window);
});
afterEach(() => {
  untrack();
  vi.useRealTimers();
});
const press = (type: 'keydown' | 'keyup', key: string) =>
  window.dispatchEvent(
    new KeyboardEvent(type, { key, code: key === ' ' ? 'Space' : key, cancelable: true }),
  );
const tap = (key: string) => {
  press('keydown', key);
  press('keyup', key);
};

describe('the courses are grouped into events by their own data', () => {
  it('puts the full lap and Cantelow in one event, Berkeley and Pescadero in their own', () => {
    const [w, s, b, p] = (['winters', 'slice', 'berkeley', 'pescadero'] as const).map((id) =>
      pickerEvent(id),
    );
    expect(w).toMatchObject({ name: 'WINTERS', variant: 'FULL LAP' });
    expect(s).toMatchObject({ name: 'WINTERS', variant: 'CANTELOW' });
    expect(w!.id).toBe(s!.id);
    expect(b).toMatchObject({ name: 'BERKELEY HILLS' });
    expect(b!.id).not.toBe(w!.id);
    expect(p).toMatchObject({ name: 'PESCADERO' });
    expect(p!.id).not.toBe(w!.id);
    expect(p!.id).not.toBe(b!.id);
  });
});

describe('the title picks an event, then a variant and laps on one line', () => {
  it('has a row for each event, not for each course', () => {
    const s = titleScreen(game());
    expect(rows(s).map((b) => b.querySelector('.choice-name')!.textContent)).toEqual([
      'WINTERS',
      'BERKELEY HILLS',
      'PESCADERO',
    ]);
    expect(rows(s)[0]!.textContent).toBe('WINTERS · about 4 minutesFeatured');
    expect(rows(s)[0]!.querySelector('.choice-length')!.textContent).toBe('about 4 minutes');
  });

  it("has exactly one options line, the highlighted event's own, under its row", () => {
    const s = titleScreen(game());
    expect(s.querySelectorAll('.laps')).toHaveLength(1);
    // The options follow the highlighted row, before all remaining event rows.
    expect(order(s)).toEqual(optionsOrder(0));
    expect(s.querySelector('.laps')!.previousElementSibling).toBe(rows(s)[0]);
    expect(s.querySelector('.laps')!.parentElement!.className).toBe('choices');
  });

  it('moves the line to the row that is highlighted, and shows Winters variants only under Winters', () => {
    const s = shown(game());
    tap('ArrowDown');
    expect(order(s)).toEqual(optionsOrder(1));
    expect(variants(s)).toEqual([]);
    expect(lapBtns(s).map((b) => b.textContent)).toEqual(['1', '2', '3']);
    tap('ArrowUp');
    expect(order(s)).toEqual(optionsOrder(0));
    expect(variants(s).map((b) => b.textContent)).toEqual(['FULL LAP', 'CANTELOW']);
  });

  it('opens on the remembered event, with the line under it', () => {
    expect(order(titleScreen(game('berkeley')))).toEqual(optionsOrder(1));
  });

  it('indents the line under its row, and gives back the gap the card would have added', () => {
    const css = readFileSync('src/ui/style.css', 'utf8');
    expect(css).toMatch(/\.choices \.laps \{[^}]*margin-left: 14px/);
    // On the smallest tall phones the card's own gap is 4 px: the line takes no more than that
    // between rows, so the title is no taller than with the line below the list.
    expect(css).toMatch(/max-height: 620px\)[\s\S]*?\.choices \.laps \{[^}]*margin-block: -4px/);
  });

  it('fits the narrowest phone: set in 10 px, with narrower lap buttons, at 320 px', () => {
    const css = readFileSync('src/ui/style.css', 'utf8');
    const narrow = /max-width: 360px\) \{[\s\S]*?\n\}\n/.exec(css)![0];
    expect(narrow).toMatch(/\.choices \.laps \{\s*margin-left: 10px/);
    expect(narrow).toMatch(/\.btn\.lap:not\(\.variant\) \{\s*min-width: 30px/);
  });

  it('on a phone on its side, stands beside its row and takes no height', () => {
    const css = readFileSync('src/ui/style.css', 'utf8');
    const side =
      /max-height: 480px\) \{\s*#stage\.flyby-title \.title-card \{\s*gap: 3px[\s\S]*?\n\}\n/.exec(
        css,
      )![0];
    expect(side).toMatch(/\.choices \.laps \{[^}]*grid-column: 2[^}]*height: 0/);
  });

  it('shows the variants of the picked event, and the laps it allows', () => {
    const s = titleScreen(game());
    expect(variants(s).map((b) => b.textContent)).toEqual(['FULL LAP', 'CANTELOW']);
    expect(pressed(variants(s))).toEqual(['true', 'false']);
    expect(lapBtns(s).map((b) => b.textContent)).toEqual(['1', '2', '3']);
  });

  it('shows no variants for an event with one, and its laps alone', () => {
    const s = titleScreen(game('berkeley'));
    expect(variants(s)).toEqual([]);
    expect(pressed(rows(s))).toEqual(selectedRow(1));
    expect(lapBtns(s).map((b) => b.textContent)).toEqual(['1', '2', '3']);
  });

  it('restores the remembered course: its event, and its variant', () => {
    const s = titleScreen(game('slice'));
    expect(pressed(rows(s))).toEqual(selectedRow(0));
    expect(pressed(variants(s))).toEqual(['false', 'true']);
    expect(rows(s)[0]!.querySelector('.choice-length')!.textContent).toBe('ninety seconds');
  });

  it('picks a variant without starting, and the row then starts that variant', () => {
    const h = game();
    const s = titleScreen(h);
    variants(s)[1]!.click();
    expect(h.onStart).not.toHaveBeenCalled();
    expect(pressed(variants(s))).toEqual(['false', 'true']);
    rows(s)[0]!.click();
    expect(h.onStart).toHaveBeenCalledWith('slice');
  });

  it('dims the laps a variant cannot be ridden over, and a tap on one moves to the variant that can', () => {
    const h = game('slice');
    const s = titleScreen(h);
    expect(lapBtns(s).map((b) => b.classList.contains('off'))).toEqual(
      [true, true, true].map((_, i) => i > 0),
    );
    lapBtns(s)[1]!.click();
    expect(h.onLaps).toHaveBeenCalledWith(2);
    expect(pressed(variants(s))).toEqual(['true', 'false']);
    expect(rows(s)[0]!.querySelector('.choice-length')!.textContent).toBe('about 8 minutes');
  });

  it('keeps the rider on the variant a player left an event on', () => {
    const s = shown(game());
    variants(s)[1]!.click();
    tap('ArrowDown');
    expect(pressed(rows(s))).toEqual(selectedRow(1));
    tap('ArrowUp');
    expect(pressed(variants(s))).toEqual(['false', 'true']);
  });
});

describe('the featured event', () => {
  it('is Winters: first in the picker, the pick of a first visit, and the one row with a tag', () => {
    expect(PICKER_ORDER[0]).toBe('winters');
    expect(featuredCourse()).toBe('winters');
    const s = titleScreen(game());
    expect(rows(s).map((b) => b.querySelector('.choice-tag')?.textContent ?? null)).toEqual([
      COPY.featured,
      null,
      null,
    ]);
  });

  it('is data in the registry, not a course name in the screen code', () => {
    expect(pickerEvent('winters')?.featured).toBe(true);
    expect(pickerEvent('slice')?.featured).toBe(true);
    expect(pickerEvent('berkeley')?.featured).toBeUndefined();
    expect(pickerEvent('pescadero')?.featured).toBeUndefined();
  });

  it('takes no width from a row that is meant to hold one line: the tag is small and goes at 320 px', () => {
    const css = readFileSync('src/ui/style.css', 'utf8');
    expect(css).toMatch(/\.choice-tag \{[^}]*font-size: 10px/);
    expect(css).toMatch(/max-width: 360px\)[\s\S]*?\.choice-tag \{\s*display: none/);
  });
});

describe('the title keys across events, variants and laps', () => {
  it('moves up and down across events, left and right across variants, a digit picks laps', () => {
    const h = game();
    const s = shown(h);
    tap('ArrowRight');
    expect(pressed(variants(s))).toEqual(['false', 'true']);
    tap('ArrowLeft');
    expect(pressed(variants(s))).toEqual(['true', 'false']);
    tap('ArrowDown');
    expect(pressed(rows(s))).toEqual(selectedRow(1));
    tap('3');
    expect(h.onLaps).toHaveBeenCalledWith(3);
    // Visit every remaining event and wrap to the first, then do the reverse.
    for (let i = 2; i <= eventIds.length; i++) {
      tap('ArrowDown');
      expect(pressed(rows(s))).toEqual(selectedRow(i % eventIds.length));
    }
    for (let i = eventIds.length - 1; i >= 0; i--) {
      tap('ArrowUp');
      expect(pressed(rows(s))).toEqual(selectedRow(i));
    }
  });

  it('starts the picked variant on Space', () => {
    const h = game();
    const s = titleScreen(h);
    document.body.append(s);
    tap('ArrowRight');
    vi.advanceTimersByTime(2000);
    tap(' ');
    expect(h.onStart).toHaveBeenCalledWith('slice');
  });
});

describe('a list of events longer than the space', () => {
  it('scrolls inside its own box, and keeps the picked row in view', () => {
    const css = readFileSync('src/ui/style.css', 'utf8');
    // Only a long list is a scroll box: the box's room for the outline would spill 4 px past the card on a phone.
    const rule = /\n\.choices:has\(> \.btn\.choice:nth-of-type\(5\)\) \{[^}]*\}/.exec(css)![0];
    expect(rule).toMatch(/max-height:/);
    expect(rule).toMatch(/overflow-y: auto/);
    expect(/\n\.choices \{[^}]*\}/.exec(css)![0]).not.toMatch(/margin: -4px|overflow-y/);
    const spy = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = spy;
    const s = titleScreen(game());
    document.body.append(s);
    tap('ArrowDown');
    expect(spy).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('adds a fourth event as a row, with no new layout code', () => {
    const base = game();
    const extra = base.courses.find((c) => c.id === 'berkeley')!;
    const event = { id: 'fourth', name: 'FOURTH RACE' };
    const s = titleScreen({
      ...base,
      courses: [...base.courses, { ...extra, id: 'fourth' as CourseId, event }],
    });
    expect(rows(s).map((b) => b.querySelector('.choice-name')!.textContent)).toEqual([
      'WINTERS',
      'BERKELEY HILLS',
      'PESCADERO',
      'FOURTH RACE',
    ]);
    expect(s.querySelectorAll('.laps')).toHaveLength(1);
  });
});

describe('the small print follows the highlight', () => {
  const wind = (s: HTMLElement) => s.querySelector('.wind-line')!.textContent;

  it('asks for the wind again at every move across events and variants, and says the course on offer', () => {
    const windLine = vi.fn((id: CourseId) => `Wind: ${id}`);
    const onHighlight = vi.fn();
    const s = shown(game('winters', { windLine, onHighlight }));
    expect(wind(s)).toBe('Wind: winters');
    tap('ArrowRight');
    expect(wind(s)).toBe('Wind: slice');
    tap('ArrowDown');
    expect(wind(s)).toBe('Wind: berkeley');
    tap('ArrowUp');
    expect(wind(s)).toBe('Wind: slice');
    rows(s)[1]!.click();
    expect(windLine.mock.calls.map((c) => c[0])).toEqual([
      'winters',
      'slice',
      'berkeley',
      'slice',
      'berkeley',
    ]);
  });

  it('tells the game each course highlighted, so the world behind can follow', () => {
    const onHighlight = vi.fn();
    const s = shown(game('winters', { onHighlight }));
    tap('ArrowRight');
    tap('ArrowDown');
    variantsClick(s);
    expect(onHighlight.mock.calls.map((c) => c[0])).toEqual(['slice', 'berkeley']);
  });
});

const variantsClick = (s: HTMLElement): void => {
  // Berkeley has no variants; a lap tap that stays on it does not move the highlight.
  s.querySelector<HTMLButtonElement>('.laps button.lap:not(.variant)')!.click();
};

it('offers no lap controls or digit shortcut for a point-to-point selection', () => {
  const h = game('winters');
  h.courses = h.courses.map((c) =>
    c.id === 'winters' ? { ...c, shape: 'point-to-point' as const } : c,
  );
  const s = shown(h);
  expect(s.querySelectorAll('.laps .lap:not(.variant), .laps-label')).toHaveLength(0);
  tap('3');
  expect(h.onLaps).not.toHaveBeenCalled();
  tap('ArrowDown');
  expect(s.querySelectorAll('.laps .lap:not(.variant)')).toHaveLength(3);
  tap('3');
  expect(h.onLaps).toHaveBeenCalledWith(3);
});

it('removes the options row when a point-to-point event has no variants', () => {
  const h = game('berkeley');
  h.courses = h.courses.map((c) =>
    c.id === 'berkeley' ? { ...c, shape: 'point-to-point' as const } : c,
  );
  const s = shown(h);
  expect(s.querySelector('.laps')).toBeNull();
  tap('ArrowUp');
  expect(s.querySelector('.laps')).not.toBeNull();
  expect(s.querySelectorAll('.laps .lap:not(.variant)')).toHaveLength(3);
});
