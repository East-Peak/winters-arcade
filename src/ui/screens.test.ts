import { compiledRegistry } from '../track/courses/catalog';
import { registerCompiledCourse } from '../track/courses';
// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Result } from '../game/race';
import {
  PAUSE_GRACE_MS,
  pauseScreen,
  REPLAY_GRACE_MS,
  resultsScreen,
  titleScreen,
} from './screens';
import { loadTrack } from '../track';
import { COPY } from './copy';
import { PRESS_SETTLE_MS, trackKeys } from './pressGate';

/** Course labels for the shared results, feedback, and sponsors fixtures. */
const perCourse = (id: 'winters' | 'slice' | 'berkeley') => {
  return loadTrack(id).course.labels;
};

const row = (place: number, isPlayer: boolean, extra: Partial<Result> = {}): Result => ({
  id: `r${place}`,
  name: isPlayer ? 'You' : `Rider ${place}`,
  isPlayer,
  place,
  totalTime: 88 + place,
  penaltySeconds: 0,
  status: 'finished',
  ...extra,
});
const table = [row(1, false), row(2, true, { penaltySeconds: 5 }), row(3, false)];
const handlers = () => ({
  courses: (['winters', 'slice'] as const).map((id) => ({
    id,
    labels: perCourse(id),
  })),
  selected: () => 'winters' as const,
  onStart: vi.fn(),
  onReplay: vi.fn(),
  onRegister: vi.fn(),
});
let untrack: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  untrack = trackKeys(window);
});
afterEach(() => {
  untrack();
  vi.useRealTimers();
});
const press = (type: 'keydown' | 'keyup', key: string, init: KeyboardEventInit = {}) =>
  window.dispatchEvent(
    new KeyboardEvent(type, { key, code: key === ' ' ? 'Space' : key, ...init }),
  );
const tap = (key: string): void => {
  press('keydown', key);
  press('keyup', key);
};

describe('results screen: the best time on the course', () => {
  it('says so when this race set it', () => {
    const screen = resultsScreen(table, handlers(), { seconds: 90, isNew: true });
    expect(screen.querySelector('.best')!.textContent).toBe(`${COPY.newBest} 1:30.0`);
  });
  it('shows the one to beat when this race did not', () => {
    const screen = resultsScreen(table, handlers(), { seconds: 85.5, isNew: false });
    expect(screen.querySelector('.best')!.textContent).toBe(`${COPY.best} 1:25.5`);
  });
  it('shows nothing for a rider with no time', () => {
    expect(resultsScreen(table, handlers(), null).querySelector('.best')).toBeNull();
    expect(resultsScreen(table, handlers()).querySelector('.best')).toBeNull();
  });
});

describe('results screen', () => {
  it('keeps the board of a field of twenty as short as the six’s: the podium, the rider ahead of you and you, a mark where places are left out', () => {
    const twenty = Array.from({ length: 20 }, (_, i) => row(i + 1, i + 1 === 12));
    const screen = resultsScreen(twenty, handlers());
    const rows = [...screen.querySelectorAll('.board tr')];
    expect(rows).toHaveLength(6);
    expect(rows.map((r) => r.querySelector('td')!.textContent)).toEqual([
      '1',
      '2',
      '3',
      '…',
      '11',
      '12',
    ]);
    expect(rows[3]!.className).toBe('gap');
    expect(rows[5]!.className).toBe('you');
    // Times are still quoted against the winner.
    expect(rows[5]!.lastElementChild!.textContent).toBe('+11.0');
  });

  it('shows placing, time, penalties, Replay, Register and copy link', () => {
    const screen = resultsScreen(table, handlers());
    expect(screen.querySelector('h1')!.textContent).toBe('2ND');
    expect(screen.querySelector('.result-time')!.textContent).toMatch(/1:30\.0.*\+5 s/);
    expect(screen.querySelectorAll('.board tr')).toHaveLength(3);
    expect(screen.querySelector('.board tr.you')!.textContent).toContain('+5s');
    const labels = [...screen.querySelectorAll('button, a')].map((n) => n.textContent);
    expect(labels).toEqual(expect.arrayContaining(['Race again', COPY.registerCta, 'Copy link']));
    expect(screen.querySelector('.fine')!.textContent).toMatch(/not course guidance/i);
  });

  it('ignores Replay until the results have been on screen a moment, then restarts instantly', () => {
    const h = handlers();
    const screen = resultsScreen(table, h);
    const replay = [...screen.querySelectorAll('button')].find(
      (b) => b.textContent === 'Race again',
    )!;
    replay.click();
    expect(h.onReplay).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    replay.click();
    expect(h.onReplay).toHaveBeenCalledOnce();
  });

  const replayOf = (screen: HTMLElement) =>
    [...screen.querySelectorAll('button')].find((b) => b.textContent === 'Race again')!;

  it('holds against a key held over from the race until it is let go', () => {
    const h = handlers();
    press('keydown', ' ');
    const replay = replayOf(resultsScreen(table, h));
    vi.advanceTimersByTime(REPLAY_GRACE_MS + 2000);
    replay.click();
    expect(h.onReplay).not.toHaveBeenCalled();
    press('keyup', ' ');
    vi.advanceTimersByTime(PRESS_SETTLE_MS);
    tap(' ');
    replay.click();
    expect(h.onReplay).toHaveBeenCalledOnce();
  });

  it('holds against a player still mashing Space, then answers a deliberate press', () => {
    const h = handlers();
    // Mashing through the line and the podium: a press every 150 ms.
    for (let i = 0; i < 5; i++) {
      tap(' ');
      vi.advanceTimersByTime(150);
    }
    const replay = replayOf(resultsScreen(table, h));
    for (let i = 0; i < 20; i++) {
      vi.advanceTimersByTime(150);
      tap(' ');
      replay.click();
    }
    expect(h.onReplay).not.toHaveBeenCalled();
    vi.advanceTimersByTime(PRESS_SETTLE_MS);
    tap(' ');
    replay.click();
    expect(h.onReplay).toHaveBeenCalledOnce();
  });

  it('labels a disqualified player DQ and a rider who never finished DNF', () => {
    const dq = resultsScreen(
      [
        row(1, false),
        row(2, false, { totalTime: null, status: 'dnf' }),
        row(3, true, { totalTime: null, status: 'dq' }),
      ],
      handlers(),
    );
    const cells = [...dq.querySelectorAll('.board tr')].map(
      (tr) => tr.lastElementChild!.textContent,
    );
    expect(cells).toEqual(['1:29.0', 'DNF', 'DQ']);
    expect(dq.querySelector('h1')!.textContent).toBe('Disqualified');
  });
});

describe('results screen against a steady 1.7 Hz tapper', () => {
  it.each(['keyboard', 'touch'])(
    'never restarts for a %s rhythm begun before it appeared',
    (mode) => {
      const h = handlers();
      const tapOnce = (): void => {
        if (mode === 'keyboard') tap(' ');
        else window.dispatchEvent(new Event('pointerdown'));
      };
      tapOnce();
      vi.advanceTimersByTime(290);
      const replay = [...resultsScreen(table, h).querySelectorAll('button')].find(
        (b) => b.textContent === 'Race again',
      )!;
      for (let i = 0; i < 40; i++) {
        tapOnce();
        replay.click();
        vi.advanceTimersByTime(590);
      }
      expect(h.onReplay).not.toHaveBeenCalled();
      vi.advanceTimersByTime(PRESS_SETTLE_MS);
      replay.click();
      expect(h.onReplay).toHaveBeenCalledOnce();
    },
  );
});

describe('results screen keys', () => {
  it.each([' ', 'Enter'])('does not touch %j on its links and buttons', (key) => {
    const h = handlers();
    const screen = resultsScreen(table, h);
    document.body.append(screen);
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    for (const target of screen.querySelectorAll<HTMLElement>('a, button')) {
      const e = new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true });
      target.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
    }
    expect(h.onReplay).not.toHaveBeenCalled();
    screen.remove();
  });
});

describe('pause menu', () => {
  const menu = () => {
    let muted = false;
    let musicOff = false;
    const changed: (() => void)[] = [];
    const musicChanged: (() => void)[] = [];
    const h = {
      onResume: vi.fn(),
      onRestart: vi.fn(),
      onQuit: vi.fn(),
      sound: {
        label: () => (muted ? 'Sound off' : 'Sound on'),
        off: () => muted,
        toggle: vi.fn(() => {
          muted = !muted;
          changed.forEach((cb) => cb());
        }),
        subscribe: (cb: () => void) => {
          changed.push(cb);
          return () => void changed.splice(changed.indexOf(cb), 1);
        },
      },
      music: {
        label: () => (musicOff ? 'Music off' : 'Music on'),
        off: () => musicOff,
        toggle: vi.fn(() => {
          musicOff = !musicOff;
          musicChanged.forEach((cb) => cb());
        }),
        subscribe: (cb: () => void) => {
          musicChanged.push(cb);
          return () => void musicChanged.splice(musicChanged.indexOf(cb), 1);
        },
      },
    };
    /** Sound changed by some other route (the M key, the corner button). */
    const soundChangedElsewhere = (): void => {
      muted = !muted;
      changed.forEach((cb) => cb());
    };
    /** Music changed by some other route. */
    const musicChangedElsewhere = (): void => {
      musicOff = !musicOff;
      musicChanged.forEach((cb) => cb());
    };
    const screen = pauseScreen(h);
    document.body.append(screen);
    const buttons = [...screen.querySelectorAll('button')];
    return { h, screen, buttons, soundChangedElsewhere, musicChangedElsewhere };
  };
  afterEach(() => document.body.replaceChildren());

  it('has Resume, Restart, Sound, Music and Quit to title, in that order, and no other words', () => {
    const { screen, buttons } = menu();
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Resume',
      'Restart',
      'Sound on',
      'Music on',
      'Quit to title',
    ]);
    expect(screen.textContent).toBe('ResumeRestartSound onMusic onQuit to title');
    expect(screen.classList.contains('screen')).toBe(true);
    expect(buttons.every((b) => b.classList.contains('btn'))).toBe(true);
  });

  it('puts the cursor on Resume when it appears', async () => {
    const { buttons } = menu();
    await Promise.resolve();
    expect(document.activeElement).toBe(buttons[0]);
  });

  it('moves the cursor with the arrows, round the ends', () => {
    const { buttons } = menu();
    const arrow = (key: string) =>
      (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
    buttons[0]?.focus();
    arrow('ArrowDown');
    expect(document.activeElement).toBe(buttons[1]);
    arrow('ArrowDown');
    arrow('ArrowDown');
    arrow('ArrowDown');
    expect(document.activeElement).toBe(buttons[4]);
    arrow('ArrowDown');
    expect(document.activeElement).toBe(buttons[0]);
    arrow('ArrowUp');
    expect(document.activeElement).toBe(buttons[4]);
  });

  it('does not let the arrows steer the bike from under the menu', () => {
    const { buttons } = menu();
    buttons[0]?.focus();
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    });
    buttons[0]?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('answers each button once the menu has settled, and not before', () => {
    const { h, buttons } = menu();
    buttons.forEach((b) => b.click());
    expect(h.onResume).not.toHaveBeenCalled();
    expect(h.onRestart).not.toHaveBeenCalled();
    expect(h.onQuit).not.toHaveBeenCalled();
    expect(h.sound.toggle).not.toHaveBeenCalled();
    expect(h.music.toggle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    buttons[0]?.click();
    buttons[1]?.click();
    buttons[4]?.click();
    expect(h.onResume).toHaveBeenCalledOnce();
    expect(h.onRestart).toHaveBeenCalledOnce();
    expect(h.onQuit).toHaveBeenCalledOnce();
  });

  /** A real mouse click or tap: the pointer goes down on the page, then the button hears the click. */
  const mouseClick = (target: HTMLElement | undefined): void => {
    window.dispatchEvent(new Event('pointerdown'));
    target?.click();
  };

  it('answers a mouse click on Resume the first time, without waiting for a quiet spell', () => {
    const { h, buttons } = menu();
    vi.advanceTimersByTime(400);
    mouseClick(buttons[0]);
    expect(h.onResume).toHaveBeenCalledOnce();
  });

  it('answers the second click when the first one only brought the window back', () => {
    const { h, buttons } = menu();
    vi.advanceTimersByTime(5000);
    window.dispatchEvent(new Event('focus'));
    mouseClick(buttons[0]);
    expect(h.onResume).not.toHaveBeenCalled();
    vi.advanceTimersByTime(350);
    mouseClick(buttons[0]);
    expect(h.onResume).toHaveBeenCalledOnce();
  });

  it('holds against a key still down from the race (a pause in the middle of a sprint)', () => {
    press('keydown', ' ');
    const { h, buttons } = menu();
    vi.advanceTimersByTime(REPLAY_GRACE_MS * 3);
    buttons[0]?.click();
    expect(h.onResume).not.toHaveBeenCalled();
    press('keyup', ' ');
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    buttons[0]?.click();
    expect(h.onResume).toHaveBeenCalledOnce();
  });

  it('toggles the sound and says how it is now, and keeps the cursor on it', () => {
    const { h, buttons } = menu();
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    const sound = buttons[2] as HTMLButtonElement;
    sound.focus();
    sound.click();
    expect(h.sound.toggle).toHaveBeenCalledOnce();
    expect(sound.textContent).toBe('Sound off');
    expect(sound.getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(sound);
    sound.click();
    expect(sound.textContent).toBe('Sound on');
  });

  it('repaints the Sound item when the sound is changed some other way (M, the corner button)', () => {
    const { buttons, soundChangedElsewhere } = menu();
    soundChangedElsewhere();
    expect(buttons[2]?.textContent).toBe('Sound off');
    expect(buttons[2]?.getAttribute('aria-pressed')).toBe('true');
    soundChangedElsewhere();
    expect(buttons[2]?.textContent).toBe('Sound on');
  });

  it('stops listening for sound changes once it is off the page', () => {
    const { buttons, screen, soundChangedElsewhere } = menu();
    screen.remove();
    soundChangedElsewhere();
    expect(buttons[2]?.textContent).toBe('Sound on');
  });

  it('toggles the music like the sound: says how it is now, keeps the cursor on it', () => {
    const { h, buttons } = menu();
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    const music = buttons[3] as HTMLButtonElement;
    expect(music.getAttribute('aria-pressed')).toBe('false');
    music.focus();
    music.click();
    expect(h.music.toggle).toHaveBeenCalledOnce();
    expect(h.sound.toggle).not.toHaveBeenCalled();
    expect(music.textContent).toBe('Music off');
    expect(music.getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(music);
    music.click();
    expect(music.textContent).toBe('Music on');
  });

  it('does not answer the Music item before the menu has settled', () => {
    const { h, buttons } = menu();
    buttons[3]?.click();
    expect(h.music.toggle).not.toHaveBeenCalled();
  });

  it('repaints the Music item when the music is changed some other way, and stops once off the page', () => {
    const { buttons, screen, musicChangedElsewhere } = menu();
    musicChangedElsewhere();
    expect(buttons[3]?.textContent).toBe('Music off');
    expect(buttons[3]?.getAttribute('aria-pressed')).toBe('true');
    screen.remove();
    musicChangedElsewhere();
    expect(buttons[3]?.textContent).toBe('Music off');
  });

  it('keeps the arrows once focus has left the menu (a click on the backdrop)', () => {
    const { buttons } = menu();
    buttons[0]?.focus();
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(buttons[0]);
  });

  it('takes the focus back when it is moved off the items by a click on the backdrop', async () => {
    const { buttons, screen } = menu();
    await Promise.resolve(); // the cursor lands on Resume first
    buttons[1]?.focus();
    buttons[1]?.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    (document.activeElement as HTMLElement).blur();
    await Promise.resolve();
    expect(document.activeElement).toBe(buttons[1]);
    screen.remove();
  });

  it('swallows the click that brings the window back: the gate is re-armed on focus', () => {
    const { h, buttons } = menu();
    vi.advanceTimersByTime(REPLAY_GRACE_MS * 2); // settled, as a menu that has been up a while
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    buttons[1]?.click(); // the returning click lands on Restart
    expect(h.onRestart).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    buttons[1]?.click();
    expect(h.onRestart).toHaveBeenCalledOnce();
  });

  it('re-arms on the page becoming visible again too', () => {
    const { h, buttons } = menu();
    vi.advanceTimersByTime(REPLAY_GRACE_MS * 2);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    buttons[0]?.click();
    expect(h.onResume).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('does not re-arm for a hidden page', () => {
    const { h, buttons } = menu();
    vi.advanceTimersByTime(REPLAY_GRACE_MS * 2);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    buttons[0]?.click();
    expect(h.onResume).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });

  it('takes Enter right after an arrow (navigating is not mashing) but not right after Space', () => {
    const { h, buttons } = menu();
    vi.advanceTimersByTime(REPLAY_GRACE_MS * 2);
    tap('ArrowDown');
    vi.advanceTimersByTime(100);
    press('keydown', 'Enter');
    buttons[1]?.click();
    expect(h.onRestart).toHaveBeenCalledOnce();
    press('keyup', 'Enter');
    vi.advanceTimersByTime(1000);
    tap(' ');
    vi.advanceTimersByTime(100);
    press('keydown', 'Enter');
    buttons[4]?.click();
    expect(h.onQuit).not.toHaveBeenCalled();
  });

  it('lets go of every listener it added once its menu is gone: each is removed by the exact function registered', () => {
    const added: [EventTarget, string, unknown][] = [];
    const removed: [EventTarget, string, unknown][] = [];
    for (const target of [window, document]) {
      const add = target.addEventListener.bind(target);
      const remove = target.removeEventListener.bind(target);
      vi.spyOn(target, 'addEventListener').mockImplementation((type, fn, opts) => {
        added.push([target, type, fn]);
        add(type, fn, opts);
      });
      vi.spyOn(target, 'removeEventListener').mockImplementation((type, fn, opts) => {
        removed.push([target, type, fn]);
        remove(type, fn, opts);
      });
    }
    const { screen } = menu();
    const mine = added.filter(([, type]) =>
      ['keydown', 'focus', 'visibilitychange'].includes(type),
    );
    expect(mine.length).toBeGreaterThanOrEqual(3);
    // The menu is shown, then closed; the next event it hears finds it gone.
    window.dispatchEvent(new Event('focus'));
    screen.remove();
    window.dispatchEvent(new Event('focus'));
    for (const entry of mine) expect(removed).toContainEqual(entry);
    vi.restoreAllMocks();
  });
});

describe('the Feedback button', () => {
  const feedbackButton = (screen: HTMLElement): HTMLButtonElement | undefined =>
    [...screen.querySelectorAll('button')].find((b) => b.textContent === COPY.feedback);
  const pauseHandlers = (onFeedback?: () => void) => ({
    onResume: vi.fn(),
    onRestart: vi.fn(),
    onQuit: vi.fn(),
    ...(onFeedback ? { onFeedback } : {}),
    sound: {
      label: () => 'Sound on',
      off: () => false,
      toggle: vi.fn(),
      subscribe: () => () => {},
    },
    music: {
      label: () => 'Music on',
      off: () => false,
      toggle: vi.fn(),
      subscribe: () => () => {},
    },
  });

  it('says Feedback', () => {
    expect(COPY.feedback).toBe('Feedback');
  });

  it('wears its own color class on the title, the results and the pause menu', () => {
    const onFeedback = vi.fn();
    const screens = [
      titleScreen({ ...handlers(), onFeedback }),
      resultsScreen(table, { ...handlers(), onFeedback }),
      pauseScreen(pauseHandlers(onFeedback)),
    ];
    for (const screen of screens) {
      expect(feedbackButton(screen)?.classList.contains('feedback-btn')).toBe(true);
    }
  });

  it('is on the title only when there is a handler, and calls it once', () => {
    expect(feedbackButton(titleScreen(handlers()))).toBeUndefined();
    const onFeedback = vi.fn();
    const screen = titleScreen({ ...handlers(), onFeedback });
    feedbackButton(screen)?.click();
    expect(onFeedback).toHaveBeenCalledOnce();
  });

  it('is on the results only when there is a handler, and calls it once', () => {
    expect(feedbackButton(resultsScreen(table, handlers()))).toBeUndefined();
    const onFeedback = vi.fn();
    const screen = resultsScreen(table, { ...handlers(), onFeedback });
    feedbackButton(screen)?.click();
    expect(onFeedback).toHaveBeenCalledOnce();
  });

  it('is on the pause menu only when there is a handler, and calls it once', () => {
    expect(feedbackButton(pauseScreen(pauseHandlers()))).toBeUndefined();
    const onFeedback = vi.fn();
    const screen = pauseScreen(pauseHandlers(onFeedback));
    document.body.append(screen);
    vi.advanceTimersByTime(PAUSE_GRACE_MS);
    feedbackButton(screen)?.click();
    expect(onFeedback).toHaveBeenCalledOnce();
    screen.remove();
  });

  it('sits between Music and Quit on the pause menu', () => {
    const screen = pauseScreen(pauseHandlers(vi.fn()));
    expect([...screen.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      'Resume',
      'Restart',
      'Sound on',
      'Music on',
      'Feedback',
      'Quit to title',
    ]);
  });
});

describe("the title's Sponsors button", () => {
  const sponsorsButton = (screen: HTMLElement): HTMLButtonElement | undefined =>
    [...screen.querySelectorAll('button')].find((b) => b.textContent === COPY.sponsors);

  it('shares the title footer flow so it cannot overlap Register', () => {
    const screen = titleScreen(handlers());
    const button = sponsorsButton(screen)!;
    expect(COPY.sponsors).toBe('Sponsors');
    expect(button.parentElement).toBe(screen.querySelector('.season-footer'));
    expect(screen.querySelector('.title-card')!.contains(button)).toBe(true);
  });

  it("lists the club's sponsors, the same whichever race is picked", () => {
    const names = (id: 'winters' | 'slice' | 'berkeley') => {
      const screen = titleScreen({
        ...handlers(),
        courses: (['winters', 'slice', 'berkeley'] as const).map((c) => ({
          id: c,
          labels: perCourse(c),
        })),
        selected: () => id,
      });
      document.body.append(screen);
      sponsorsButton(screen)!.click();
      const heading = screen.querySelector('.club-sponsors-heading')!.textContent;
      const tiles = [...screen.querySelectorAll<HTMLElement>('.club-sponsors [data-name]')].map(
        (t) => t.dataset['name'],
      );
      screen.remove();
      return { heading, tiles };
    };
    const winters = names('winters');
    expect(winters.heading).toBe('Dolce Vita Racing sponsors');
    expect(winters.tiles).toHaveLength(11);
    expect(names('slice')).toEqual(winters);
    expect(names('berkeley')).toEqual(winters);
  });

  it('keeps the title from starting a race on keys pressed in the panel', () => {
    const h = handlers();
    const screen = titleScreen(h);
    document.body.append(screen);
    sponsorsButton(screen)!.click();
    screen
      .querySelector('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(h.onStart).not.toHaveBeenCalled();
    screen.remove();
  });
});

it('offers Change race on results by button and Escape', () => {
  const onChangeRace = vi.fn();
  const s = resultsScreen(table, { ...handlers(), onChangeRace });
  expect(s.querySelector('.screen-close')).toBeNull();
  document.body.append(s);
  const change = [...s.querySelectorAll('button')].find((b) => b.textContent === 'Change race')!;
  expect(change).toBeDefined();
  vi.advanceTimersByTime(REPLAY_GRACE_MS + 1);
  change.click();
  tap('Escape');
  expect(onChangeRace).toHaveBeenCalledTimes(2);
  s.remove();
});
it('shares the plain game URL without inspection parameters', async () => {
  history.replaceState(null, '', '/?fly=winters&probe&course=slice&laps=3&inspect=1#debug');
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const s = resultsScreen(table, handlers());
  [...s.querySelectorAll('button')].find((b) => b.textContent === COPY.copyLink)!.click();
  expect(writeText).toHaveBeenCalledWith(location.origin + '/');
  history.replaceState(null, '', '/');
});

it('keeps exactly six pause actions with Feedback available', () => {
  const toggle = {
    label: () => COPY.soundOn,
    off: () => false,
    toggle: vi.fn(),
    subscribe: () => () => {},
  };
  const s = pauseScreen({
    onResume: vi.fn(),
    onRestart: vi.fn(),
    onQuit: vi.fn(),
    onFeedback: vi.fn(),
    sound: toggle,
    music: { ...toggle, label: () => 'Music: course' },
  });
  expect([...s.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
    'Resume',
    'Restart',
    'Sound on',
    'Music: course',
    'Feedback',
    'Quit to title',
  ]);
});

it('results ignores window Escape while another modal is open', () => {
  const onChangeRace = vi.fn();
  const s = resultsScreen(table, { ...handlers(), onChangeRace });
  expect(s.querySelector('.screen-close')).toBeNull();
  document.body.append(s);
  const modal = document.createElement('div');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  document.body.append(modal);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(onChangeRace).not.toHaveBeenCalled();
  modal.remove();
  s.remove();
});

it('shows the display name in results without changing the recorded result', () => {
  const rival = row(1, false, { id: 'limpet', name: 'The Limpet' });
  const screen = resultsScreen([rival, row(2, true)], handlers());
  expect(screen.querySelector('table')!.textContent).toContain('Wheelsucker');
  expect(screen.textContent).not.toContain('The Limpet');
  expect(rival.name).toBe('The Limpet');
});

describe('course source credits beyond the public picker', () => {
  const sourceIds = Object.keys(import.meta.glob('../../courses-src/*/course.json')).map(
    (path) => path.split('/')[3]!,
  );
  it.each([...sourceIds, 'slice', 'berkeley'])(
    'offers credits in help and results for %s',
    (id) => {
      const h = { ...handlers(), selected: () => id };
      for (const screen of [titleScreen(h), resultsScreen(table, h)]) {
        const credits = screen.querySelector('.course-credits');
        expect(credits, id).not.toBeNull();
        expect(
          credits!.querySelector(
            'a[href="https://github.com/East-Peak/winters-arcade/tree/main/courses-src"]',
          ),
        ).not.toBeNull();
        if (id !== 'slice' && id !== 'winters') {
          expect(credits!.textContent).toContain('Map data © OpenStreetMap contributors');
          expect(credits!.textContent).toContain('ODbL 1.0');
          expect(credits!.textContent).toContain('USGS 3D Elevation Program');
          expect(credits!.textContent).toContain('USGS / MRLC NLCD 2021');
          expect(credits!.textContent).toContain('Weather data by Open-Meteo.com');
          expect(
            credits!.querySelector('a[href="https://www.openstreetmap.org/copyright"]'),
          ).not.toBeNull();
        }
        if (id !== 'winters' && id !== 'slice')
          expect(credits!.textContent).toContain('USGS, USDA, The National Map: Orthoimagery');
      }
    },
  );
});

describe('course source credits keep the results card short', () => {
  const berkeley = () => ({ ...handlers(), selected: () => 'berkeley' as const });
  beforeEach(() => {
    // jsdom has no native modal implementation: emulate only the browser API.
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    });
  });

  it('puts no credits list in the results card, only a Course sources button in the footer row', () => {
    const screen = resultsScreen(table, berkeley());
    const card = screen.querySelector('.card')!;
    const trigger = card.querySelector<HTMLButtonElement>('.row button.course-sources-btn')!;
    expect(trigger.textContent).toBe('Course sources');
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(card.querySelector('details')).toBeNull();
    // Whatever is outside the dialog is what takes room: no credit text there.
    const clone = card.cloneNode(true) as HTMLElement;
    clone.querySelector('dialog')!.remove();
    expect(clone.querySelector('.course-credits')).toBeNull();
    expect(clone.textContent).not.toContain('OpenStreetMap');
  });

  it('opens the credits in a modal one tap away, and closes them returning focus', () => {
    const screen = resultsScreen(table, berkeley());
    document.body.append(screen);
    const dialog = screen.querySelector<HTMLDialogElement>('dialog.credits-panel')!;
    const trigger = screen.querySelector<HTMLButtonElement>('.course-sources-btn')!;
    expect(dialog.open).toBe(false);
    trigger.click();
    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('h2')!.textContent).toBe('Course sources');
    expect(dialog.querySelectorAll('h3')).toHaveLength(0);
    expect(dialog.textContent).toContain('Map data © OpenStreetMap contributors');
    expect(
      dialog.querySelector(
        'a[href="https://github.com/East-Peak/winters-arcade/tree/main/courses-src"]',
      ),
    ).not.toBeNull();
    dialog.querySelector<HTMLButtonElement>('.credits-close')!.click();
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(trigger);
    trigger.click();
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(dialog.open).toBe(false);
    document.body.replaceChildren();
  });

  it('keeps the dialog out of the game keys while it is open', () => {
    const screen = resultsScreen(table, berkeley());
    document.body.append(screen);
    screen.querySelector<HTMLButtonElement>('.course-sources-btn')!.click();
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    screen
      .querySelector('dialog.credits-panel')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    window.removeEventListener('keydown', heard);
    expect(heard).not.toHaveBeenCalled();
    document.body.replaceChildren();
  });

  it('keeps the credits inline, with a heading and no dialog, on the title', () => {
    const title = titleScreen(berkeley());
    const credits = title.querySelector('.course-credits')!;
    expect(credits.tagName).toBe('SECTION');
    expect(credits.querySelector('h3')!.textContent).toBe('Course sources');
    expect(title.querySelector('dialog.credits-panel')).toBeNull();
  });
});

it('uses registered inspection event details outside the picker', async () => {
  const compiled = (await compiledRegistry.load('early-birds'))!;
  registerCompiledCourse(compiled);
  const h = { ...handlers(), selected: () => 'early-birds' };
  for (const screen of [titleScreen(h), resultsScreen(table, h)]) {
    expect(screen.querySelector('.fine')!.textContent).toContain('Early Bird Training Criterium');
    expect(screen.querySelector('.fine a')!.getAttribute('href')).toBe(
      compiled.course.labels.about!.link,
    );
  }
});

describe('results card is built so a short screen can shape it', () => {
  const full = () => ({
    ...handlers(),
    selected: () => 'berkeley' as const,
    onChangeRace: vi.fn(),
    onFeedback: vi.fn(),
  });
  const labels = (root: Element) =>
    [...root.querySelectorAll(':scope > .btn')].map((node) => node.textContent);

  it('marks the card and keeps the replay pair and the link row as two groups', () => {
    const card = resultsScreen(table, full()).querySelector('.card')!;
    expect(card.classList.contains('results-card')).toBe(true);
    expect(labels(card.querySelector('.results-actions')!)).toEqual([COPY.replay, COPY.changeRace]);
    // Register leads its row (a short screen gives it a line of its own), then the quiet ones.
    expect(labels(card.querySelector('.results-links')!)).toEqual([
      COPY.registerCta,
      COPY.copyLink,
      COPY.feedback,
      'Course sources',
    ]);
    expect(card.querySelector('.results-links > .btn.link')).not.toBeNull();
    expect(card.querySelectorAll('.btn.link')).toHaveLength(1);
  });

  it('does the same for a disqualified rider', () => {
    const dq = [row(1, false), row(2, true, { totalTime: null, status: 'dq' })];
    const card = resultsScreen(dq, full()).querySelector('.card')!;
    expect(card.classList.contains('results-card')).toBe(true);
    expect(card.querySelector('.results-actions')).not.toBeNull();
    expect(card.querySelector('.results-links')).not.toBeNull();
  });
});

describe('results card on a short screen (stylesheet, without a browser)', () => {
  const css = readFileSync('src/ui/style.css', 'utf8');
  /** The body of the `@media` block opening with `query` that mentions `needle` (braces balanced). */
  const media = (query: string, needle: string): string => {
    for (
      let at = css.indexOf(`@media ${query} {`);
      at > -1;
      at = css.indexOf(`@media ${query} {`, at + 1)
    ) {
      const open = css.indexOf('{', at);
      let depth = 0;
      for (let i = open; i < css.length; i++) {
        if (css[i] === '{') depth++;
        if (css[i] === '}' && --depth === 0) {
          const body = css.slice(open + 1, i);
          if (body.includes(needle)) return body;
          break;
        }
      }
    }
    throw new Error(`no ${query} block with ${needle}`);
  };

  it('keeps every results button a 44 px target and gives Register a line of its own', () => {
    const short = media('(max-height: 620px)', '.results-links');
    expect(short).toMatch(/\.results-links > \.btn\s*\{[^}]*min-height: 44px/);
    expect(short).toMatch(
      /\.results-actions > \.btn,\s*\.screen \.results-card \.results-links > \.btn\s*\{/,
    );
    expect(short).toMatch(/\.btn\.link\s*\{\s*flex-basis: 100%/);
  });

  it('lays a results card without the podium out in two columns on a phone on its side', () => {
    const side = media('(min-aspect-ratio: 23/20) and (max-height: 559px)', '.results-card');
    expect(side).toMatch(
      /\.screen:not\(\.over-podium\) \.results-card\s*\{[^}]*grid-template-columns/,
    );
    expect(side).toMatch(/> \.board\s*\{[^}]*grid-column: 2/);
    expect(side).toMatch(/> \.results-links\s*\{[^}]*grid-column: 2/);
  });
});
