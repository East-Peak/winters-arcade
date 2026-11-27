import { describe, expect, it } from 'vitest';
import { BANNER_MS, MAX_TOASTS, PACING_MS, POLICY, type PopupKey } from './calloutPolicy';
import { advance, idle, nextDue, offer, type DirectorState, type Step } from './director';
import type { Popup } from './raceEffects';

const say = (key: PopupKey, rider?: number): Popup => ({
  key,
  source: 'race',
  text: key,
  ...(rider === undefined ? {} : { rider }),
});

/** Offer `popups` at `now`; the state after, and every banner shown or hidden on the way. */
function run(from: DirectorState, now: number, ...popups: Popup[]) {
  return runOn(true, from, now, ...popups);
}
/** The same, on a screen with (`beside`) or without room for a toast beside a BIG. */
function runOn(beside: boolean, from: DirectorState, now: number, ...popups: Popup[]) {
  let state = from;
  const shown: string[] = [];
  const hidden: number[] = [];
  const take = (step: Step): void => {
    state = step.state;
    shown.push(...step.show.map((b) => b.popup.key));
    hidden.push(...step.hide);
  };
  for (const popup of popups) take(offer(state, popup, now));
  take(advance(state, now, beside));
  return { state, shown, hidden };
}
const bigs = (state: DirectorState) => state.shown.filter((b) => b.size === 'big');

describe('the callout director', () => {
  it('never loses a boost press behind the crosswind cue: the press takes its place', () => {
    const cue = run(idle, 0, say('crosswind', 0));
    expect(cue.shown).toEqual(['crosswind']);
    const press = run(cue.state, 200, say('attack', 0));
    expect(press.shown).toEqual(['attack']);
    expect(bigs(press.state).map((b) => b.popup.key)).toEqual(['attack']);
  });

  it('shows one BIG at a time: of two that land together, the more important goes first', () => {
    const { state, shown } = run(idle, 0, say('grab', 0), say('kom', 0));
    expect(shown).toEqual(['kom']);
    expect(bigs(state)).toHaveLength(1);
  });

  it('the other follows once the first is down, if it is not paced out or stale', () => {
    // An unpaced warning and a paced reward together: no spacing between them.
    const first = run(idle, 0, say('grab', 0), say('closeCall', 0));
    expect(first.shown).toEqual(['closeCall']);
    const later = run(first.state, BANNER_MS);
    expect(later.shown).toEqual(['grab']);
    expect(later.hidden).toHaveLength(1);
  });

  it('a BIG held for spacing waits, and is dropped when it goes stale', () => {
    const first = run(idle, 0, say('kom', 0), say('grab', 0));
    const down = run(first.state, BANNER_MS);
    expect(down.shown).toEqual([]);
    expect(down.state.waiting).toHaveLength(1);
    const stale = run(down.state, POLICY.grab.expiryMs);
    expect(stale.shown).toEqual([]);
    expect(stale.state.waiting).toHaveLength(0);
  });

  it('keeps the spacing between paced BIGs, then lets the next through', () => {
    const first = run(idle, 0, say('grab', 0));
    // A reward of the same rank, arriving soon after, waits and is gone before the spacing ends.
    const soon = run(first.state, 2000, say('pickup', 0));
    expect(soon.shown).toEqual([]);
    const after = run(soon.state, PACING_MS + 1, say('pickup', 0));
    expect(after.shown).toEqual(['pickup']);
  });

  it('a paced message that outranks the last one shown does not wait out the spacing', () => {
    const first = run(idle, 0, say('sittingIn', 0));
    const next = run(first.state, BANNER_MS + 100, say('grab', 0));
    expect(next.shown).toEqual(['grab']);
  });

  it('warnings are never starved for 10 s behind a trivial BIG', () => {
    for (const warning of ['closeCall', 'yellowLine', 'lastKilometre'] as const) {
      const trivial = run(idle, 0, say('sittingIn', 0));
      const arrived = run(trivial.state, 300, say(warning, 0));
      // Behind the banner on screen, never the spacing: up when it comes down.
      const up = run(arrived.state, BANNER_MS);
      expect(up.shown).toEqual([warning]);
    }
  });

  it('a boost pressed under a warning still gets its banner when that comes down', () => {
    const chatter = run(idle, 0, say('closeCall', 0));
    const pressed = run(chatter.state, 100, say('attack', 0));
    expect(pressed.shown).toEqual([]);
    expect(run(pressed.state, BANNER_MS).shown).toEqual(['attack']);
  });

  it('an unpaced banner neither waits on the spacing nor starts it', () => {
    const boost = run(idle, 0, say('attack', 0));
    const bottle = run(boost.state, BANNER_MS + 10, say('grab', 0));
    expect(bottle.shown).toEqual(['grab']);
    const boostAgain = run(bottle.state, BANNER_MS * 2 + 20, say('attack', 0));
    expect(boostAgain.shown).toEqual(['attack']);
  });

  it('a message about the same thing replaces the one showing, in place: boost to double boost', () => {
    const first = run(idle, 0, say('attack', 0));
    const second = run(first.state, 400, say('attack', 0));
    expect(second.shown).toEqual(['attack']);
    expect(second.hidden).toEqual([first.state.shown[0]?.id]);
    expect(bigs(second.state)).toHaveLength(1);
  });

  it('a newer message about the same thing replaces the one still waiting', () => {
    const first = run(idle, 0, say('closeCall', 0), say('attack', 0));
    const second = run(first.state, 300, say('attack', 0));
    expect(second.state.waiting).toHaveLength(1);
    expect(second.state.waiting[0]?.expiresAt).toBe(300 + POLICY.attack.expiryMs);
  });

  it('other riders are toasts: one at a time, beside a BIG, never in its way', () => {
    const { state, shown } = run(
      idle,
      0,
      say('grab', 0),
      say('windUp', 2),
      say('windUp', 3),
      say('windUp', 4),
    );
    expect(shown).toEqual(['grab', 'windUp']);
    expect(bigs(state)).toHaveLength(1);
    expect(state.shown.filter((b) => b.size === 'toast')).toHaveLength(MAX_TOASTS);
    expect(state.waiting).toHaveLength(2);
  });

  it('the same event is a BIG for the player and a toast for another rider', () => {
    expect(bigs(run(idle, 0, say('kom', 0)).state)).toHaveLength(1);
    expect(bigs(run(idle, 0, say('kom', 3)).state)).toHaveLength(0);
    expect(run(idle, 0, say('pickup', 2)).state.shown[0]?.size).toBe('toast');
  });

  it('a banner comes down after BANNER_MS, and no later than that', () => {
    const first = run(idle, 1000, say('grab', 0));
    expect(first.state.shown[0]?.until).toBe(1000 + BANNER_MS);
    expect(BANNER_MS).toBeLessThan(1200);
    expect(nextDue(first.state, 1000)).toBe(1000 + BANNER_MS);
    expect(run(first.state, 1000 + BANNER_MS).state.shown).toHaveLength(0);
  });

  it('knows when it next needs looking at: a banner down, a message stale, the spacing over', () => {
    expect(nextDue(idle, 0)).toBeNull();
    const held = run(idle, 0, say('kom', 0), say('grab', 0));
    expect(nextDue(held.state, 0)).toBe(BANNER_MS);
  });

  it('never asks to be woken at a time already past while it is only waiting on the banner slot', () => {
    const reward = run(idle, 0, say('kom', 0));
    // Twelve seconds on, the spacing is long over; two warnings arrive and one must wait for the slot.
    const later = run(reward.state, 12_000, say('closeCall', 0), say('yellowLine', 0));
    expect(later.state.waiting).toHaveLength(1);
    expect(nextDue(later.state, 12_000)).toBe(12_000 + BANNER_MS);
  });

  it('still wakes at the end of the spacing for a paced BIG that is held for it', () => {
    const reward = run(idle, 0, say('kom', 0));
    const held = run(reward.state, 9000, say('grab', 0));
    expect(held.state.waiting).toHaveLength(1);
    expect(nextDue(held.state, 9000)).toBe(PACING_MS);
  });

  describe('a message about what is up takes its place', () => {
    it('Boost, a close call waiting, Double, Triple: the close call is up by 1100 ms', () => {
      let r = run(idle, 0, say('attack', 0));
      r = run(r.state, 100, say('closeCall', 0));
      r = run(r.state, 800, say('attack', 0));
      // The replacement swapped the text but kept the old end: the warning outranks it.
      expect(r.state.shown[0]?.until).toBe(BANNER_MS);
      r = run(r.state, 1000, say('attack', 0));
      expect(r.state.shown[0]?.until).toBe(BANNER_MS);
      r = run(r.state, BANNER_MS);
      expect(r.shown).toEqual(['closeCall']);
    });

    it('with nothing waiting that outranks it, a replacement runs its full time', () => {
      const first = run(idle, 0, say('attack', 0));
      const second = run(first.state, 800, say('attack', 0));
      expect(second.state.shown[0]?.until).toBe(800 + BANNER_MS);
    });
  });

  describe("the player's own button", () => {
    it('replaces a showing paced BIG of lower priority at once', () => {
      const chatter = run(idle, 0, say('sittingIn', 0));
      const pressed = run(chatter.state, 100, say('attack', 0), say('grab', 0));
      expect(pressed.shown).toEqual(['attack']);
      expect(pressed.hidden).toEqual([chatter.state.shown[0]?.id]);
      expect(bigs(pressed.state)).toHaveLength(1);
      // The bottle follows once the boost banner is down.
      expect(run(pressed.state, 100 + BANNER_MS).shown).toEqual(['grab']);
    });

    it('does not pre-empt a warning, nor a BIG that outranks it', () => {
      for (const up of ['closeCall', 'kom'] as const) {
        const showing = run(idle, 0, say(up, 0));
        const pressed = run(showing.state, 100, say('attack', 0));
        expect(pressed.shown).toEqual([]);
        expect(pressed.hidden).toEqual([]);
      }
    });
  });

  describe('a short screen with no room for a toast beside a BIG', () => {
    it('a toast waits for the BIG to clear, and is dropped at its own expiry', () => {
      const big = runOn(false, idle, 0, say('kom', 0), say('windUp', 2));
      expect(big.shown).toEqual(['kom']);
      expect(runOn(false, big.state, BANNER_MS).shown).toEqual(['windUp']);
      const stale = runOn(false, big.state, POLICY.windUp.expiryMs + 1);
      expect(stale.shown).toEqual([]);
    });

    it('a BIG that arrives under a toast takes it down', () => {
      const toast = runOn(false, idle, 0, say('windUp', 2));
      const big = runOn(false, toast.state, 200, say('closeCall', 0));
      expect(big.shown).toEqual(['closeCall']);
      expect(big.hidden).toEqual([toast.state.shown[0]?.id]);
    });

    it('with room, the toast shows beside the BIG', () => {
      expect(runOn(true, idle, 0, say('kom', 0), say('windUp', 2)).shown).toEqual([
        'kom',
        'windUp',
      ]);
    });
  });

  it('an equal-priority paced message does not outrank the last one: sitting in twice inside 10 s', () => {
    const first = run(idle, 0, say('sittingIn', 0));
    const second = run(first.state, BANNER_MS + 100, say('sittingIn', 0));
    expect(second.shown).toEqual([]);
  });
});
