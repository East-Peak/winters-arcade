// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createHudPresenter } from './presenter';

const popup = { key: 'grab', source: 'race', rider: 0, text: 'Bottle!', tone: 'warn' } as const;

describe('the HUD presenter', () => {
  it('shows a pop-up as the HUD always has: text and tone', () => {
    const hud = { popup: vi.fn(), clearPopups: vi.fn(), pause: vi.fn(), resume: vi.fn() };
    createHudPresenter(hud).present(popup, 1234);
    expect(hud.popup).toHaveBeenCalledWith('Bottle!', 'warn');
  });

  it.each(['restart', 'quit', 'dq', 'newRace'] as const)('cancel(%s) clears the HUD', (reason) => {
    const hud = { popup: vi.fn(), clearPopups: vi.fn(), pause: vi.fn(), resume: vi.fn() };
    createHudPresenter(hud).cancel(reason);
    expect(hud.clearPopups).toHaveBeenCalledOnce();
  });

  it('pauses and resumes the HUD', () => {
    const hud = { popup: vi.fn(), clearPopups: vi.fn(), pause: vi.fn(), resume: vi.fn() };
    const presenter = createHudPresenter(hud);
    presenter.pause();
    presenter.resume();
    expect(hud.pause).toHaveBeenCalledOnce();
    expect(hud.resume).toHaveBeenCalledOnce();
  });
});
