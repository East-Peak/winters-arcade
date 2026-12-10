// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
const preview = vi.hoisted(() => ({ update: vi.fn(), dispose: vi.fn(), view: vi.fn() }));
vi.mock('../render/racerPreview', () => ({ createRacerPreview: vi.fn(() => preview) }));
import { createRacerPreview } from '../render/racerPreview';
import { kitAccent } from '../render/riderRound';
import { openRacerScreen } from './racerScreen';
import { mountMainMenu } from './mainMenu';
import { chooseRacer, DEFAULT_RACER, RACER_KEY } from '../render/playerAppearance';
afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  vi.clearAllMocks();
});
const key = (node: Element, k: string) =>
  node.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
it('opens from RACER, cycles by keyboard and touch, saves and returns focus without opening a race', () => {
  const host = document.createElement('div');
  host.innerHTML =
    '<div class="season-card"><div class="race-stage"></div><div class="race-navigation"></div></div>';
  document.body.append(host);
  const start = vi.fn();
  mountMainMenu(host, start);
  const button = host.querySelector<HTMLButtonElement>('[data-menu-id="racer"]')!;
  expect(button).not.toBeNull();
  button.click();
  const panel = host.querySelector<HTMLElement>('[role="dialog"]')!;
  expect(panel).not.toBeNull();
  expect(panel.textContent).toContain('Winters: Dolce Vita Racing kit');
  const first = panel.querySelector<HTMLElement>('[data-row="skin"]')!;
  const before = first.textContent;
  key(first, 'ArrowRight');
  expect(first.textContent).not.toBe(before);
  key(first, 'ArrowLeft');
  expect(first.textContent).toBe(before);
  key(first, 'ArrowDown');
  expect(document.activeElement?.getAttribute('data-row')).toBe('hair');
  panel.querySelector<HTMLButtonElement>('[aria-label="Next Hair"]')!.click();
  expect(preview.update).toHaveBeenCalled();
  key(panel, 'Enter');
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  expect(document.activeElement).toBe(button);
  expect(start).not.toHaveBeenCalled();
  expect(preview.dispose).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem(RACER_KEY)).not.toBeNull();
});
it('supports randomize, camera toggle, focus trapping, Escape and teardown on parent removal', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  openRacerScreen(host, vi.fn());
  const panel = host.querySelector<HTMLElement>('[role="dialog"]')!;
  panel.querySelector<HTMLButtonElement>('[data-action="randomize"]')!.click();
  expect(preview.update).toHaveBeenCalledTimes(2);
  panel.querySelector<HTMLButtonElement>('[data-action="view"]')!.click();
  expect(preview.view).toHaveBeenCalledWith('rear');
  const done = panel.querySelector<HTMLButtonElement>('[data-action="done"]')!;
  done.focus();
  key(done, 'Tab');
  expect(panel.contains(document.activeElement)).toBe(true);
  key(panel, 'Escape');
  expect(preview.dispose).toHaveBeenCalledTimes(1);
  openRacerScreen(host, vi.fn());
  host.remove();
  await Promise.resolve();
  expect(preview.dispose).toHaveBeenCalledTimes(2);
});

it('keeps the preview failure visible while choices remain usable', () => {
  vi.mocked(createRacerPreview).mockImplementationOnce(() => {
    throw Error('No WebGL');
  });
  const host = document.createElement('div');
  document.body.append(host);
  openRacerScreen(host, vi.fn());
  expect(host.querySelector('.racer-status')?.textContent).toContain('Preview unavailable');
  host.querySelector<HTMLButtonElement>('[aria-label="Next Skin"]')!.click();
  expect(host.querySelector('.racer-status')?.textContent).toContain('Preview unavailable');
  host.querySelector<HTMLButtonElement>('[data-action="done"]')!.click();
});

it('groups rows, names facial hair plainly, and keeps actions beside the preview', () => {
  chooseRacer({ ...DEFAULT_RACER, facialHair: 'none' });
  const host = document.createElement('div');
  document.body.append(host);
  const close = openRacerScreen(host, vi.fn());
  expect([...host.querySelectorAll('.racer-group h3')].map((n) => n.textContent)).toEqual([
    'Rider',
    'Gear',
    'Kit',
  ]);
  expect([...host.querySelectorAll('[data-row]')].map((n) => n.getAttribute('data-row'))).toEqual([
    'skin',
    'hair',
    'hairShape',
    'facialHair',
    'helmet',
    'glasses',
    'frame',
    'lens',
    'sock',
    'shoe',
    'jersey',
    'shorts',
  ]);
  expect(host.querySelector('.racer-preview-column [data-action="done"]')).not.toBeNull();
  const facial = host.querySelector('[data-row="facialHair"]')!;
  const next = facial.querySelector<HTMLButtonElement>('[aria-label="Next Facial hair"]')!;
  for (const label of ['None', 'Mustache', 'Handlebar', 'Stubble', 'Beard']) {
    expect(facial.querySelector('.racer-value')?.textContent).toBe(label);
    next.click();
  }
  const view = host.querySelector<HTMLButtonElement>('[data-action="view"]')!;
  view.click();
  expect(view.textContent).toBe('VIEW: RACE VIEW');
  view.click();
  expect(view.textContent).toBe('VIEW: FRONT');
  close();
});
it('shows matching color swatches and disables glasses colors for mouse and keyboard when absent', () => {
  chooseRacer({ ...DEFAULT_RACER, glasses: 'none', frame: 'accent', helmet: 0xffffff, lens: 1 });
  const host = document.createElement('div');
  document.body.append(host);
  const close = openRacerScreen(host, vi.fn());
  const frame = host.querySelector<HTMLElement>('[data-row="frame"]')!;
  expect(frame.getAttribute('aria-disabled')).toBe('true');
  expect(frame.querySelector('button')?.disabled).toBe(true);
  const before = frame.textContent;
  frame.focus();
  key(frame, 'ArrowRight');
  expect(frame.textContent).toBe(before);
  const glasses = host.querySelector<HTMLElement>('[data-row="glasses"]')!;
  glasses.focus();
  key(glasses, 'ArrowDown');
  expect(document.activeElement?.getAttribute('data-row')).toBe('sock');
  glasses.querySelector<HTMLButtonElement>('[aria-label="Next Glasses"]')!.click();
  expect(frame.getAttribute('aria-disabled')).toBe('false');
  expect(frame.querySelector('button')?.disabled).toBe(false);
  const expected = document.createElement('span');
  expected.style.backgroundColor = `#${kitAccent({ ...DEFAULT_RACER, helmet: 0xffffff })
    .toString(16)
    .padStart(6, '0')}`;
  expect(frame.querySelector<HTMLElement>('.racer-swatch')?.style.backgroundColor).toBe(
    expected.style.backgroundColor,
  );
  expect(
    host.querySelector<HTMLElement>('[data-row="lens"] .racer-swatch')?.style.backgroundColor,
  ).toBe('rgb(40, 104, 160)');
  expect(host.querySelectorAll('.racer-swatch')).toHaveLength(9);
  close();
});

it('requests a frozen preview only for inspection and never saves over player cosmetics', () => {
  localStorage.setItem(RACER_KEY, 'kept');
  const host = document.createElement('div');
  document.body.append(host);
  const close = openRacerScreen(host, () => undefined, true);
  expect(createRacerPreview).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), true);
  expect(localStorage.getItem(RACER_KEY)).toBe('kept');
  close();
  expect(localStorage.getItem(RACER_KEY)).toBe('kept');
});
