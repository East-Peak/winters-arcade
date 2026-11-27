// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHud } from '../ui/hud';
import { createPauseClock, createTimers } from '../ui/timers';
import { BANNER_MS } from './calloutPolicy';
import { createPresenter, kitAccent } from './presenter';
import type { Popup } from './raceEffects';

const say = (key: Popup['key'], rider?: number): Popup => ({
  key,
  source: 'race',
  text: `text of ${key}`,
  ...(rider === undefined ? {} : { rider }),
});

describe('the presenter over the real HUD, on a short screen', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('a rival toast and a BIG that land together leave no popup in the DOM once both expire', () => {
    const hud = createHud();
    const clock = createPauseClock(() => performance.now());
    const presenter = createPresenter({
      view: hud,
      now: () => clock.now(),
      timers: createTimers(),
      accent: kitAccent,
      toastsBesideBig: () => false,
    });
    presenter.present(say('kom', 2), clock.now());
    presenter.present(say('pickup', 0), clock.now());
    vi.advanceTimersByTime(5);
    expect(hud.root.querySelectorAll('.popup')).toHaveLength(1);
    vi.advanceTimersByTime(BANNER_MS * 3);
    expect(hud.root.querySelectorAll('.popup')).toHaveLength(0);
  });
});
