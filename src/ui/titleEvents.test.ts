// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PICKER_ORDER, courseDefinition, lapChoices, pickerEvent } from '../track';
import type { CourseId } from '../track/course';
import { titleScreen as mainTitleScreen, type ScreenHandlers } from './screens';
const titleScreen = (handlers: ScreenHandlers): HTMLElement => {
  const screen = mainTitleScreen(handlers);
  screen.querySelector<HTMLButtonElement>('[data-menu-id="single-race"]')?.click();
  return screen;
};
import { nextScreen } from '../app/screenFlow';
import { trackKeys, PRESS_SETTLE_MS } from './pressGate';

const game = (picked: CourseId = 'winters'): ScreenHandlers => ({
  courses: PICKER_ORDER.map((id) => ({
    id,
    labels: courseDefinition(id).labels,
    event: pickerEvent(id),
    laps: lapChoices(id),
    defaultLaps: courseDefinition(id).laps,
  })),
  selected: () => picked,
  laps: () => 1,
  lapsChosen: () => false,
  onLaps: vi.fn(),
  onHighlight: vi.fn(),
  onStart: vi.fn(),
  onReplay: vi.fn(),
  onRegister: vi.fn(),
});
const click = (s: HTMLElement, selector: string) =>
  s.querySelector<HTMLButtonElement>(selector)!.click();
const jump = (s: HTMLElement, id: string) => click(s, `[data-race="${id}"]`);
const name = (s: HTMLElement) => s.querySelector('.race-name')?.textContent;
let untrack: () => void;
beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  untrack = trackKeys(window);
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllEnvs();
  history.replaceState(null, '', '/');
  untrack();
  vi.useRealTimers();
});
it('opens on Winters, with the exact frame, 37 jump targets and accessible outline', () => {
  const s = titleScreen(game());
  expect(name(s)).toBe('Winters Road Race');
  expect(s.querySelector('h1')?.textContent).toBe('NORCAL ROAD RACING: THE GAME');
  expect(s.textContent).toContain(
    'Presented by Dolce Vita Racing, promoters of the Winters Road Race',
  );
  expect(s.querySelectorAll('[data-race]')).toHaveLength(37);
  expect(s.querySelector('canvas')?.getAttribute('aria-label')).toContain('Winters Road Race');
  expect(s.querySelector('.race-date')?.textContent).toBe('SUN AUG 22 · 2027');
  expect(s.querySelector('.race-count')?.textContent).toBe('24 / 37');
  expect(s.querySelector('.desktop-burst')?.textContent).toBe('TRY ON DESKTOP');
});
it('navigates by arrows and ticks without starting; unbuilt races keep the backdrop', () => {
  const h = game(),
    s = titleScreen(h);
  document.body.append(s);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  expect(name(s)).toBe('Sand City Criterium');
  expect(s.querySelector('.race-play')).toBeNull();
  expect(s.textContent).toContain('COURSE COMING');
  expect(h.onHighlight).not.toHaveBeenCalled();
  jump(s, 'berkeley-hills-road-race');
  expect(s.querySelector('.race-play')).not.toBeNull();
  expect(h.onHighlight).toHaveBeenLastCalledWith('berkeley');
  expect(h.onStart).not.toHaveBeenCalled();
  click(s, '[aria-label="Previous race"]');
  expect(name(s)).toBe('Copperopolis');
});
it('starts through existing handlers with Berkeley defaults and Cantelow, and keeps variants and laps', () => {
  const h = game(),
    s = titleScreen(h);
  jump(s, 'berkeley-hills-road-race');
  click(s, '.race-play');
  expect(h.onLaps).toHaveBeenLastCalledWith(2);
  expect(h.onStart).toHaveBeenLastCalledWith('berkeley');
  jump(s, 'winters-road-race');
  click(s, '[data-variant="cantelow"]');
  expect(s.querySelectorAll('.lap-choice')).toHaveLength(0);
  click(s, '.race-play');
  expect(h.onStart).toHaveBeenLastCalledWith('slice');
  const again = titleScreen(game());
  expect(again.querySelector('[data-variant="cantelow"]')?.getAttribute('aria-pressed')).toBe(
    'true',
  );
});
it('renders only supplied race links and no dates for bring-it-back, with a mystery silhouette', async () => {
  const s = titleScreen(game());
  expect(s.querySelector('.race-register')).toBeNull();
  jump(s, 'berkeley-hills-road-race');
  for (const a of s.querySelectorAll<HTMLAnchorElement>('.race-links a')) {
    expect(a.target).toBe('_blank');
    expect(a.rel).toBe('noopener');
  }
  expect(s.querySelector('.race-register')?.getAttribute('href')).toBe(
    'https://www.bikereg.com/berkeley',
  );
  jump(s, 'mount-hamilton-classic');
  expect(s.textContent).toContain('POINT TO POINT');
  expect(s.textContent).toContain('BRING IT BACK');
  expect(s.querySelector('.race-date')?.textContent).toBe('');
  document.body.append(s);
  jump(s, 'tour-de-nez');
  await vi.waitFor(() =>
    expect(s.querySelector('canvas')?.getAttribute('aria-label')).toContain(
      'Tour de Nez: course outline',
    ),
  );
});
it('guards keyboard starts and never plays coming races or hijacks links', () => {
  const h = game(),
    s = titleScreen(h);
  document.body.append(s);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(h.onStart).not.toHaveBeenCalled();
  vi.advanceTimersByTime(PRESS_SETTLE_MS);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true }));
  expect(h.onStart).not.toHaveBeenCalled();
  s.querySelector('a')!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
  );
  expect(h.onStart).not.toHaveBeenCalled();
  vi.advanceTimersByTime(PRESS_SETTLE_MS);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(h.onStart).toHaveBeenCalledOnce();
  jump(s, 'tour-de-nez');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(h.onStart).toHaveBeenCalledOnce();
});
it('honors explicit course URLs over a saved unbuilt race', () => {
  const s = titleScreen(game());
  jump(s, 'tour-de-nez');
  history.replaceState(null, '', '?course=berkeley&flyby');
  expect(name(titleScreen(game('berkeley')))).toBe('Berkeley Hills');
  history.replaceState(null, '', '/');
});

it('keeps the selected tick inside its scrollable strip', () => {
  const s = titleScreen(game());
  document.body.append(s);
  const ticks = s.querySelector<HTMLElement>('.race-ticks')!;
  const tick = s.querySelector<HTMLElement>('[data-race="berkeley-hills-road-race"]')!;
  Object.defineProperty(ticks, 'clientWidth', { value: 320 });
  Object.defineProperty(tick, 'offsetLeft', { value: 1000 });
  Object.defineProperty(tick, 'offsetWidth', { value: 44 });
  jump(s, 'berkeley-hills-road-race');
  expect(ticks.scrollLeft).toBe(862);
});

it('keeps PLAY immediately after the race description and secondary help in a dialog', () => {
  const s = titleScreen(game());
  expect(s.querySelector('.race-blurb')?.nextElementSibling?.className).toBe('race-links');
  expect(s.querySelector('.season-help-panel .fine')).not.toBeNull();
  expect(s.querySelector('.title-extras a.btn.link')?.textContent).toBe(
    'Register: Winters Road Race',
  );
});

it('keeps keyboard focus on a changed variant or lap control', () => {
  const s = titleScreen(game());
  document.body.append(s);
  const variant = s.querySelector<HTMLButtonElement>('[data-variant="cantelow"]')!;
  variant.focus();
  variant.click();
  expect(document.activeElement?.getAttribute('data-variant')).toBe('cantelow');
  click(s, '[data-variant="full-lap"]');
  const lap = s.querySelector<HTMLButtonElement>('[aria-label="3 laps"]')!;
  lap.focus();
  lap.click();
  expect(document.activeElement?.getAttribute('aria-label')).toBe('3 laps');
  expect(document.activeElement?.getAttribute('aria-pressed')).toBe('true');
});

it('ignores invalid or production-disabled course overrides', () => {
  const s = titleScreen(game());
  jump(s, 'tour-de-nez');
  vi.stubEnv('DEV', false);
  for (const query of ['?course=bogus&probe', '?course=berkeley']) {
    history.replaceState(null, '', query);
    expect(name(titleScreen(game()))).toBe('Tour de Nez');
  }
  vi.unstubAllEnvs();
  history.replaceState(null, '', '/');
});
it('honors an explicit lap URL over a saved lap choice', () => {
  const s = titleScreen(game());
  click(s, '[aria-label="1 lap"]');
  history.replaceState(null, '', '?laps=3');
  const h = game();
  const next = titleScreen(h);
  click(next, '.race-play');
  expect(h.onLaps).toHaveBeenLastCalledWith(3);
  history.replaceState(null, '', '/');
});

it('keeps Sponsors and Feedback in the footer flow with Register', () => {
  const s = titleScreen({ ...game(), onFeedback: vi.fn() });
  expect(s.querySelector('.season-footer .club-sponsors-btn')).not.toBeNull();
  expect(s.querySelector('.season-footer .feedback-btn')).not.toBeNull();
});
it('renders revival banners and non-loop tags from the presentation model', () => {
  const s = titleScreen(game());
  jump(s, 'san-francisco-grand-prix');
  expect(s.querySelector('canvas')?.getAttribute('aria-label')).toContain('BRING IT BACK');
  expect(s.querySelector('.race-place')?.textContent).toBe('San Francisco');
  for (const id of [
    'cantua-creek-road-race',
    'copper-valley-circuit-race',
    'mount-hamilton-classic',
    'pine-flat-road-race',
  ]) {
    jump(s, id);
    expect(s.querySelectorAll('.race-tag')).toHaveLength(2);
  }
});

it('shows Pescadero as playable and starts its two-lap race', () => {
  const h = game();
  const s = titleScreen(h);
  jump(s, 'pescadero-coastal-classic');
  expect(s.querySelector('.race-badge')?.textContent).toBe('PLAYABLE');
  click(s, '.race-play');
  expect(h.onStart).toHaveBeenCalledWith('pescadero');
  expect(h.onLaps).toHaveBeenCalledWith(2);
});
it('uses course rules to hide lap choices and ignore digits for point-to-point races', () => {
  const h = game();
  h.courses = h.courses.map((c) => ({ ...c, shape: 'point-to-point' }));
  const s = titleScreen(h);
  document.body.append(s);
  expect(s.querySelectorAll('.lap-choice')).toHaveLength(0);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: '3' }));
  click(s, '.race-play');
  expect(h.onLaps).toHaveBeenCalledWith(1);
});

it('opens on the menu, supports keyboard selection and preserves the picker on back', () => {
  const h = game();
  const s = mainTitleScreen(h);
  document.body.append(s);
  expect(s.classList.contains('menu-visible')).toBe(true);
  const key = (key: string) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
  key('ArrowUp');
  expect(s.querySelector('[data-menu-id="bike-shop"]')?.getAttribute('aria-current')).toBe('true');
  key(' ');
  expect(s.querySelector('.menu-status')?.textContent).toBe('Coming soon');
  expect(h.onStart).not.toHaveBeenCalled();
  key('s');
  key('Enter');
  expect(s.classList.contains('menu-visible')).toBe(false);
  jump(s, 'pescadero-coastal-classic');
  key('Escape');
  expect(s.classList.contains('menu-visible')).toBe(true);
  key('Enter');
  expect(name(s)).toBe('Pescadero');
  key('Enter');
  expect(h.onStart).toHaveBeenCalledWith('pescadero');
  click(s, '.race-menu');
  expect(s.classList.contains('menu-visible')).toBe(true);
});
it('does not consume footer, dialog, modified or repeated keys on the menu', () => {
  const h = game();
  const s = mainTitleScreen(h);
  document.body.append(s);
  s.querySelector('a')!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
  );
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }));
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true }));
  expect(s.classList.contains('menu-visible')).toBe(true);
  expect(h.onStart).not.toHaveBeenCalled();
});
it('restores menu focus, keeps coming-soon clicks harmless and remembers the picker without storage', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('Unavailable');
  });
  const h = game();
  const s = mainTitleScreen(h);
  document.body.append(s);
  click(s, '[data-menu-id="campaign"]');
  expect(s.querySelector('.menu-status')?.textContent).toBe('Coming soon');
  expect(s.classList.contains('menu-visible')).toBe(true);
  click(s, '[data-menu-id="single-race"]');
  jump(s, 'berkeley-hills-road-race');
  click(s, '.race-menu');
  expect(document.activeElement?.getAttribute('data-menu-id')).toBe('single-race');
  click(s, '[data-menu-id="single-race"]');
  expect(name(s)).toBe('Berkeley Hills');
  expect(h.onStart).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});
it('never restores multiple laps for a point-to-point course', () => {
  const h = game();
  h.courses = h.courses.map((c) => ({ ...c, shape: 'point-to-point' }));
  h.laps = () => 3;
  h.lapsChosen = () => true;
  const s = titleScreen(h);
  click(s, '.race-play');
  expect(h.onLaps).toHaveBeenCalledWith(1);
});

it('labels month starts and dates and supports group and endpoint keys', () => {
  const s = titleScreen(game());
  document.body.append(s);
  expect([...s.querySelectorAll('.race-month')].map((n) => n.textContent)).toContain(
    'BRING IT BACK',
  );
  expect(s.querySelector('[data-race="winters-road-race"]')?.getAttribute('aria-label')).toContain(
    'AUG 22',
  );
  expect(s.querySelector('.race-key-hint')?.textContent).toBe(
    '← → RACE   ↑ ↓ MONTH   R RANDOM   ENTER PLAY   ESC MENU',
  );
  const key = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key }));
  key('Home');
  expect(name(s)).toBe('Early Birds');
  key('PageDown');
  expect(s.querySelector('[aria-current="true"][data-race]')?.getAttribute('data-race')).toBe(
    'cal-aggie-criterium',
  );
  key('End');
  expect(s.querySelector('[aria-current="true"][data-race]')?.getAttribute('data-race')).toBe(
    'watsonville-criterium',
  );
  key('ArrowUp');
  expect(s.querySelector('.race-month')).not.toBeNull();
});
it('plays menu and picker feedback only for interactions, not paint or duplicate focus', () => {
  const sound = vi.fn();
  const s = mainTitleScreen({ ...game(), onUiSound: sound });
  document.body.append(s);
  expect(sound).not.toHaveBeenCalled();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
  expect(sound.mock.calls).toEqual([['uiTap']]);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(sound).toHaveBeenLastCalledWith('uiNope');
  click(s, '[data-menu-id="single-race"]');
  expect(sound).toHaveBeenLastCalledWith('uiConfirm');
  click(s, '[aria-label="Next race"]');
  expect(sound).toHaveBeenLastCalledWith('uiTap');
  jump(s, 'winters-road-race');
  click(s, '.race-play');
  expect(sound).toHaveBeenLastCalledWith('uiConfirm');
});
it('riffles with ticks for 900ms, lands with confirmation and cancels on manual navigation or menu', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const sound = vi.fn();
  const s = titleScreen({ ...game(), onUiSound: sound });
  document.body.append(s);
  await Promise.resolve();
  sound.mockClear();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' }));
  expect(name(s)).toBe('Winters Road Race');
  vi.advanceTimersByTime(900);
  expect(name(s)).toBe('Berkeley Hills');
  expect(sound.mock.calls.filter((c) => c[0] === 'uiTap')).toHaveLength(6);
  expect(sound).toHaveBeenLastCalledWith('uiRandom');
  click(s, '.race-random');
  click(s, '[aria-label="Next race"]');
  const manual = name(s);
  vi.advanceTimersByTime(1000);
  expect(name(s)).toBe(manual);
  click(s, '.race-random');
  click(s, '.race-menu');
  const back = name(s);
  vi.advanceTimersByTime(1000);
  expect(name(s)).toBe(back);
  click(s, '[data-menu-id="single-race"]');
  click(s, '.race-random');
  s.remove();
  await Promise.resolve();
  const removed = name(s);
  vi.advanceTimersByTime(1000);
  expect(name(s)).toBe(removed);
  vi.restoreAllMocks();
});
it('jumps immediately with reduced motion', () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const s = titleScreen(game());
  document.body.append(s);
  click(s, '.race-random');
  expect(name(s)).toBe('Berkeley Hills');
  vi.advanceTimersByTime(1000);
  expect(name(s)).toBe('Berkeley Hills');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it('swipes the card and outline without taking vertical scrolling or button taps', () => {
  const s = titleScreen(game());
  document.body.append(s);
  const swipe = (selector: string, dx: number, dy: number) => {
    const target = s.querySelector(selector)!;
    const send = (type: string, x: number, y: number) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(e, type === 'touchend' ? 'changedTouches' : 'touches', {
        value: [{ identifier: 1, clientX: x, clientY: y }],
      });
      target.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
    };
    send('touchstart', 100, 100);
    send('touchend', 100 + dx, 100 + dy);
  };
  swipe('.race-plate', -39, 0);
  expect(name(s)).toBe('Winters Road Race');
  swipe('.race-plate', -50, 80);
  expect(name(s)).toBe('Winters Road Race');
  swipe('.race-play', -80, 0);
  expect(name(s)).toBe('Winters Road Race');
  swipe('.race-outline', -40, 0);
  expect(name(s)).toBe('Sand City Criterium');
  swipe('.race-plate', 40, 0);
  expect(name(s)).toBe('Winters Road Race');
});

it('lets Escape reach picker and sponsors through the real pause capture listener', async () => {
  const { listenForPause } = await import('../app/pageEvents');
  let state: import('../app/screenFlow').ScreenState = 'title';
  const pause = vi.fn(() => {
    state = nextScreen(state, state === 'racing' ? 'pause' : 'resume');
  });
  const stop = listenForPause(window, () => state, pause);
  const s = mainTitleScreen(game());
  document.body.append(s);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(document.activeElement).toBe(s.querySelector('.race-play'));
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(s.classList.contains('menu-visible')).toBe(true);
  click(s, '.club-sponsors-btn');
  document.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
  );
  expect(s.querySelector('[role="dialog"]')).toBeNull();
  expect(pause).not.toHaveBeenCalled();
  state = 'racing';
  for (const key of ['p', 'Escape']) {
    state = 'racing';
    const event = new KeyboardEvent('keydown', { key, cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(state).toBe('paused');
  }
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(state).toBe('racing');
  expect(pause).toHaveBeenCalledTimes(3);
  stop();
});
it('keeps focus on PLAY across playable races and falls back to an announced heading', async () => {
  const s = mainTitleScreen({ ...game(), titleEntry: 'picker' });
  document.body.append(s);
  await Promise.resolve();
  expect(document.activeElement).toBe(s.querySelector('.race-play'));
  jump(s, 'berkeley-hills-road-race');
  expect(document.activeElement).toBe(s.querySelector('.race-play'));
  jump(s, 'copperopolis-road-race');
  expect(document.activeElement).toBe(s.querySelector('.race-name'));
  expect(s.querySelector('.race-announcement')?.textContent).toContain(name(s));
  expect(s.querySelector('.race-announcement')?.textContent).toContain('COURSE COMING');
});
it('shows keyboard help only without touch and opens sponsors from the plate', () => {
  const s = mainTitleScreen(game());
  document.body.append(s);
  expect(s.querySelectorAll('.howto-keyboard kbd')).toHaveLength(14);
  expect(mainTitleScreen({ ...game(), touch: true }).querySelector('.howto-keyboard')).toBeNull();
  const rail = s.querySelector<HTMLButtonElement>('button.sponsor-rail')!;
  expect(rail.getAttribute('aria-haspopup')).toBe('dialog');
  rail.click();
  expect(s.classList.contains('sponsors-open')).toBe(true);
  click(s, '.club-sponsors-close');
  expect(document.activeElement).toBe(rail);
  expect(s.classList.contains('sponsors-open')).toBe(false);
});

it('preserves the equivalent race link when keyboard navigation replaces its plate', () => {
  const s = titleScreen(game());
  document.body.append(s);
  jump(s, 'berkeley-hills-road-race');
  s.querySelector<HTMLElement>('.race-info')!.focus();
  jump(s, 'copperopolis-road-race');
  expect(document.activeElement).toBe(s.querySelector('.race-info'));
});
it('returns to the ridden variant and laps even with a different remembered race or URL', async () => {
  const old = titleScreen(game());
  jump(old, 'tour-de-nez');
  history.replaceState(null, '', '?probe&course=berkeley&laps=1');
  const s = mainTitleScreen({
    ...game(),
    titleEntry: 'picker',
    laps: () => 3,
    lapsChosen: () => true,
  });
  document.body.append(s);
  await Promise.resolve();
  expect(name(s)).toBe('Winters Road Race');
  expect(s.querySelector('[aria-label="3 laps"]')?.getAttribute('aria-pressed')).toBe('true');
  expect(document.activeElement).toBe(s.querySelector('.race-play'));
  const variant = mainTitleScreen({ ...game('slice'), titleEntry: 'picker' });
  expect(variant.querySelector('[data-variant="cantelow"]')?.getAttribute('aria-pressed')).toBe(
    'true',
  );
});
it('uses option blips for variant/lap changes and a back blip for MENU', () => {
  const onUiSound = vi.fn();
  const s = titleScreen({ ...game(), onUiSound });
  document.body.append(s);
  onUiSound.mockClear();
  click(s, '[aria-label="3 laps"]');
  expect(onUiSound).toHaveBeenLastCalledWith('uiOption');
  click(s, '[data-variant="cantelow"]');
  expect(onUiSound).toHaveBeenLastCalledWith('uiOption');
  click(s, '.race-menu');
  expect(onUiSound).toHaveBeenLastCalledWith('uiBack');
});

it('wires first title gestures, course previews, the shared music switch, and race handoff', async () => {
  const h = game();
  let off = false;
  const listeners = new Set<() => void>();
  const music = {
    select: vi.fn(),
    gesture: vi.fn(),
    leave: vi.fn(),
    suspend: vi.fn(),
    choice: {
      off: () => off,
      toggle: () => {
        off = !off;
        listeners.forEach((fn) => fn());
      },
      onChange: (fn: () => void) => {
        listeners.add(fn);
        return () => {
          listeners.delete(fn);
        };
      },
    },
  };
  h.titleMusic = music;
  const s = mainTitleScreen(h);
  document.body.append(s);
  expect(music.select).toHaveBeenLastCalledWith('menu', 'a');
  s.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  expect(music.gesture).toHaveBeenCalledOnce();
  const toggle = s.querySelector<HTMLButtonElement>('.title-music')!;
  expect(toggle.getAttribute('aria-pressed')).toBe('true');
  toggle.click();
  expect(off).toBe(true);
  expect(toggle.getAttribute('aria-pressed')).toBe('false');
  click(s, '[data-menu-id="single-race"]');
  jump(s, 'berkeley-hills-road-race');
  expect(music.select).toHaveBeenLastCalledWith('picker', 'b');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  expect(music.select).toHaveBeenLastCalledWith('picker', undefined);
  jump(s, 'pescadero-coastal-classic');
  expect(s.querySelector('.race-blurb')?.textContent).toBe(
    'Come for the eye bleeding climb, stay for the garlic bread.',
  );
  click(s, '.race-play');
  expect(music.leave).toHaveBeenCalledOnce();
});

it('assembled title and capture listeners isolate Sponsors, then restore navigation and focus', async () => {
  const { listenForGlobalShortcuts } = await import('./globalShortcuts');
  const h = game(),
    s = titleScreen(h);
  document.body.append(s);
  const mute = vi.fn(),
    wake = vi.fn(),
    pause = vi.fn();
  const stop = listenForGlobalShortcuts(
    window,
    () => 'title',
    pause,
    mute,
    wake,
    () => false,
  );
  try {
    const before = name(s);
    click(s, '.club-sponsors-btn');
    const panel = s.querySelector<HTMLElement>('[role="dialog"]')!;
    for (const key of ['m', 'p', 'ArrowRight', 'r', 'Enter', ' '])
      panel.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    expect(mute).not.toHaveBeenCalled();
    expect(wake).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
    expect(name(s)).toBe(before);
    expect(h.onStart).not.toHaveBeenCalled();
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).toBe(s.querySelector('.club-sponsors-btn'));
    expect(s.classList.contains('menu-visible')).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(name(s)).not.toBe(before);
  } finally {
    stop();
  }
});

it('keeps the placeholder blurb for unapproved course variants', () => {
  const s = titleScreen(game());
  click(s, '[data-variant="cantelow"]');
  expect(s.querySelector('.race-blurb')?.textContent).toBe(
    'Orchards, heat and the Cantelow climb.',
  );
});

it('shows the approved dedication below the calendar blurb and clears it on navigation', async () => {
  const { default: compiled } = await import('../../courses-src/regalado/out/game.json');
  const s = titleScreen(game());
  jump(s, 'regalado-road-race');
  expect(s.querySelector('.race-dedication')?.textContent).toBe(compiled.card.dedication);
  expect(s.querySelector('.race-blurb')?.nextElementSibling?.className).toBe('race-dedication');
  jump(s, 'winters-road-race');
  expect(s.querySelector('.race-dedication')).toBeNull();
});

it('puts training first in the picker, with one tutorial action and draft discovery badges', () => {
  const h = { ...game(), onTutorial: vi.fn(), tutorialNew: true, trainingNew: true };
  const s = mainTitleScreen(h);
  document.body.append(s);
  expect(s.querySelector('[data-menu-id="tutorial"]')).toBeNull();
  expect(s.querySelector('.main-menu-item')?.getAttribute('data-menu-id')).toBe('single-race');
  expect(s.querySelector('.menu-new')?.textContent).toBe('NEW: TRAINING');
  click(s, '[data-menu-id="single-race"]');
  expect(name(s)).toBe('Early Birds');
  expect(s.querySelectorAll('[data-race="early-birds"]')).toHaveLength(1);
  expect(s.querySelector('.race-training .training-badge')?.textContent).toBe('START HERE');
  click(s, '.race-play');
  expect(h.onTutorial).toHaveBeenCalledOnce();
  expect(h.onStart).not.toHaveBeenCalled();
  expect(h.onLaps).not.toHaveBeenCalled();
});
it('keeps returning focus and removes only the progress badge after training', () => {
  const s = titleScreen({ ...game(), tutorialNew: false, trainingNew: false });
  expect(name(s)).toBe('Winters Road Race');
  expect(s.querySelector('.menu-new')).toBeNull();
  jump(s, 'early-birds');
  expect(s.querySelector('.race-training')).not.toBeNull();
  expect(s.querySelector('.training-badge')).toBeNull();
});
it('opens training with keyboard focus through Single Race and retains navigation on return', () => {
  const h = { ...game(), onTutorial: vi.fn(), trainingNew: true, tutorialNew: true };
  const s = mainTitleScreen(h);
  document.body.append(s);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
  expect(document.activeElement).toBe(s.querySelector('.race-play'));
  expect(name(s)).toBe('Early Birds');
  expect(h.onTutorial).not.toHaveBeenCalled();
  jump(s, 'winters-road-race');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  click(s, '[data-menu-id="single-race"]');
  expect(name(s)).toBe('Winters Road Race');
});

it('defers a non-menu course outline until the picker opens', async () => {
  vi.resetModules();
  const { titleScreen: freshTitle } = await import('./screens');
  const { pickerRings } = await import('../courseRing/lazyRings');
  const load = vi.spyOn(pickerRings, 'load');
  const s = freshTitle({ ...game(), trainingNew: true });
  document.body.append(s);
  expect(load).not.toHaveBeenCalled();
  click(s, '[data-menu-id="single-race"]');
  expect(load).toHaveBeenCalledWith('early-birds');
  expect(s.querySelector('canvas')?.dataset['ready']).toBe('false');
  const play = s.querySelector<HTMLButtonElement>('.race-play')!;
  play.focus();
  await vi.waitFor(() =>
    expect(s.querySelector('canvas')?.getAttribute('aria-label')).toContain('course outline'),
  );
  expect(s.querySelector('canvas')?.dataset['ready']).toBe('true');
  expect(s.querySelector('.race-play')).toBe(play);
  expect(document.activeElement).toBe(play);
  load.mockRestore();
});
