// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { titleScreen, type ScreenHandlers } from './screens';
import { courseDefinition, PICKER_ORDER, pickerEvent, lapChoices } from '../track';
import { touchLayout } from '../input/touchLayout';

const handlers = (): ScreenHandlers => ({
  courses: PICKER_ORDER.map((id) => ({
    id,
    labels: courseDefinition(id).labels,
    event: pickerEvent(id),
    laps: lapChoices(id),
    defaultLaps: courseDefinition(id).laps,
  })),
  selected: () => 'winters',
  onStart: vi.fn(),
  onReplay: vi.fn(),
  onRegister: vi.fn(),
});
const click = (root: ParentNode, selector: string) =>
  root.querySelector<HTMLButtonElement>(selector)!.click();
function mount(touch = false, picker = false) {
  const h = handlers();
  const screen = titleScreen({ ...h, touch, titleEntry: picker ? 'picker' : 'menu' });
  document.body.append(screen);
  return { h, screen };
}
beforeEach(() => {
  localStorage.clear();
  // jsdom has no native modal implementation. Only emulate the browser API, not application behavior.
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.open = true;
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  });
});
afterEach(() => {
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it.each([false, true])(
  'opens a native modal from the title (picker=%s), focuses its heading and restores the trigger',
  (picker) => {
    const { screen } = mount(false, picker);
    click(screen, 'button.season-help');
    const dialog = screen.querySelector<HTMLDialogElement>('dialog.season-help-panel')!;
    expect(dialog.open).toBe(true);
    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(dialog.querySelector('h2'));
    expect(dialog.querySelector('.howto-body')!.lastElementChild?.className).toBe('fine');
    expect(dialog.querySelector('.fine a')?.textContent).toBe('See the real course');
    click(dialog, '.howto-close');
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(screen.querySelector('.season-help'));
    click(screen, '.season-help');
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(screen.querySelector('.season-help'));
  },
);
it('closes only when both pointer down and click land on the backdrop', () => {
  const { screen } = mount();
  click(screen, '.season-help');
  const dialog = screen.querySelector('dialog')!;
  const heading = dialog.querySelector('h2')!;
  heading.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  dialog.dispatchEvent(new MouseEvent('click', { clientX: -1, clientY: -1 }));
  expect(dialog.open).toBe(true);
  dialog.dispatchEvent(new MouseEvent('pointerdown', { clientX: -1, clientY: -1 }));
  dialog.dispatchEvent(new MouseEvent('click', { clientX: -1, clientY: -1 }));
  expect(dialog.open).toBe(false);
});
it.each([false, true])('isolates the actual menu/picker listeners (picker=%s)', (picker) => {
  const { screen, h } = mount(false, picker);
  click(screen, '.season-help');
  const before = screen.querySelector('.race-name')!.textContent;
  for (const key of [
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'r',
    ' ',
    'Enter',
    'Escape',
  ])
    screen
      .querySelector('dialog h2')!
      .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  expect(h.onStart).not.toHaveBeenCalled();
  expect(screen.classList.contains('menu-visible')).toBe(!picker);
  expect(screen.querySelector('.race-name')!.textContent).toBe(before);
});
it('draws keyboard alternatives, five inventory pips with three lit, and course-aware pad/reward marks', () => {
  const { screen } = mount(false, true);
  expect([...screen.querySelectorAll('kbd')].map((n) => n.textContent)).toEqual([
    'W',
    '↑',
    'A',
    '←',
    'S',
    '↓',
    'D',
    '→',
    'Space',
    'Shift',
    'C',
    'M',
    'Esc',
    'P',
  ]);
  expect(screen.querySelector('.keys, ul.howto')).toBeNull();
  expect(screen.querySelectorAll('.howto-boost .hud-pips u')).toHaveLength(5);
  expect(screen.querySelectorAll('.howto-boost .hud-pips .lit')).toHaveLength(3);
  expect(screen.querySelector('.howto-pad')).not.toBeNull();
  expect(screen.querySelector('.howto-boost .hud-stack')?.textContent).toBe('×3');
  expect(screen.querySelector('.howto-pad .hud-boostleft.burning')).not.toBeNull();
  for (const picture of screen.querySelectorAll('.howto-picture')) {
    expect(picture.getAttribute('role')).toBe('img');
    expect(picture.getAttribute('aria-label')).toBeTruthy();
  }
  click(screen, '[data-variant="cantelow"]');
  expect(screen.querySelector('.howto-pad')).toBeNull();
  expect(screen.querySelector('.howto-rewards .wr-prime')).toBeNull();
});
it.each([
  [390, 844, 'right', 'drag'],
  [390, 844, 'left', 'drag'],
  [390, 844, 'right', 'buttons'],
  [390, 844, 'left', 'buttons'],
  [844, 390, 'right', 'drag'],
  [844, 390, 'left', 'drag'],
  [844, 390, 'right', 'buttons'],
  [844, 390, 'left', 'buttons'],
] as const)(
  'derives touch regions at %sx%s, %s hand, %s steering',
  (width, height, hand, steer) => {
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', height);
    history.replaceState(null, '', `/?hand=${hand}&steer=${steer}`);
    const { screen } = mount(true);
    click(screen, '.season-help');
    expect(screen.querySelector('kbd')).toBeNull();
    const layout = touchLayout(width, height, { top: 0, right: 0, bottom: 0, left: 0 }, hand);
    for (const region of ['steer', 'push', 'ease', 'action'] as const) {
      const node = screen.querySelector<HTMLElement>(`[data-region="${region}"]`)!;
      expect(parseFloat(node.style.left)).toBeCloseTo((layout[region].l / width) * 100);
      expect(parseFloat(node.style.top)).toBeCloseTo((layout[region].t / height) * 100);
      expect(parseFloat(node.style.width)).toBeCloseTo(
        ((layout[region].r - layout[region].l) / width) * 100,
      );
      expect(parseFloat(node.style.height)).toBeCloseTo(
        ((layout[region].b - layout[region].t) / height) * 100,
      );
    }
    expect(screen.querySelector('.howto-touch')!.textContent).toContain(
      steer === 'buttons' ? 'Hold Steer' : 'Drag to steer',
    );
    vi.unstubAllGlobals();
  },
);
