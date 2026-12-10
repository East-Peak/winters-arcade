import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRace } from '../game/race';
import type { Race, RaceEvent } from '../game/types';
import { firstOccurrence, loadTrack } from '../track';
import { createPauseClock, createTimers } from '../ui/timers';
import { applyReaction, type EffectPorts } from './applyReaction';
import { BANNER_MS } from './calloutPolicy';
import { createPresenter, kitAccent } from './presenter';
import { createRaceReactions } from './raceEffects';

const track = loadTrack('slice');
const base = createRace(track);
const occ = firstOccurrence(track.course, 'kom').occurrence;

/** A scripted race: events go through the real reactions, the real applier and the real director. */
function script() {
  const clock = createPauseClock(() => performance.now());
  const shown: { at: number; text: string; size: string; accent?: string }[] = [];
  const up = new Map<number, { size: string }>();
  let mostBigs = 0;
  const presenter = createPresenter({
    view: {
      show: (b) => {
        shown.push({ at: Math.round(clock.now()), ...b });
        up.set(b.id, b);
        mostBigs = Math.max(mostBigs, [...up.values()].filter((x) => x.size === 'big').length);
      },
      hide: (id) => void up.delete(id),
      clear: () => void up.clear(),
      pause: () => undefined,
      resume: () => undefined,
    },
    now: () => clock.now(),
    timers: createTimers(),
    accent: kitAccent,
  });
  const ports: EffectPorts = {
    audio: { event: () => undefined, setHurry: () => undefined },
    tracker: { track: () => undefined },
    bubble: { yell: () => undefined, release: () => undefined },
    presenter,
    now: () => clock.now(),
  };
  const reactions = createRaceReactions(track);
  const race: Race = { ...base, time: 5 };
  return {
    shown,
    presenter,
    /** These events happen in one step. */
    step: (...events: RaceEvent[]) => {
      for (const e of events) applyReaction(reactions.react(e, race), ports);
    },
    /** Let play time run, ms, sampling how many BIGs are up every 20 ms. */
    play: (ms: number) => {
      for (let t = 0; t < ms; t += 20) {
        vi.advanceTimersByTime(20);
        mostBigs = Math.max(mostBigs, [...up.values()].filter((x) => x.size === 'big').length);
      }
    },
    mostBigs: () => mostBigs,
    onScreen: () => up.size,
  };
}

describe('a scripted race through the callout director', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('two BIG-worthy events in one step show exactly one BIG first, never zero, never two', () => {
    const race = script();
    race.step(
      { type: 'grab', rider: 0, boost: true, occurrence: occ },
      { type: 'kom', rider: 0, boost: true, occurrence: occ },
    );
    race.play(15_000);
    expect(race.shown.length).toBeGreaterThanOrEqual(1);
    expect(race.shown[0]?.text).toBe('KOM! +1 match');
    expect(race.mostBigs()).toBe(1);
    // The bottle was held for the spacing and has gone stale: later or expired, not on top.
    expect(race.shown.map((s) => s.text)).toEqual(['KOM! +1 match']);
  });

  it('a warning that lands with a reward goes first, and the reward follows it', () => {
    const race = script();
    race.step({ type: 'grab', rider: 0, boost: true, occurrence: occ }, { type: 'closeCall' });
    race.play(5000);
    expect(race.shown.map((s) => s.text)).toEqual([
      'Over the center line · close call',
      'Bottle! Legs up · +1 match',
    ]);
    expect(race.mostBigs()).toBe(1);
    expect(race.shown[1]!.at - race.shown[0]!.at).toBeGreaterThanOrEqual(BANNER_MS);
  });

  it('1 km to go is not starved by a trivial banner a moment before it', () => {
    const race = script();
    race.step({ type: 'sittingIn' });
    race.play(300);
    race.step({ type: 'lastKilometre', occurrence: occ });
    race.play(3000);
    expect(race.shown.map((s) => s.text)).toEqual(['Sitting in · legs coming back', '1 km to go!']);
    expect(race.shown[1]!.at).toBeLessThanOrEqual(BANNER_MS + 100);
  });

  it('boost, double, triple on rapid presses each read in turn, on one BIG', () => {
    const race = script();
    const boost = (stack: number): void => {
      // The reactions count the boosts alight from the race's own effort.
      const r = createRaceReactions(track).react(
        { type: 'attack', rider: 0 },
        {
          ...base,
          riders: base.riders.map((rd, i) =>
            i === 0 ? { ...rd, effort: { ...rd.effort, stack } } : rd,
          ),
        },
      );
      for (const p of r.popups) race.presenter.present(p, performance.now());
    };
    boost(1);
    race.play(300);
    boost(2);
    race.play(300);
    boost(3);
    race.play(2000);
    expect(race.shown.map((s) => s.text)).toEqual([
      'Burning a match',
      'Burning two matches',
      'Burning three matches',
    ]);
    expect(race.mostBigs()).toBe(1);
  });

  it('other riders are toasts in their own kit, and do not take the BIG slot', () => {
    const race = script();
    race.step({ type: 'kom', rider: 0, boost: true, occurrence: occ });
    // Rider 2 is not near the summit news range unless close; ask for a pop-up the reactions allow.
    const near = { ...base, time: 5 };
    const toast = createRaceReactions(track).react({ type: 'windUp', rider: 1 }, near);
    for (const p of toast.popups) race.presenter.present(p, performance.now());
    race.play(100);
    expect(race.shown.map((s) => s.size)).toEqual(['big', 'toast']);
    expect(race.shown[1]?.accent).toBe(kitAccent(1));
  });

  it('a DQ takes everything queued and showing down, and nothing comes back', () => {
    const race = script();
    race.step({ type: 'kom', rider: 0, boost: true, occurrence: occ }, { type: 'closeCall' });
    race.play(100);
    race.step({ type: 'disqualified' });
    expect(race.onScreen()).toBe(0);
    race.play(5000);
    expect(race.onScreen()).toBe(0);
    expect(race.shown).toHaveLength(1);
  });
});

describe('the words are the words they always were', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Today's copy, written out: the director must never rewrite it. */
  const TODAY = {
    feedAhead: 'Feed zone · keep right for a bottle',
    missedBottle: 'Missed the bottle',
    lastKilometre: '1 km to go!',
    crash: 'Hay bale! Oof.',
    sittingIn: 'Sitting in · legs coming back',
    closeCall: 'Over the center line · close call',
    released: '+1 second · back in the race',
    pickup: 'Matchbook · +1 match',
  } as const;

  it.each(Object.entries(TODAY) as [keyof typeof TODAY, string][])('%s says %j', (key, text) => {
    const events: Record<keyof typeof TODAY, RaceEvent> = {
      feedAhead: { type: 'feedAhead', occurrence: occ },
      missedBottle: { type: 'missedBottle', occurrence: occ },
      lastKilometre: { type: 'lastKilometre', occurrence: occ },
      crash: { type: 'crash', rider: 0 },
      sittingIn: { type: 'sittingIn' },
      closeCall: { type: 'closeCall' },
      released: { type: 'released' },
      pickup: { type: 'pickup', rider: 0, index: 0, occurrence: occ },
    };
    const race = script();
    race.step(events[key]);
    race.play(100);
    expect(race.shown.map((s) => s.text)).toEqual([text]);
  });
});
