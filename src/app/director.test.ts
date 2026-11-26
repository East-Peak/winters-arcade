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
  let state = from;
  const shown: string[] = [];
  const hidden: number[] = [];
  const take = (step: Step): void => {
    state = step.state;
    shown.push(...step.show.map((b) => b.popup.key));
    hidden.push(...step.hide);
  };
  for (const popup of popups) take(offer(state, popup, now));
  take(advance(state, now));
  return { state, shown, hidden };
}
const bigs = (state: DirectorState) => state.shown.filter((b) => b.size === 'big');

describe('the callout director', () => {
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

  it('a boost pressed while another BIG is up still gets its banner when that comes down', () => {
    const chatter = run(idle, 0, say('sittingIn', 0));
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
    expect(nextDue(first.state)).toBe(1000 + BANNER_MS);
    expect(run(first.state, 1000 + BANNER_MS).state.shown).toHaveLength(0);
  });

  it('knows when it next needs looking at: a banner down, a message stale, the spacing over', () => {
    expect(nextDue(idle)).toBeNull();
    const held = run(idle, 0, say('kom', 0), say('grab', 0));
    expect(nextDue(held.state)).toBe(BANNER_MS);
  });
});
