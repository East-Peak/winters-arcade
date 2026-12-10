// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
const preview = vi.hoisted(() => ({ update: vi.fn(), dispose: vi.fn(), view: vi.fn() }));
vi.mock('../render/racerPreview', () => ({ createRacerPreview: vi.fn(() => preview) }));
import { createRacerPreview } from '../render/racerPreview';
import { openRacerScreen } from './racerScreen';
import { mountMainMenu } from './mainMenu';
import { RACER_KEY } from '../render/playerAppearance';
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
