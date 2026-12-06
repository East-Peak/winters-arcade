import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KITS } from '../render/palette';
import { createPauseClock, createTimers } from '../ui/timers';
import { BANNER_MS, PACING_MS, POLICY, type PopupKey } from './calloutPolicy';
import { createPresenter, kitAccent, type BannerView } from './presenter';
import type { Popup } from './raceEffects';

const say = (key: PopupKey, rider?: number, extra: Partial<Popup> = {}): Popup => ({
  key,
  source: 'race',
  text: `text of ${key}`,
  ...(rider === undefined ? {} : { rider }),
  ...extra,
});

/** A presenter on the real pausable timers and the real pause clock, over a view that keeps score. */
function setup(toastsBesideBig = true) {
  const clock = createPauseClock(() => performance.now());
  const timers = createTimers();
  const up = new Map<number, { text: string; size: string; accent?: string; tone?: string }>();
  const log: string[] = [];
  const view: BannerView = {
    show: (b) => {
      up.set(b.id, b);
      log.push(`show:${b.text}`);
    },
    hide: (id) => {
      up.delete(id);
    },
    clear: () => {
      up.clear();
      log.push('clear');
    },
    pause: () => undefined,
    resume: () => undefined,
  };
  const voiced: string[] = [];
  const presenter = createPresenter({
    view,
    now: () => clock.now(),
    timers,
    accent: kitAccent,
    toastsBesideBig: () => toastsBesideBig,
    voice: (line) => voiced.push(line),
  });
  const present = (popup: Popup) => presenter.present(popup, clock.now());
  const texts = () => [...up.values()].map((b) => b.text);
  const bigs = () => [...up.values()].filter((b) => b.size === 'big');
  return { presenter, present, clock, timers, up, texts, bigs, log, voiced };
}

describe('the presenter in front of the director', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('puts the words up unchanged, and one BIG when two land in the same step', () => {
    const t = setup();
    t.present(say('grab', 0));
    t.present(say('kom', 0));
    vi.advanceTimersByTime(5);
    expect(t.texts()).toEqual(['text of kom']);
    expect(t.bigs()).toHaveLength(1);
  });

  it('never shows zero: the BIG that lost the beat is either shown later or expired, not lost silently', () => {
    const t = setup();
    t.present(say('closeCall', 0));
    t.present(say('grab', 0));
    vi.advanceTimersByTime(5);
    expect(t.texts()).toEqual(['text of closeCall']);
    vi.advanceTimersByTime(BANNER_MS);
    expect(t.texts()).toEqual(['text of grab']);
    vi.advanceTimersByTime(BANNER_MS);
    expect(t.up.size).toBe(0);
  });

  it('takes a BIG down after BANNER_MS, and a waiting one is dropped at its expiry', () => {
    const t = setup();
    t.present(say('kom', 0));
    t.present(say('grab', 0));
    vi.advanceTimersByTime(BANNER_MS + 5);
    expect(t.up.size).toBe(0);
    vi.advanceTimersByTime(POLICY.grab.expiryMs);
    expect(t.up.size).toBe(0);
    expect(t.log).toEqual(['show:text of kom']);
  });

  it('a toast wears the kit of the rider it is about', () => {
    const t = setup();
    t.present(say('windUp', 3, { tone: 'cool' }));
    vi.advanceTimersByTime(5);
    const toast = [...t.up.values()][0];
    expect(toast?.size).toBe('toast');
    expect(toast?.accent).toBe(`#${KITS[3]!.jersey.toString(16).padStart(6, '0')}`);
  });

  it('a BIG, and a toast about nobody, carry no kit colour', () => {
    const t = setup();
    t.present(say('grab', 0));
    t.present(say('feedAhead'));
    vi.advanceTimersByTime(5);
    expect([...t.up.values()].map((b) => b.accent)).toEqual([undefined, undefined]);
  });

  it('hands over the voice line on the same beat as the banner, and not before', () => {
    const t = setup();
    t.present(say('kom', 0, { voice: 'And he goes!' }));
    t.present(say('grab', 0, { voice: 'Bottle!' }));
    expect(t.voiced).toEqual([]);
    vi.advanceTimersByTime(5);
    expect(t.voiced).toEqual(['And he goes!']);
  });

  it.each(['restart', 'quit', 'dq', 'newRace'] as const)(
    'cancel(%s) takes down what is up and what is waiting',
    (reason) => {
      const t = setup();
      t.present(say('kom', 0));
      t.present(say('closeCall', 0));
      t.present(say('windUp', 2));
      vi.advanceTimersByTime(5);
      t.presenter.cancel(reason);
      expect(t.up.size).toBe(0);
      vi.advanceTimersByTime(PACING_MS);
      expect(t.up.size).toBe(0);
      expect(t.log.filter((l) => l.startsWith('show:'))).toHaveLength(2);
    },
  );

  it('after a cancel the next race starts clean: no spacing carried over', () => {
    const t = setup();
    t.present(say('kom', 0));
    vi.advanceTimersByTime(5);
    t.presenter.cancel('restart');
    t.present(say('kom', 0));
    vi.advanceTimersByTime(5);
    expect(t.texts()).toEqual(['text of kom']);
  });

  it('holds still under the pause menu: queue timing, spacing and expiry stop, then carry on', () => {
    const t = setup();
    t.present(say('kom', 0));
    t.present(say('grab', 0));
    vi.advanceTimersByTime(600);
    t.presenter.pause();
    t.clock.pause();
    vi.advanceTimersByTime(60_000);
    expect(t.texts()).toEqual(['text of kom']);
    t.clock.resume();
    t.presenter.resume();
    vi.advanceTimersByTime(BANNER_MS - 600 - 5);
    expect(t.texts()).toEqual(['text of kom']);
    vi.advanceTimersByTime(10);
    // The kom has come down; grab was held for spacing and has used up none of its life under the menu.
    expect(t.up.size).toBe(0);
    vi.advanceTimersByTime(POLICY.grab.expiryMs);
    expect(t.up.size).toBe(0);
  });

  it('a waiting message does not expire while paused', () => {
    const t = setup();
    t.present(say('closeCall', 0));
    t.present(say('yellowLine', 0));
    vi.advanceTimersByTime(900);
    t.presenter.pause();
    t.clock.pause();
    vi.advanceTimersByTime(60_000);
    t.clock.resume();
    t.presenter.resume();
    vi.advanceTimersByTime(BANNER_MS);
    expect(t.texts()).toEqual(['text of yellowLine']);
  });

  it('after a cancel, a different lower-priority paced message is up at once: no spacing carried over', () => {
    const t = setup();
    t.present(say('kom', 0));
    vi.advanceTimersByTime(5);
    t.presenter.cancel('restart');
    t.present(say('sittingIn', 0));
    vi.advanceTimersByTime(5);
    expect(t.texts()).toEqual(['text of sittingIn']);
  });

  it('a paced message held for the spacing goes up the moment the spacing ends', () => {
    const t = setup();
    t.present(say('grab', 0));
    vi.advanceTimersByTime(9000);
    t.present(say('pickup', 0));
    vi.advanceTimersByTime(PACING_MS - 9000 - 5);
    expect(t.up.size).toBe(0);
    vi.advanceTimersByTime(10);
    expect(t.texts()).toEqual(['text of pickup']);
  });

  it('on a short screen a toast waits for the BIG to clear, then shows', () => {
    const t = setup(false);
    t.present(say('kom', 0));
    t.present(say('windUp', 2));
    vi.advanceTimersByTime(5);
    expect(t.texts()).toEqual(['text of kom']);
    vi.advanceTimersByTime(BANNER_MS);
    expect(t.texts()).toEqual(['text of windUp']);
  });

  it('while a warning holds the slot, a second one waits on the banner, not on a spin of zero-delay timers', () => {
    const t = setup();
    const after = vi.spyOn(t.timers, 'after');
    t.present(say('kom', 0));
    vi.advanceTimersByTime(12_000);
    t.present(say('closeCall', 0));
    t.present(say('yellowLine', 0));
    after.mockClear();
    vi.advanceTimersByTime(BANNER_MS - 10);
    expect(t.texts()).toEqual(['text of closeCall']);
    expect(after.mock.calls.length).toBeLessThanOrEqual(2);
    vi.advanceTimersByTime(20);
    expect(t.texts()).toEqual(['text of yellowLine']);
  });

  it('a toast for a rider past the last kit still wears a kit', () => {
    expect(kitAccent(KITS.length + 1)).toBe(kitAccent(1));
  });

  it("is the jersey of the field's own kits when the field is bigger than the six", () => {
    const field = [...KITS, { jersey: 0x2f5fe0, shorts: 0, helmet: 0xffffff }];
    expect(kitAccent(6, field)).toBe('#2f5fe0');
    expect(kitAccent(1, field)).toBe(kitAccent(1));
  });
});
