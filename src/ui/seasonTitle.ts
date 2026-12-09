import { mountMainMenu } from './mainMenu';
import type { ScreenHandlers } from './screens';
import { el } from './dom';
import { COPY, boostText } from './copy';
import { createPressGate } from './pressGate';
import {
  courseOptions,
  highlightedRace,
  reducePicker,
  type PickerAction,
  type PickerStorage,
} from '../seasonPicker/picker';
import { restorePicker, savePicker } from '../seasonPicker/session';
import { raceState } from '../seasonPicker/state';
import { ringFor } from '../courseRing/ringFor';
import { mountOutline } from './seasonOutline';
import './seasonTitle.css';
import { racePresentation } from '../seasonPicker/presentation';

const storage: PickerStorage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
};
const button = (text: string, cls: string, action: () => void) => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
};
const link = (text: string, cls: string, href: string) => {
  const a = el('a', cls, text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
};

/** DOM adapter: the pure picker chooses; the game's existing handlers still start every race. */
export function seasonTitle(
  handlers: ScreenHandlers,
  footer: HTMLElement,
  paintCredit: (id: ReturnType<ScreenHandlers['selected']>) => void,
  helpExtras: readonly HTMLElement[],
): HTMLElement {
  const params = new URLSearchParams(location.search);
  let state = restorePicker(
    storage,
    handlers.selected(),
    handlers.lapsChosen?.() === false ? undefined : handlers.laps?.(),
    (import.meta.env.DEV || params.has('probe') || params.has('fly')) &&
      handlers.courses.some((course) => course.id === params.get('course')),
  );
  // Like the game's URL lap choice, the reducer accepts only a lap count this course offers.
  if (params.has('laps'))
    state = reducePicker(state, { type: 'set-laps', laps: Number(params.get('laps')) }).state;
  const canvas = el('canvas', 'race-outline');
  canvas.setAttribute('role', 'img');
  const plate = el('article', 'race-plate');
  const count = el('span', 'race-count');
  count.setAttribute('aria-live', 'polite');
  const ticks = el('nav', 'race-ticks');
  ticks.setAttribute('aria-label', 'Choose a race');
  const heading = el(
    'header',
    'season-heading',
    el(
      'h1',
      '',
      el('span', 'title-line', 'NORCAL'),
      ' ',
      el('span', 'title-line', 'ROAD RACING'),
      el('span', 'title-colon', ': '),
      el('span', 'title-line title-game', 'THE GAME'),
    ),
    el('p', '', 'Presented by Dolce Vita Cycling, promoters of the Winters Road Race'),
  );
  const previous = button('◀', 'race-arrow', () => act({ type: 'left' }));
  previous.setAttribute('aria-label', 'Previous race');
  const next = button('▶', 'race-arrow', () => act({ type: 'right' }));
  next.setAttribute('aria-label', 'Next race');
  const navigation = el('div', 'race-navigation', previous, count, next);
  const howto = el('ul', 'howto');
  const help = el(
    'details',
    'season-help',
    el('summary', '', COPY.howToPlay),
    el('div', 'season-help-panel', howto, ...helpExtras),
  );
  const card = el(
    'div',
    'title-card season-card',
    heading,
    el('div', 'desktop-burst', el('span', '', 'TRY ON'), ' ', el('span', '', 'DESKTOP')),
    el('div', 'race-stage', canvas, plate),
    navigation,
    ticks,
    el('div', 'season-footer', help, footer),
  );
  const screen = el('section', 'screen season-screen', card);
  const outline = mountOutline(screen, canvas);
  const tickButtons = state.visible.map((race) => {
    const b = button('', 'race-tick', () => act({ type: 'jump', id: race.id }));
    b.dataset['race'] = race.id;
    b.setAttribute('aria-label', race.name);
    b.title = race.name;
    b.append(el('i', ''));
    b.classList.toggle('playable', raceState(race) === 'playable');
    b.classList.toggle('bring-back', race.group === 'bring-it-back');
    return b;
  });
  ticks.append(...tickButtons);
  function revealTick(): void {
    const tick = tickButtons[state.highlightedIndex];
    if (tick) ticks.scrollLeft = tick.offsetLeft - (ticks.clientWidth - tick.offsetWidth) / 2;
  }
  queueMicrotask(revealTick);
  function selectedShape() {
    const race = highlightedRace(state)!;
    const option = courseOptions(race).find(
      (o) => o.variant === state.selections[race.id]?.variant,
    );
    const ringId = option?.courseId === 'slice' ? 'slice' : race.ringId;
    return (
      handlers.courses.find((c) => c.id === option?.courseId)?.shape ??
      (ringId ? ringFor(ringId)?.shape : undefined)
    );
  }
  function start(): void {
    const { start } = reducePicker(state, { type: 'confirm' });
    if (!start) return;
    savePicker(state, storage);
    handlers.onLaps?.(selectedShape() === 'point-to-point' ? 1 : start.laps);
    handlers.onStart(start.courseId);
  }
  function act(action: PickerAction): void {
    const focused = plate.contains(document.activeElement) ? document.activeElement : null;
    const variant = focused?.getAttribute('data-variant');
    const label = focused?.getAttribute('aria-label');
    if (action.type === 'set-laps' && selectedShape() === 'point-to-point') return;
    state = reducePicker(state, action).state;
    savePicker(state, storage);
    render(action.type === 'left' ? -1 : 1, true);
    if (action.type === 'set-variant' || action.type === 'set-laps') {
      const replacement = [...plate.querySelectorAll('button')].find((b) =>
        variant
          ? b.dataset['variant'] === variant
          : label && b.getAttribute('aria-label') === label,
      );
      replacement?.focus({ preventScroll: true });
    }
  }
  function render(direction: -1 | 1, changed: boolean): void {
    const race = highlightedRace(state)!;
    const playable = raceState(race) === 'playable';
    const selected = state.selections[race.id];
    const options = courseOptions(race);
    const option = options.find((o) => o.variant === selected?.variant);
    const ringId = option?.courseId === 'slice' ? 'slice' : race.ringId;
    const ring = ringId ? ringFor(ringId) : null;
    const shape = selectedShape();
    const presentation = racePresentation(race, ring);
    const { banner } = presentation;
    canvas.setAttribute(
      'aria-label',
      `${race.name}: ${ring ? 'course outline' : 'outline unavailable'}${banner ? `, ${banner}` : ''}`,
    );
    outline.show(ring, playable, banner, direction, changed);
    plate.classList.toggle('coming', !playable);
    const date =
      race.month && race.day
        ? new Intl.DateTimeFormat('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            timeZone: 'UTC',
          })
            .format(new Date(Date.UTC(2027, race.month - 1, race.day)))
            .replaceAll(',', '')
            .toUpperCase() + ' · 2027'
        : '';
    const tags = el(
      'div',
      'race-meta',
      el('span', 'race-date', date),
      ...presentation.tags.map((tag) => el('span', 'race-tag', tag)),
      el('span', 'race-badge', presentation.badge),
    );
    const controls = el('div', 'race-options');
    if (playable && option) {
      if (options.length > 1)
        for (const v of options) {
          const b = button(v.variant === 'cantelow' ? 'Cantelow' : 'Full lap', 'variant', () =>
            act({ type: 'set-variant', variant: v.variant! }),
          );
          b.dataset['variant'] = v.variant!;
          b.setAttribute('aria-pressed', String(v === option));
          controls.append(b);
        }
      if (shape !== 'point-to-point' && option.laps.length > 1 && handlers.onLaps) {
        controls.append(el('span', 'laps-label', 'Laps'));
        for (const laps of option.laps) {
          const b = button(String(laps), 'lap-choice', () => act({ type: 'set-laps', laps }));
          b.setAttribute('aria-label', `${laps} ${laps === 1 ? 'lap' : 'laps'}`);
          b.setAttribute('aria-pressed', String(laps === selected?.laps));
          controls.append(b);
        }
      }
    }
    const links = el('div', 'race-links');
    if (playable) links.append(button('PLAY', 'race-play', start));
    if (race.infoLink) links.append(link('Race info ↗', 'race-info', race.infoLink));
    if (race.registrationLink) {
      const a = link('Register ↗', 'race-register', race.registrationLink);
      a.addEventListener('click', handlers.onRegister);
      links.append(a);
    }
    plate.replaceChildren(
      tags,
      el('h2', 'race-name', race.name),
      el('p', 'race-place', presentation.place),
      el('p', 'race-blurb', race.blurb),
      links,
      controls,
    );
    const course = option?.courseId;
    if (course) {
      paintCredit(course);
      const wind = handlers.windLine?.(course);
      if (wind) plate.append(el('p', 'wind-line', wind));
      if (changed || course !== handlers.selected()) handlers.onHighlight?.(course);
    }
    howto.replaceChildren(
      ...(handlers.touch ? COPY.howToTouch : COPY.howTo).map(([label, text]) =>
        el(
          'li',
          '',
          el('b', '', label),
          label === 'Boost' && course ? boostText(course, handlers.touch === true) : text,
        ),
      ),
    );
    count.textContent = `${state.highlightedIndex + 1} / ${state.visible.length}`;
    tickButtons.forEach((b, i) => {
      b.setAttribute('aria-current', String(i === state.highlightedIndex));
    });
    revealTick();
  }
  render(1, false);
  const gate = createPressGate({ mashKey: /^(Space| )$/ });
  let keyboardEntry = false;
  const onKey = (e: KeyboardEvent): void => {
    if (
      !screen.isConnected ||
      screen.classList.contains('menu-visible') ||
      screen.querySelector('[role="dialog"]') ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('input,select,textarea,[contenteditable="true"]')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      act({ type: e.key === 'ArrowLeft' ? 'left' : 'right' });
      return;
    }
    if (/^[1-9]$/.test(e.key)) {
      act({ type: 'set-laps', laps: Number(e.key) });
      return;
    }
    if (
      (e.key === 'Enter' || e.key === ' ') &&
      !e.repeat &&
      !target?.closest('a,button,summary,[tabindex]') &&
      (keyboardEntry || gate.open())
    ) {
      e.preventDefault();
      start();
    }
  };
  window.addEventListener('keydown', onKey);
  // Screen replacement releases both global listeners and animation immediately.
  const observer = new MutationObserver(() => {
    if (screen.isConnected) return;
    window.removeEventListener('keydown', onKey);
    outline.stop();
    observer.disconnect();
  });
  queueMicrotask(() => {
    if (screen.isConnected) observer.observe(screen.parentNode!, { childList: true });
    else {
      window.removeEventListener('keydown', onKey);
      outline.stop();
    }
  });
  mountMainMenu(screen, (keyboard) => {
    keyboardEntry = keyboard;
  });
  return screen;
}
