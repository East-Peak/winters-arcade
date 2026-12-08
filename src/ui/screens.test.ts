// @vitest-environment jsdom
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
import { COPY, LINKS } from './copy';
import { PRESS_SETTLE_MS, trackKeys } from './pressGate';

/** A course's labels, offered as a row of its own: these tests are of a title with no events (titleEvents.test.ts groups them). */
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
const threeCourses = (selected: 'winters' | 'slice' | 'berkeley') => ({
  ...handlers(),
  courses: (['winters', 'slice', 'berkeley'] as const).map((id) => ({
    id,
    labels: perCourse(id),
  })),
  selected: () => selected,
});
const berkeleyAbout = loadTrack('berkeley').course.labels.about!;
const choices = (screen: HTMLElement): HTMLButtonElement[] => [
  ...screen.querySelectorAll<HTMLButtonElement>('button.choice'),
];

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

describe('title screen', () => {
  describe('the real race, by course', () => {
    const real = (screen: HTMLElement) => ({
      register: screen.querySelector<HTMLAnchorElement>('a.btn.link')!.href,
      fine: screen.querySelector('.fine')!,
    });

    it('names the club and links the event own page when Berkeley is on offer, with the map credit', () => {
      const { register, fine } = real(titleScreen(threeCourses('berkeley')));
      // Register is always the Winters Road Race's; the small print is Berkeley's own.
      expect(register).toBe(LINKS.register);
      expect(fine.textContent).toContain(berkeleyAbout.promoter);
      expect(fine.textContent).toContain('Berkeley Hills Road Race');
      expect(fine.textContent).toMatch(/not course guidance/);
      expect(fine.textContent).toContain('Map data © OpenStreetMap contributors');
      expect(fine.querySelector<HTMLAnchorElement>('a')!.href).toBe(berkeleyAbout.link);
    });

    it('keeps Winters links and words exactly as they were, with no map credit', () => {
      const { register, fine } = real(titleScreen(threeCourses('winters')));
      expect(register).toBe(LINKS.register);
      expect(fine.textContent).toBe(`${COPY.disclaimer} ${COPY.courseLink}.`);
      expect(fine.querySelector<HTMLAnchorElement>('a')!.href).toBe(LINKS.course);
    });

    it('follows the pick: arrowing from Winters to Berkeley and back swaps the links', () => {
      const screen = titleScreen(threeCourses('winters'));
      document.body.append(screen);
      tap('ArrowDown');
      tap('ArrowDown');
      expect(real(screen).register).toBe(LINKS.register);
      expect(real(screen).fine.textContent).toContain(berkeleyAbout.promoter);
      tap('ArrowUp');
      tap('ArrowUp');
      expect(real(screen).register).toBe(LINKS.register);
      expect(real(screen).fine.textContent).not.toContain('OpenStreetMap');
      screen.remove();
    });

    it('keeps Register the Winters Road Race for every course, by name, and tracks it as ever', () => {
      for (const id of ['winters', 'slice', 'berkeley'] as const) {
        const h = { ...threeCourses(id), onRegister: vi.fn() };
        for (const screen of [titleScreen(h), resultsScreen(table, h)]) {
          const a = screen.querySelector<HTMLAnchorElement>('a.btn.link')!;
          expect(a.href).toBe(LINKS.register);
          expect(a.textContent).toBe(COPY.registerCta);
          a.addEventListener('click', (e) => e.preventDefault());
          a.click();
        }
        expect(h.onRegister).toHaveBeenCalledTimes(2);
      }
      expect(COPY.registerCta).toMatch(/Winters Road Race/);
    });

    it('leaves a Winters results screen as it was, but for the button’s words', () => {
      const screen = resultsScreen(table, threeCourses('winters'));
      expect(screen.querySelector('.about-race')!.hasAttribute('hidden')).toBe(true);
      expect(screen.querySelector('.fine')!.textContent).toBe(
        `${COPY.disclaimer} ${COPY.courseLink}.`,
      );
    });

    it('gives another race’s results a quiet link to its own page under Register', () => {
      const screen = resultsScreen(table, threeCourses('berkeley'));
      const about = screen.querySelector<HTMLElement>('.about-race')!;
      expect(about.hidden).toBe(false);
      const a = about.querySelector('a')!;
      expect(a.textContent).toBe('About the Berkeley Hills Road Race');
      expect(a.href).toBe(berkeleyAbout.link);
      expect(a.target).toBe('_blank');
      const row = screen.querySelector('.row')!;
      expect(row.nextElementSibling).toBe(about);
    });

    it('says the same on the results of a Berkeley race', () => {
      const screen = resultsScreen(table, threeCourses('berkeley'));
      const { register, fine } = real(screen);
      expect(register).toBe(LINKS.register);
      expect(fine.textContent).toContain(berkeleyAbout.promoter);
      expect(fine.textContent).toContain('Map data © OpenStreetMap contributors');
    });
  });

  it('says above the race buttons that they are the start, in the words for the keys or for a thumb', () => {
    const keys = titleScreen(handlers());
    expect(keys.querySelector('.menu-label')?.textContent).toBe(COPY.pickRace);
    expect(keys.querySelector('.menu-label')?.nextElementSibling?.className).toBe('choices');
    const thumb = titleScreen({ ...handlers(), touch: true });
    expect(thumb.querySelector('.menu-label')?.textContent).toBe(COPY.pickRaceTouch);
  });

  it('shows the Register link and the arcade-interpretation label with a link to the real course before play', () => {
    const h = handlers();
    const screen = titleScreen(h);
    const register = screen.querySelector<HTMLAnchorElement>('a.btn.link')!;
    expect(register.href).toBe(LINKS.register);
    expect(register.target).toBe('_blank');
    register.addEventListener('click', (e) => e.preventDefault());
    register.click();
    expect(h.onRegister).toHaveBeenCalledOnce();
    const fine = screen.querySelector('.fine')!;
    expect(fine.textContent).toMatch(/arcade interpretation/i);
    expect(fine.querySelector<HTMLAnchorElement>('a')!.href).toBe(LINKS.course);
  });

  it('names the game: the race in the logo, "The Game" as its tag line', () => {
    const logo = titleScreen(handlers()).querySelector('h1.logo')!;
    expect(logo.textContent).toBe('Winters Road RaceThe Game');
    expect(logo.querySelector('span')!.textContent).toBe('The Game');
  });

  it('offers the full lap first and the slice second, each with how long it takes', () => {
    const screen = titleScreen(handlers());
    expect(choices(screen).map((b) => b.textContent)).toEqual([
      'THE FULL LAP · about 4 minutes',
      'CANTELOW · ninety seconds',
    ]);
  });

  it('says what the picked course says of itself, and follows the pick', () => {
    const screen = titleScreen(handlers());
    expect(screen.querySelector('.stage-name')!.textContent).toBe(
      loadTrack('winters').course.labels.stage,
    );
    expect(screen.querySelector('.blurb')!.textContent).toContain('Town to the line');
    document.body.append(screen);
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    tap('ArrowDown');
    expect(screen.querySelector('.stage-name')!.textContent).toBe('Stage 1 · Cantelow');
    expect(screen.querySelector('.blurb')!.textContent).toContain('Feed zone to the foot');
    screen.remove();
  });

  describe('the BOOST line says where boosts come from, for the course on offer', () => {
    const boost = (screen: HTMLElement): string =>
      [...screen.querySelectorAll('.howto li')].find(
        (li) => li.querySelector('b')?.textContent === 'Boost',
      )!.textContent!;

    it('on the full lap: the feed, primes, KOM and a few risky cups', () => {
      const line = boost(titleScreen(handlers()));
      expect(line).toBe(
        'BoostSpace burns a boost. Stack up to three. Win them at the feed, primes, KOM and a few risky cups. Lit on orange chevrons, a boost lasts 1.5x.',
      );
    });

    it('on the touch title too, in the same words', () => {
      const line = boost(titleScreen({ ...handlers(), touch: true }));
      expect(line).toContain('The big button.');
      // The phone card has no room for the boost-zone sentence.
      expect(line).not.toContain('chevrons');
      expect(line).toContain('the feed, primes, KOM and a few risky cups');
    });

    it('on the slice: its own line, true of the slice (cups, feed, KOM) and no primes', () => {
      const screen = titleScreen({ ...handlers(), selected: () => 'slice' as const });
      const line = boost(screen);
      expect(line).toContain('the feed, KOM and the cups');
      expect(line).not.toMatch(/prime/i);
    });

    it('follows the pick', () => {
      const screen = titleScreen(handlers());
      document.body.append(screen);
      vi.advanceTimersByTime(REPLAY_GRACE_MS);
      tap('ArrowDown');
      expect(boost(screen)).not.toMatch(/prime/i);
      tap('ArrowUp');
      expect(boost(screen)).toMatch(/primes/);
      screen.remove();
    });
  });

  it("shows the day's wind under the course choice, for the course on offer", () => {
    const h = {
      ...handlers(),
      windLine: (id: string) => (id === 'winters' ? 'Wind: southwest, breezy' : 'Wind: calm'),
    };
    const screen = titleScreen(h);
    const line = screen.querySelector<HTMLElement>('.wind-line')!;
    expect(line.textContent).toBe('Wind: southwest, breezy');
    document.body.append(screen);
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    tap('ArrowDown');
    expect(line.textContent).toBe('Wind: calm');
    screen.remove();
  });

  it('has no wind line when nothing says one', () => {
    const line = titleScreen(handlers()).querySelector<HTMLElement>('.wind-line')!;
    expect(line.hidden).toBe(true);
  });

  it('marks the remembered course as the pick', () => {
    const h = { ...handlers(), selected: () => 'slice' as const };
    const [full, slice] = choices(titleScreen(h));
    expect(full!.classList.contains('selected')).toBe(false);
    expect(slice!.classList.contains('selected')).toBe(true);
    expect(slice!.getAttribute('aria-pressed')).toBe('true');
    expect(full!.getAttribute('aria-pressed')).toBe('false');
  });

  it('starts the course whose button is tapped', () => {
    const h = handlers();
    const [full, slice] = choices(titleScreen(h));
    slice!.click();
    expect(h.onStart).toHaveBeenLastCalledWith('slice');
    full!.click();
    expect(h.onStart).toHaveBeenLastCalledWith('winters');
    expect(h.onStart).toHaveBeenCalledTimes(2);
  });
});

describe('title screen keys', () => {
  it.each([' ', 'Enter'])('starts the picked course on %j, once', (key) => {
    const h = handlers();
    const screen = titleScreen(h);
    document.body.append(screen);
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    tap(key);
    tap(key);
    expect(h.onStart).toHaveBeenCalledOnce();
    expect(h.onStart).toHaveBeenCalledWith('winters');
    screen.remove();
  });

  it.each(['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'])(
    'moves the pick with %s, wrapping, and starts the one picked',
    (key) => {
      const h = handlers();
      const screen = titleScreen(h);
      document.body.append(screen);
      vi.advanceTimersByTime(REPLAY_GRACE_MS);
      tap(key);
      expect(choices(screen).map((b) => b.classList.contains('selected'))).toEqual([false, true]);
      tap(key);
      expect(choices(screen).map((b) => b.classList.contains('selected'))).toEqual([true, false]);
      tap(key);
      tap('Enter');
      expect(h.onStart).toHaveBeenCalledOnce();
      expect(h.onStart).toHaveBeenCalledWith('slice');
      screen.remove();
    },
  );

  it('starts the course that has the focus, not the one picked before', () => {
    const h = handlers();
    const screen = titleScreen(h);
    document.body.append(screen);
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    const slice = choices(screen)[1]!;
    slice.focus();
    slice.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(h.onStart).toHaveBeenCalledOnce();
    expect(h.onStart).toHaveBeenCalledWith('slice');
    screen.remove();
  });

  it.each([' ', 'Enter'])(
    'leaves %j to the link, button or control that has focus, and lets it activate',
    (key) => {
      const h = handlers();
      const screen = titleScreen(h);
      document.body.append(screen);
      const extra = document.createElement('div');
      extra.tabIndex = 0;
      screen.append(extra);
      vi.advanceTimersByTime(REPLAY_GRACE_MS);
      const others = [
        ...screen.querySelectorAll<HTMLElement>('a'),
        ...[...screen.querySelectorAll<HTMLElement>('button')].filter(
          (b) => !b.classList.contains('choice'),
        ),
        extra,
      ];
      expect(screen.querySelectorAll('a').length).toBeGreaterThan(0);
      for (const target of others) {
        const e = new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true });
        target.dispatchEvent(e);
        expect(e.defaultPrevented, target.outerHTML.slice(0, 40)).toBe(false);
      }
      expect(h.onStart).not.toHaveBeenCalled();
      screen.remove();
    },
  );

  it('is not skipped by a key held over from the previous screen, or one pressed at once', () => {
    const h = handlers();
    press('keydown', ' ');
    const screen = titleScreen(h);
    document.body.append(screen);
    vi.advanceTimersByTime(REPLAY_GRACE_MS + 1000);
    press('keydown', ' ', { repeat: true });
    expect(h.onStart).not.toHaveBeenCalled();
    press('keyup', ' ');
    vi.advanceTimersByTime(600);
    tap(' ');
    expect(h.onStart).toHaveBeenCalledOnce();
    screen.remove();
  });

  it('ignores other keys and a press inside the grace period', () => {
    const h = handlers();
    const screen = titleScreen(h);
    document.body.append(screen);
    tap(' ');
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    tap('a');
    tap('m');
    expect(h.onStart).not.toHaveBeenCalled();
    screen.remove();
  });

  it('stops listening once it is off the page', () => {
    const h = handlers();
    const screen = titleScreen(h);
    document.body.append(screen);
    screen.remove();
    vi.advanceTimersByTime(REPLAY_GRACE_MS);
    tap(' ');
    expect(h.onStart).not.toHaveBeenCalled();
  });
});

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

describe('title screen: how many laps', () => {
  const withLaps = (picked = 1) => {
    let laps = picked;
    const h = {
      ...handlers(),
      courses: (['winters', 'slice'] as const).map((id) => ({
        id,
        labels: perCourse(id),
        laps: id === 'winters' ? [1, 2, 3] : [1],
      })),
      laps: () => laps,
      onLaps: vi.fn((n: number) => void (laps = n)),
    };
    return h;
  };
  const lapButtons = (screen: HTMLElement): HTMLButtonElement[] => [
    ...screen.querySelectorAll<HTMLButtonElement>('.laps button'),
  ];

  it('offers one, two or three laps of a circuit under the races, one picked', () => {
    const screen = titleScreen(withLaps());
    const row = screen.querySelector<HTMLElement>('.laps')!;
    // Under the highlighted race's own row.
    expect(row.parentElement?.className).toBe('choices');
    expect(row.previousElementSibling?.classList.contains('selected')).toBe(true);
    expect(row.hidden).toBe(false);
    expect(row.querySelector('.laps-label')?.textContent).toBe(COPY.laps);
    expect(lapButtons(screen).map((b) => b.textContent)).toEqual(['1', '2', '3']);
    expect(lapButtons(screen).map((b) => b.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
      'false',
    ]);
  });

  it('picks without starting, and says how long the race now is', () => {
    const h = withLaps();
    const screen = titleScreen(h);
    lapButtons(screen)[2]!.click();
    expect(h.onLaps).toHaveBeenCalledWith(3);
    expect(h.onStart).not.toHaveBeenCalled();
    expect(lapButtons(screen)[2]!.getAttribute('aria-pressed')).toBe('true');
    expect(choices(screen)[0]!.textContent).toBe('THE FULL LAP · about 12 minutes');
    lapButtons(screen)[0]!.click();
    expect(choices(screen)[0]!.textContent).toBe('THE FULL LAP · about 4 minutes');
  });

  it('shows the remembered pick, and takes 1, 2 and 3 from the keys', () => {
    const h = withLaps(2);
    const screen = titleScreen(h);
    document.body.replaceChildren(screen);
    expect(lapButtons(screen)[1]!.getAttribute('aria-pressed')).toBe('true');
    expect(choices(screen)[0]!.textContent).toBe('THE FULL LAP · about 8 minutes');
    tap('3');
    expect(h.onLaps).toHaveBeenLastCalledWith(3);
    tap('7');
    expect(h.onLaps).toHaveBeenCalledTimes(1);
    expect(h.onStart).not.toHaveBeenCalled();
  });

  it('stays in view while a course that is ridden once is on offer, and a pick there moves to the circuit', () => {
    const h = withLaps(1);
    const screen = titleScreen(h);
    document.body.replaceChildren(screen);
    tap('ArrowDown');
    expect(screen.querySelector<HTMLElement>('.laps')!.hidden).toBe(false);
    expect(lapButtons(screen).every((b) => !b.disabled)).toBe(true);
    expect(choices(screen)[1]!.textContent).toBe('CANTELOW · ninety seconds');
    lapButtons(screen)[1]!.click();
    expect(h.onLaps).toHaveBeenLastCalledWith(2);
    expect(h.onStart).not.toHaveBeenCalled();
    expect(choices(screen)[0]!.getAttribute('aria-pressed')).toBe('true');
    expect(choices(screen)[1]!.getAttribute('aria-pressed')).toBe('false');
    expect(choices(screen)[0]!.textContent).toBe('THE FULL LAP · about 8 minutes');
    tap('ArrowDown');
    tap('3');
    expect(h.onLaps).toHaveBeenLastCalledWith(3);
    expect(choices(screen)[0]!.getAttribute('aria-pressed')).toBe('true');
  });

  describe('a course with its own default number of laps', () => {
    const berkeleyLaps = (chosen: boolean, picked = 1) => {
      let laps = picked;
      let pickedByPlayer = chosen;
      return {
        ...handlers(),
        courses: (['winters', 'slice', 'berkeley'] as const).map((id) => ({
          id,
          labels: perCourse(id),
          laps: id === 'slice' ? [1] : [1, 2, 3],
          defaultLaps: id === 'berkeley' ? 2 : 1,
        })),
        selected: () => 'berkeley' as const,
        laps: () => laps,
        lapsChosen: () => pickedByPlayer,
        onLaps: vi.fn((n: number) => {
          laps = n;
          pickedByPlayer = true;
        }),
      };
    };

    it('shows Berkeley over two laps until the player picks, and the others over one', () => {
      const screen = titleScreen(berkeleyLaps(false));
      expect(lapButtons(screen).map((b) => b.getAttribute('aria-pressed'))).toEqual([
        'false',
        'true',
        'false',
      ]);
      expect(choices(screen)[2]!.textContent).toBe('BERKELEY HILLS · about 6 minutes');
      expect(choices(screen)[0]!.textContent).toBe('THE FULL LAP · about 4 minutes');
    });

    it('follows the pick from Winters to Berkeley: one lap there, two here, until the player picks', () => {
      const h = { ...berkeleyLaps(false), selected: () => 'winters' as const };
      const screen = titleScreen(h);
      document.body.replaceChildren(screen);
      expect(lapButtons(screen)[0]!.getAttribute('aria-pressed')).toBe('true');
      tap('ArrowDown');
      tap('ArrowDown');
      expect(lapButtons(screen)[1]!.getAttribute('aria-pressed')).toBe('true');
    });

    it('keeps the player pick once made, on every course', () => {
      const screen = titleScreen(berkeleyLaps(true, 1));
      expect(lapButtons(screen)[0]!.getAttribute('aria-pressed')).toBe('true');
      expect(choices(screen)[2]!.textContent).toBe('BERKELEY HILLS · about 3 minutes');
      lapButtons(screen)[2]!.click();
      expect(choices(screen)[2]!.textContent).toBe('BERKELEY HILLS · about 10 minutes');
    });
  });

  it('is absent from a game with no laps to pick', () => {
    expect(titleScreen(handlers()).querySelector('.laps')).toBeNull();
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

  it('is a corner button of the screen itself, in no row of the card, so it takes no height', () => {
    const screen = titleScreen(handlers());
    const button = sponsorsButton(screen)!;
    expect(COPY.sponsors).toBe('Sponsors');
    expect(button.parentElement).toBe(screen);
    expect(screen.querySelector('.title-card')!.contains(button)).toBe(false);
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
      const tiles = [...screen.querySelectorAll<HTMLElement>('[data-name]')].map(
        (t) => t.dataset['name'],
      );
      screen.remove();
      return { heading, tiles };
    };
    const winters = names('winters');
    expect(winters.heading).toBe('Dolce Vita Cycling sponsors');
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
