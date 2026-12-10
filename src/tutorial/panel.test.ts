// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createPanel, panelBox } from './panel';
import { beginLesson, LESSONS, tickLesson } from './director';
const state = beginLesson(LESSONS, 'line', {
  time: 0,
  d: 1,
  steer: 0,
  speed: 10,
  gained: false,
  attack: false,
  boosted: false,
  onWheel: true,
  legs: 0.7,
  pushing: false,
  easing: false,
  place: 2,
  s: 30,
  corner: 200,
  racing: true,
  cornerId: null,
  crashed: false,
  finished: false,
  finishTime: null,
});
it.each([
  [320, 568],
  [320, 320],
  [568, 320],
  [390, 844],
])('contains the panel inside %s × %s, above touch controls', (width, height) => {
  const b = panelBox(width, height);
  expect(b.width + 24).toBeLessThanOrEqual(width);
  expect(b.top + b.maxHeight + 100).toBeLessThanOrEqual(height);
  expect(b.maxHeight).toBeGreaterThanOrEqual(72);
});
it('offers tap and Enter, blocks repeat, isolates buttons, and disposes listeners', () => {
  const command = vi.fn();
  const quit = vi.fn();
  const panel = createPanel(command, quit, () => true);
  document.body.append(panel.root);
  panel.paint(state);
  const button = panel.root.querySelector<HTMLButtonElement>('[data-command]')!;
  button.click();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true }));
  expect(command).toHaveBeenCalledTimes(2);
  panel.paint({ ...state, phase: 'nice', progress: 1 });
  expect(button.disabled).toBe(true);
  expect(panel.root.textContent).toContain('NICE');
  panel.dispose();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(command).toHaveBeenCalledTimes(2);
});
it('ignores keys while paused and highlights the real HUD element', () => {
  const command = vi.fn();
  const hud = document.createElement('div');
  hud.className = 'hud-legs';
  document.body.append(hud);
  const panel = createPanel(
    command,
    () => undefined,
    () => false,
  );
  panel.paint({ ...state, id: 'draft', phase: 'live' });
  expect(hud.classList.contains('tutorial-highlight')).toBe(true);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(command).not.toHaveBeenCalled();
  panel.dispose();
  expect(hud.classList.contains('tutorial-highlight')).toBe(false);
});

it('shows each briefing, key glyphs, lesson count and a dimmed spotlight; Space acknowledges only cards', () => {
  const command = vi.fn();
  const panel = createPanel(
    command,
    () => undefined,
    () => true,
  );
  document.body.append(panel.root);
  panel.paint(state);
  expect(panel.root.textContent).toContain('GOT IT');
  expect(panel.root.querySelector('kbd')).not.toBeNull();
  expect(panel.root.textContent).toContain('LESSON 1 OF');
  expect(document.querySelector('.tutorial-spotlight')).not.toBeNull();
  const press = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
  window.dispatchEvent(press);
  expect(command).toHaveBeenCalledOnce();
  expect(press.defaultPrevented).toBe(true);
  panel.paint({ ...state, phase: 'live' });
  window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
  expect(command).toHaveBeenCalledOnce();
  expect(document.querySelector('.tutorial-spotlight')?.hasAttribute('hidden')).toBe(true);
  panel.dispose();
});

it('ducks once across briefing cards and restores on resume or disposal', () => {
  const held = vi.fn();
  const panel = createPanel(
    () => undefined,
    () => undefined,
    () => true,
    held,
  );
  panel.paint(state);
  panel.paint({ ...state, card: 1 });
  expect(held.mock.calls).toEqual([[true]]);
  panel.paint({ ...state, phase: 'live' });
  expect(held.mock.calls).toEqual([[true], [false]]);
  panel.paint(state);
  panel.dispose();
  expect(held.mock.calls).toEqual([[true], [false], [true], [false]]);
});
it('places a spotlight on the projected road point as well as the attack-zone indicator', () => {
  const panel = createPanel(
    () => undefined,
    () => undefined,
    () => true,
    () => undefined,
    () => ({ left: 60, top: 240, width: 120, height: 120 }),
  );
  panel.paint({ ...state, id: 'boost', card: 1 });
  expect(panel.root.querySelector('mask')?.innerHTML).toContain('cx="120"');
  panel.dispose();
});
it('spotlights the steering control on the first card, then the wheel indicator', () => {
  const steer = document.createElement('div');
  steer.className = 'wa-steer';
  document.body.append(steer);
  const panel = createPanel(
    () => undefined,
    () => undefined,
    () => true,
  );
  document.body.append(panel.root);
  panel.paint(state);
  expect(steer.classList.contains('tutorial-highlight')).toBe(true);
  panel.paint({ ...state, card: 1 });
  expect(steer.classList.contains('tutorial-highlight')).toBe(false);
  panel.dispose();
});
it('releases GOT IT focus before live Space can burn a match and blocks held-key button repeats', () => {
  const command = vi.fn();
  const panel = createPanel(
    command,
    () => undefined,
    () => true,
  );
  document.body.append(panel.root);
  panel.paint(state);
  const button = panel.root.querySelector<HTMLButtonElement>('[data-command]')!;
  button.focus();
  const repeat = new KeyboardEvent('keydown', {
    key: 'Enter',
    repeat: true,
    bubbles: true,
    cancelable: true,
  });
  button.dispatchEvent(repeat);
  expect(repeat.defaultPrevented).toBe(true);
  expect(command).not.toHaveBeenCalled();
  panel.paint({ ...state, phase: 'live' });
  expect(document.activeElement).not.toBe(button);
  panel.dispose();
});
it('uses separate keycaps, keeps the owner DRAFT tag private, and gives NICE its own treatment', () => {
  const panel = createPanel(
    () => undefined,
    () => undefined,
    () => true,
  );
  panel.paint(state);
  expect(panel.root.querySelector('header')?.textContent).not.toContain('DRAFT');
  expect(panel.root.querySelectorAll('.tutorial-glyph kbd').length).toBeGreaterThan(1);
  panel.paint({ ...state, phase: 'nice', progress: 1 });
  expect(panel.root.querySelector('[data-phase="nice"]')).not.toBeNull();
  expect(panel.root.querySelector('progress')?.value).toBe(1);
  panel.dispose();
});
it('keeps both actions outside the scrolling lesson content', () => {
  const panel = createPanel(
    () => undefined,
    () => undefined,
    () => true,
  );
  panel.paint(state);
  const body = panel.root.querySelector('.tutorial-body')!;
  expect(body).not.toBeNull();
  expect(body.querySelector('button')).toBeNull();
  expect(panel.root.querySelectorAll('.tutorial-panel > footer button')).toHaveLength(2);
  panel.dispose();
});

it.each(['live', 'demo'] as const)('uses an action-free compact objective during %s', (phase) => {
  const command = vi.fn();
  const panel = createPanel(
    command,
    () => undefined,
    () => true,
  );
  document.body.append(panel.root);
  panel.paint({ ...state, phase });
  expect(panel.root.querySelector('footer')?.hidden).toBe(true);
  expect(panel.root.querySelector('header')?.hidden).toBe(true);
  expect(panel.root.querySelector('progress')?.parentElement?.hidden).toBe(false);
  expect(
    parseFloat((panel.root.querySelector('section') as HTMLElement).style.maxHeight),
  ).toBeLessThanOrEqual(120);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(command).not.toHaveBeenCalled();
  panel.dispose();
});
it('omits the redundant acknowledgement hint and briefing meter', () => {
  const panel = createPanel(
    () => undefined,
    () => undefined,
    () => true,
  );
  panel.paint(state);
  expect(panel.root.textContent).not.toContain('ENTER / SPACE');
  expect(panel.root.querySelector('progress')?.parentElement?.hidden).toBe(true);
  panel.dispose();
});

it('uses a road-shaped spotlight on the center-line cones without highlighting the attack zone', () => {
  const road = vi.fn(() => ({ left: 140, top: 160, width: 120, height: 120 }));
  const panel = createPanel(
    () => undefined,
    () => undefined,
    () => true,
    () => undefined,
    road,
  );
  panel.paint({ ...state, id: 'center-line' });
  expect(road).toHaveBeenCalledWith('center-line');
  expect(panel.root.querySelector('mask ellipse')?.getAttribute('rx')).toBe('40');
  expect(panel.root.querySelector('mask ellipse')?.getAttribute('ry')).toBe('32');
  panel.dispose();
});

it('reveals a stuck live lesson hint only after the director timer', () => {
  const panel = createPanel(
    () => undefined,
    () => undefined,
    () => true,
  );
  const live = { ...state, phase: 'live' as const };
  const hint = panel.root.querySelector<HTMLElement>('.tutorial-hint')!;
  const delay = LESSONS[0]!.hintAfter;
  const waiting = tickLesson(LESSONS, live, { ...state.initial, time: delay - 0.01 });
  panel.paint(waiting);
  expect(hint.hidden).toBe(true);
  const stuck = tickLesson(LESSONS, waiting, { ...state.initial, time: delay });
  expect(stuck.phase).toBe('live');
  expect(stuck.hint).toBe(true);
  panel.paint(stuck);
  expect(hint.hidden).toBe(false);
  expect(hint.textContent).not.toBe('');
  panel.paint({ ...live, phase: 'demo' });
  expect(hint.hidden).toBe(true);
  panel.paint(state);
  expect(hint.hidden).toBe(true);
  panel.dispose();
});

it.each([false, true])('shows only the active input hints (touch=%s)', (touch) => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: touch && query === '(pointer: coarse)',
  }));
  const panel = createPanel(
    () => undefined,
    () => undefined,
    () => true,
  );
  panel.paint(state);
  const glyph = panel.root.querySelector('.tutorial-glyph')!;
  expect(glyph.textContent).toContain(touch ? 'SWIPE TO STEER' : '←');
  expect(glyph.textContent).not.toContain(touch ? '←' : 'SWIPE');
  expect(glyph.textContent).not.toContain('DRAG');
  panel.paint({ ...state, id: 'wind' });
  expect(glyph.textContent).toContain(touch ? 'HOLD PUSH' : '↑');
  expect(glyph.textContent).not.toContain(touch ? '↑' : 'HOLD PUSH');
  panel.dispose();
  vi.unstubAllGlobals();
});

it('prefers keyboard hints on a fine-pointer touchscreen laptop', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: fine)' }));
  Object.defineProperty(window.navigator, 'maxTouchPoints', { configurable: true, value: 1 });
  const panel = createPanel(
    () => undefined,
    () => undefined,
    () => true,
  );
  panel.paint(state);
  expect(panel.root.querySelector('.tutorial-glyph')!.textContent).toContain('←');
  expect(panel.root.querySelector('.tutorial-glyph')!.textContent).not.toContain('SWIPE');
  panel.dispose();
  Object.defineProperty(window.navigator, 'maxTouchPoints', { configurable: true, value: 0 });
  vi.unstubAllGlobals();
});
