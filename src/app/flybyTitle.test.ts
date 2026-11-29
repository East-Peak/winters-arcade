// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { installFlybyTitle } from './flybyTitle';

function stageWithTitle(): { stage: HTMLElement; card: HTMLElement } {
  const stage = document.createElement('div');
  const screens = document.createElement('div');
  stage.append(screens);
  document.body.append(stage);
  const card = document.createElement('div');
  card.className = 'card title-card';
  card.innerHTML =
    '<h1 class="logo">Winters</h1><ul class="howto"><li>Steer</li></ul><div class="choices"><button>Full</button></div>';
  screens.append(card);
  return { stage, card };
}
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the flyby title', () => {
  it('marks the stage, and adds one HOW TO PLAY button to the title card', async () => {
    const { stage, card } = stageWithTitle();
    installFlybyTitle(stage);
    await settle();
    expect(stage.classList.contains('flyby-title')).toBe(true);
    const buttons = card.querySelectorAll('button.howto-toggle');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.textContent).toBe('How to play');
    expect(buttons[0]?.getAttribute('aria-expanded')).toBe('false');
    expect(card.classList.contains('howto-open')).toBe(false);
  });

  it('opens the how-to on a click and closes it on a second click or Esc', async () => {
    const { stage, card } = stageWithTitle();
    installFlybyTitle(stage);
    await settle();
    const button = card.querySelector<HTMLButtonElement>('button.howto-toggle')!;
    button.click();
    expect(card.classList.contains('howto-open')).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    button.click();
    expect(card.classList.contains('howto-open')).toBe(false);
    button.click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(card.classList.contains('howto-open')).toBe(false);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('does the same for a title card that appears later (a new title after a race)', async () => {
    const { stage, card } = stageWithTitle();
    installFlybyTitle(stage);
    await settle();
    card.remove();
    const again = document.createElement('div');
    again.className = 'card title-card';
    again.innerHTML = '<ul class="howto"></ul><div class="choices"></div>';
    stage.firstElementChild!.append(again);
    await settle();
    expect(again.querySelectorAll('button.howto-toggle')).toHaveLength(1);
  });

  it('leaves other cards alone', async () => {
    const { stage } = stageWithTitle();
    installFlybyTitle(stage);
    const other = document.createElement('div');
    other.className = 'card';
    stage.firstElementChild!.append(other);
    await settle();
    expect(other.querySelector('button')).toBeNull();
  });
});
