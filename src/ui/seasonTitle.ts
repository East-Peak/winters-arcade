import { parseLook, lookStorage } from '../app/look';
import { ownerBlurbCourseIds } from '../seasonPicker/calendar';
import { courseTune } from '../track/courses';
import {
  calendarGroups,
  jumpTarget,
  randomRiffle,
  swipeDirection,
  uiSound,
  type CalendarJump,
} from '../seasonPicker/navigation';
import { createHowToCard } from './howToCard';
import { overlayOpen } from './overlay';
import { mountMainMenu } from './mainMenu';
import type { ScreenHandlers } from './screens';
import { el } from './dom';
import { ATLAS_RECTS, ATLAS_SIZE } from '../render/podiumAtlas.generated';
import { COPY, LINKS, TRAINING_DISCOVERY_COPY } from './copy';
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
import { pickerRings } from '../courseRing/lazyRings';
import ringIndex from '../../courses-src/rings.index.json';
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
const ATLAS_URL = `${import.meta.env.BASE_URL}brand/podium-atlas.webp`;

/** The club's credit: one sentence in the picker, a plate in the club's colors on the landing screen. */
function presenterLine(): HTMLElement {
  const mark = el('i', 'presenter-mark');
  mark.setAttribute('aria-hidden', 'true');
  const [x, y, w, h] = ATLAS_RECTS['mark'] ?? [0, 0, 1, 1];
  mark.style.aspectRatio = `${w} / ${h}`;
  mark.style.backgroundImage = `url("${ATLAS_URL}")`;
  mark.style.backgroundSize = `${(ATLAS_SIZE.width / w) * 100}% ${(ATLAS_SIZE.height / h) * 100}%`;
  mark.style.backgroundPosition = `${(x / (ATLAS_SIZE.width - w)) * 100}% ${(y / (ATLAS_SIZE.height - h)) * 100}%`;
  const link = el(
    'a',
    'presenter-link',
    mark,
    el('span', 'presenter-credit', 'Presented by '),
    el('strong', 'presenter-club', 'Dolce Vita Racing'),
    el('span', 'presenter-comma', ', '),
    el('span', 'presenter-role', 'promoters of the Winters Road Race'),
  );
  link.href = LINKS.club;
  link.target = '_blank';
  link.rel = 'noopener';
  link.title = 'Dolce Vita Racing: the club site';
  return el('p', 'presenter', link);
}

export function seasonTitle(
  handlers: ScreenHandlers,
  footer: HTMLElement,
  paintCredit: (id: ReturnType<ScreenHandlers['selected']>) => void,
  helpExtras: readonly HTMLElement[],
): HTMLElement {
  const params = new URLSearchParams(location.search);
  const visitStorage = lookStorage(
    Boolean(parseLook(params, import.meta.env.DEV || params.has('probe'))),
    storage,
  );
  let state = restorePicker(
    visitStorage,
    handlers.selected(),
    handlers.lapsChosen?.() === false ? undefined : handlers.laps?.(),
    handlers.titleEntry === 'picker' ||
      ((import.meta.env.DEV || params.has('probe') || params.has('fly')) &&
        handlers.courses.some((course) => course.id === params.get('course'))),
    handlers.trainingNew,
  );
  // Like the game's URL lap choice, the reducer accepts only a lap count this course offers.
  if (handlers.titleEntry !== 'picker' && params.has('laps'))
    state = reducePicker(state, { type: 'set-laps', laps: Number(params.get('laps')) }).state;
  const canvas = el('canvas', 'race-outline');
  canvas.setAttribute('role', 'img');
  const plate = el('article', 'race-plate');
  const announcement = el('span', 'race-announcement');
  announcement.setAttribute('aria-live', 'polite');
  announcement.setAttribute('aria-atomic', 'true');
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
    presenterLine(),
  );
  const previous = button('◀', 'race-arrow', () => act({ type: 'left' }));
  previous.setAttribute('aria-label', 'Previous race');
  const next = button('▶', 'race-arrow', () => act({ type: 'right' }));
  next.setAttribute('aria-label', 'Next race');
  previous.classList.add('race-previous');
  next.classList.add('race-next');
  const random = button('', 'race-random', chooseRandom);
  const dice = el('span', 'race-dice');
  dice.setAttribute('aria-hidden', 'true');
  random.append(dice, document.createTextNode(COPY.random));
  random.setAttribute('aria-label', 'Random playable race');
  const navigation = el('div', 'race-navigation', previous, count, random, next);
  const hint = el('p', 'race-key-hint', '← → RACE   ↑ ↓ MONTH   R RANDOM   ENTER PLAY   ESC MENU');
  const help = createHowToCard(handlers.touch === true, helpExtras);
  const card = el(
    'div',
    'title-card season-card',
    heading,
    el('div', 'desktop-burst', el('span', '', 'TRY ON'), ' ', el('span', '', 'DESKTOP')),
    el('div', 'race-stage', canvas, plate),
    navigation,
    ticks,
    announcement,
    hint,
    el('div', 'season-footer', help.trigger, footer),
  );
  const screen = el('section', 'screen season-screen', card, help.dialog);
  const music = handlers.titleMusic;
  const musicButton = button('♪', 'title-music', () => music?.choice.toggle());
  musicButton.setAttribute('aria-label', COPY.music);
  const paintMusic = () => musicButton.setAttribute('aria-pressed', String(!music?.choice.off()));
  paintMusic();
  const unsubscribeMusic = music?.choice.onChange(paintMusic);
  if (music) screen.querySelector('.season-footer')!.append(musicButton);
  let titleView: 'menu' | 'picker' = handlers.titleEntry ?? 'menu';
  const previewMusic = () => {
    const race = highlightedRace(state)!;
    const selected = courseOptions(race).find(
      (o) => o.variant === state.selections[race.id]?.variant,
    );
    music?.select(titleView, selected ? courseTune(selected.courseId) : undefined);
  };
  const gesture = () => {
    if (screen.isConnected && !overlayOpen()) music?.gesture();
  };
  screen.addEventListener('pointerdown', gesture, true);
  window.addEventListener('keydown', gesture, true);
  const outline = mountOutline(screen, canvas);
  const groups = calendarGroups(state.visible);
  const tickButtons = state.visible.map((race, index) => {
    const b = button('', 'race-tick', () => act({ type: 'jump', id: race.id }));
    b.dataset['race'] = race.id;
    const date =
      race.month && race.day
        ? `${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(2027, race.month - 1, race.day))).toUpperCase()} · 2027`
        : 'Date not scheduled';
    b.setAttribute('aria-label', `${race.name} · ${date}`);
    b.title = `${race.name} · ${date}`;
    const group = groups.find((g) => g.index === index);
    if (group) {
      const label = el('span', 'race-month', group.label);
      label.setAttribute('aria-hidden', 'true');
      b.append(label);
    }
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
      (ringId
        ? (pickerRings.peek(ringId)?.shape ?? ringIndex.courses.find((c) => c.id === ringId)?.shape)
        : undefined)
    );
  }
  let riffleTimers: ReturnType<typeof setTimeout>[] = [];
  function cancelRiffle(): void {
    riffleTimers.forEach(clearTimeout);
    riffleTimers = [];
    random.setAttribute('aria-busy', 'false');
  }
  function chooseRandom(): void {
    cancelRiffle();
    const steps = randomRiffle(state, { random: Math.random });
    if (!steps.length) return;
    const land = () => {
      cancelRiffle();
      handlers.onUiSound?.(uiSound('land', true)!);
    };
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      act({ type: 'jump', id: steps.at(-1)!.id }, true);
      land();
      return;
    }
    random.setAttribute('aria-busy', 'true');
    riffleTimers = steps.map((step, i) =>
      setTimeout(() => {
        if (!screen.isConnected || screen.classList.contains('menu-visible')) {
          cancelRiffle();
          return;
        }
        act({ type: 'jump', id: step.id }, true);
        if (i === steps.length - 1) land();
      }, step.at),
    );
  }
  function start(): void {
    cancelRiffle();
    const { start, tutorial } = reducePicker(state, { type: 'confirm' });
    handlers.onUiSound?.(uiSound('confirm', start !== null || tutorial === true)!);
    if (tutorial) {
      savePicker(state, storage);
      music?.leave();
      handlers.onTutorial?.();
      return;
    }
    if (!start) return;
    savePicker(state, visitStorage);
    handlers.onLaps?.(selectedShape() === 'point-to-point' ? 1 : start.laps);
    music?.leave();
    handlers.onStart(start.courseId);
  }
  function act(action: PickerAction, riffle = false): void {
    if (!riffle) cancelRiffle();
    const focused = plate.contains(document.activeElement) ? document.activeElement : null;
    const variant = focused?.getAttribute('data-variant');
    const label = focused?.getAttribute('aria-label');
    const wasPlay = focused?.classList.contains('race-play');
    const linkClass = ['race-info', 'race-register'].find((name) =>
      focused?.classList.contains(name),
    );
    if (action.type === 'set-laps' && selectedShape() === 'point-to-point') return;
    const before = state.anchorId;
    const selection = state.selections[before ?? ''];
    state = reducePicker(state, action).state;
    const nextSelection = state.selections[state.anchorId ?? ''];
    const sound =
      action.type === 'set-variant' || action.type === 'set-laps'
        ? uiSound(
            'option',
            selection?.variant !== nextSelection?.variant ||
              selection?.laps !== nextSelection?.laps,
          )
        : uiSound('move', before !== state.anchorId);
    if (sound) handlers.onUiSound?.(sound);
    savePicker(state, visitStorage);
    render(action.type === 'left' ? -1 : 1, true);
    if (focused) {
      const replacement = [...plate.querySelectorAll<HTMLElement>('button, a')].find((b) =>
        wasPlay
          ? b.classList.contains('race-play')
          : linkClass
            ? b.classList.contains(linkClass)
            : variant
              ? b.dataset['variant'] === variant
              : label && b.getAttribute('aria-label') === label,
      );
      (replacement ?? plate.querySelector<HTMLElement>('.race-name'))?.focus({
        preventScroll: true,
      });
    }
  }
  let outlineRequest = 0;
  function render(direction: -1 | 1, changed: boolean): void {
    const race = highlightedRace(state)!;
    const playable = raceState(race) === 'playable';
    const selected = state.selections[race.id];
    const options = courseOptions(race);
    const option = options.find((o) => o.variant === selected?.variant);
    const ringId = option?.courseId === 'slice' ? 'slice' : race.ringId;
    const ring = ringId ? pickerRings.peek(ringId) : null;
    const request = ++outlineRequest;
    if (ringId && !ring && titleView === 'picker') {
      void pickerRings
        .load(ringId)
        .then((loaded) => {
          if (screen.isConnected && request === outlineRequest && titleView === 'picker') {
            canvas.setAttribute(
              'aria-label',
              `${race.name}: course outline${banner ? `, ${banner}` : ''}`,
            );
            outline.show(loaded, playable, banner, direction, false);
            canvas.dataset['ready'] = 'true';
          }
        })
        .catch((error: unknown) =>
          console.error(`Course outline "${ringId}" could not load`, error),
        );
    }
    const shape = selectedShape();
    const presentation = racePresentation(
      race,
      ring ?? (shape ? { shape: shape as import('../courseRing/courseRing').RingShape } : null),
    );
    const { banner } = presentation;
    canvas.setAttribute(
      'aria-label',
      `${race.name}: ${ring ? 'course outline' : 'outline unavailable'}${banner ? `, ${banner}` : ''}`,
    );
    outline.show(ring, playable, banner, direction, changed);
    canvas.dataset['ready'] = String(ring !== null);
    plate.classList.toggle('race-training', race.group === 'tutorial');
    plate.classList.toggle('coming', !playable);
    plate.classList.toggle('bring-back', race.group === 'bring-it-back');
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
    if (race.group === 'tutorial' && handlers.tutorialNew)
      tags.append(el('span', 'training-badge', TRAINING_DISCOVERY_COPY.cardBadge));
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
    if (playable)
      links.append(button(race.group === 'tutorial' ? 'TUTORIAL' : 'PLAY', 'race-play', start));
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
      el(
        'p',
        'race-blurb',
        handlers.courses.find(
          (c) => c.id === (option?.courseId ?? race.courseId) && ownerBlurbCourseIds.includes(c.id),
        )?.labels.blurb || race.blurb,
      ),
      ...(race.dedication ? [el('p', 'race-dedication', race.dedication)] : []),
      links,
      controls,
    );
    plate.querySelector<HTMLElement>('.race-name')!.tabIndex = -1;
    announcement.textContent = `${race.name}: ${presentation.badge}`;
    const course = option?.courseId;
    if (course) {
      paintCredit(course);
      const wind = handlers.windLine?.(course);
      if (wind) plate.append(el('p', 'wind-line', wind));
      if (changed || course !== handlers.selected()) handlers.onHighlight?.(course);
    }
    help.update(course);
    previewMusic();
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
      overlayOpen() ||
      screen.classList.contains('menu-visible') ||
      screen.querySelector('[role="dialog"]') ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('input,select,textarea,[contenteditable="true"]')) return;
    if (e.key.toLowerCase() === 'r') {
      e.preventDefault();
      if (!e.repeat) chooseRandom();
      return;
    }
    const jumps: Record<string, CalendarJump> = {
      ArrowUp: 'previous',
      PageUp: 'previous',
      ArrowDown: 'next',
      PageDown: 'next',
      Home: 'first',
      End: 'last',
    };
    const jump = jumps[e.key];
    if (jump) {
      e.preventDefault();
      const race = state.visible[jumpTarget(state.visible, state.highlightedIndex, jump)];
      if (race) act({ type: 'jump', id: race.id });
      return;
    }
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
    window.removeEventListener('keydown', gesture, true);
    unsubscribeMusic?.();
    cancelRiffle();
    outline.stop();
    help.dispose();
    observer.disconnect();
  });
  queueMicrotask(() => {
    if (screen.isConnected) observer.observe(screen.parentNode!, { childList: true });
    else {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', gesture, true);
      unsubscribeMusic?.();
      cancelRiffle();
      outline.stop();
      help.dispose();
    }
  });
  for (const surface of [canvas, plate]) {
    let touch: { id: number; x: number; y: number } | null = null;
    surface.addEventListener(
      'touchstart',
      (e) => {
        const point = e.touches[0];
        const interactive =
          e.target instanceof Element && e.target.closest('button,a,input,select,summary');
        touch =
          e.touches.length === 1 && point && !interactive
            ? { id: point.identifier, x: point.clientX, y: point.clientY }
            : null;
      },
      { passive: true },
    );
    surface.addEventListener(
      'touchcancel',
      () => {
        touch = null;
      },
      { passive: true },
    );
    surface.addEventListener(
      'touchend',
      (e) => {
        const origin = touch;
        touch = null;
        if (!origin) return;
        const point = Array.from(e.changedTouches).find((p) => p.identifier === origin.id);
        if (!point) return;
        const direction = swipeDirection(point.clientX - origin.x, point.clientY - origin.y);
        if (direction) act({ type: direction });
      },
      { passive: true },
    );
  }
  mountMainMenu(
    screen,
    (keyboard) => {
      render(1, false);
      keyboardEntry = keyboard;
      if (keyboard)
        (
          plate.querySelector<HTMLElement>('.race-play') ??
          plate.querySelector<HTMLElement>('.race-name')
        )?.focus({ preventScroll: true });
    },
    handlers.onUiSound,
    cancelRiffle,
    handlers.titleEntry,
    (view) => {
      titleView = view;
      previewMusic();
    },
    handlers.trainingNew,
  );
  return screen;
}
