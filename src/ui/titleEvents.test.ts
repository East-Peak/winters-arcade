// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PICKER_ORDER, courseDefinition, lapChoices, pickerEvent } from '../track';
import type { CourseId } from '../track/course';
import { titleScreen, type ScreenHandlers } from './screens';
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
    'Presented by Dolce Vita Cycling, promoters of the Winters Road Race',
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
it('renders only supplied race links and no dates for bring-it-back, with a mystery silhouette', () => {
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
  jump(s, 'tour-de-nez');
  expect(s.querySelector('canvas')?.getAttribute('aria-label')).toContain('outline unavailable');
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

it('keeps PLAY immediately after the race description and secondary help in a disclosure', () => {
  const s = titleScreen(game());
  expect(s.querySelector('.race-blurb')?.nextElementSibling?.className).toBe('race-links');
  expect(s.querySelector('.season-help .fine')).not.toBeNull();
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
