// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { ANSWER_MS, ARGUE_WINDOW_MS, createRefBubble } from './bubble';
import { COPY, REF_YELL_REPEAT } from './copy';

describe("the ref's bubble once the player's race is over", () => {
  it('settle keeps the ref’s last line readable but takes the argument away', () => {
    const bubble = createRefBubble(vi.fn());
    bubble.yell(3);
    bubble.settle();
    expect(bubble.root.hidden).toBe(false);
    expect(bubble.root.querySelector('button')!.hidden).toBe(true);
    expect(bubble.canArgue).toBe(false);
    expect(bubble.argue()).toBe(false);
  });

  it('clicking the hidden argue button does nothing after settle', () => {
    const onArgue = vi.fn();
    const bubble = createRefBubble(onArgue);
    bubble.yell(1);
    bubble.settle();
    bubble.root.querySelector('button')!.click();
    expect(onArgue).not.toHaveBeenCalled();
  });

  it('a bust for a third close call in a minute says why in plain words', () => {
    const bubble = createRefBubble(vi.fn());
    bubble.yell(1, true);
    const said = bubble.root.querySelector('span')!.textContent!;
    expect(said).toBe(REF_YELL_REPEAT);
    expect(said).toMatch(/three/i);
    expect(said).toMatch(/minute/i);
    bubble.yell(1);
    expect(bubble.root.querySelector('span')!.textContent).not.toBe(REF_YELL_REPEAT);
  });

  it('a new yell brings the argue button back', () => {
    const bubble = createRefBubble(vi.fn());
    bubble.yell(1);
    bubble.settle();
    bubble.yell(2);
    expect(bubble.canArgue).toBe(true);
    expect(bubble.root.querySelector('button')!.hidden).toBe(false);
  });
});

/** A bubble on a clock the test moves by hand (play time, ms). */
function timed(touch = false) {
  let at = 1000;
  const onArgue = vi.fn();
  const bubble = createRefBubble(onArgue, { now: () => at, touch });
  return { bubble, onArgue, wait: (ms: number) => ((at += ms), bubble.tick()) };
}

describe('how long the ref can be argued with', () => {
  it('is a comfortable five seconds to find the button with a mouse', () => {
    expect(ARGUE_WINDOW_MS).toBe(5000);
  });

  it('the bubble outlasts the ref’s hold: let go, it can still be clicked', () => {
    const { bubble, onArgue, wait } = timed();
    bubble.yell(1);
    wait(1500);
    bubble.release();
    wait(2000);
    expect(bubble.root.hidden).toBe(false);
    bubble.root.querySelector('button')!.click();
    expect(onArgue).toHaveBeenCalledOnce();
    expect(bubble.root.querySelector('em')!.textContent).toMatch(/^You: /);
  });

  it('Space argues for the whole window, held or let go: one key, start to finish', () => {
    const { bubble, wait } = timed();
    bubble.yell(1);
    expect(bubble.canArgue).toBe(true);
    wait(1500);
    bubble.release();
    expect(bubble.canArgue).toBe(true);
    wait(ARGUE_WINDOW_MS - 1501);
    expect(bubble.canArgue).toBe(true);
  });

  it('Space is the boost again once the ref has been answered', () => {
    const { bubble } = timed();
    bubble.yell(1);
    bubble.release();
    expect(bubble.argue()).toBe(true);
    expect(bubble.canArgue).toBe(false);
    expect(bubble.argue()).toBe(false);
  });

  it('Space is the boost again once the window has passed unanswered', () => {
    const { bubble, wait } = timed();
    bubble.yell(1);
    bubble.release();
    wait(ARGUE_WINDOW_MS);
    expect(bubble.canArgue).toBe(false);
    expect(bubble.argue()).toBe(false);
  });

  it('goes away by itself when the window has passed, not before', () => {
    const { bubble, wait } = timed();
    bubble.yell(1);
    bubble.release();
    wait(ARGUE_WINDOW_MS - 1);
    expect(bubble.root.hidden).toBe(false);
    wait(1);
    expect(bubble.root.hidden).toBe(true);
  });

  it('a late argument still leaves the ref’s answer up long enough to read', () => {
    const { bubble, wait } = timed();
    bubble.yell(1);
    wait(ARGUE_WINDOW_MS - 100);
    expect(bubble.argue()).toBe(true);
    wait(ANSWER_MS - 1);
    expect(bubble.root.hidden).toBe(false);
    wait(1);
    expect(bubble.root.hidden).toBe(true);
  });

  it('an early argument does not cut the bubble short', () => {
    const { bubble, wait } = timed();
    bubble.yell(1);
    bubble.argue();
    wait(ARGUE_WINDOW_MS - 1);
    expect(bubble.root.hidden).toBe(false);
  });

  it('a new yell starts the window again', () => {
    const { bubble, wait } = timed();
    bubble.yell(1);
    bubble.release();
    wait(4000);
    bubble.yell(2);
    wait(4000);
    expect(bubble.canArgue).toBe(true);
  });

  it('a settled bubble (disqualified) stays up to be read however long it takes', () => {
    const { bubble, wait } = timed();
    bubble.yell(3);
    bubble.settle();
    bubble.release();
    wait(60_000);
    expect(bubble.root.hidden).toBe(false);
    expect(bubble.canArgue).toBe(false);
  });
});

describe('on a touch screen the thumb button argues, so the bubble does not linger', () => {
  it('comes down when the ref lets go, as it always did: the thumb button boosts again', () => {
    const { bubble } = timed(true);
    bubble.yell(1);
    expect(bubble.canArgue).toBe(true);
    bubble.release();
    expect(bubble.root.hidden).toBe(true);
    expect(bubble.canArgue).toBe(false);
    expect(bubble.argue()).toBe(false);
  });

  it('a disqualified rider’s bubble still stays to be read', () => {
    const { bubble } = timed(true);
    bubble.yell(3);
    bubble.settle();
    bubble.release();
    expect(bubble.root.hidden).toBe(false);
  });
});

describe('the argue button names its key, where there is a keyboard', () => {
  const cap = (root: HTMLElement) => root.querySelector('button kbd');

  it('says Space, and goes on saying it after the ref lets go', () => {
    const { bubble } = timed();
    bubble.yell(1);
    expect(cap(bubble.root)!.textContent).toBe(COPY.argueKey);
    bubble.release();
    expect(cap(bubble.root)!.textContent).toBe(COPY.argueKey);
    expect(COPY.argueKey).toBe('SPACE');
  });

  it('the key cap is for the eye: the button is still read as ARGUE', () => {
    const { bubble } = timed();
    bubble.yell(1);
    expect(cap(bubble.root)!.getAttribute('aria-hidden')).toBe('true');
    expect(bubble.root.querySelector('button')!.getAttribute('aria-keyshortcuts')).toBe(
      'Space Enter',
    );
  });

  it('names no key on a touch screen: the thumb button already says ARGUE', () => {
    const { bubble } = timed(true);
    bubble.yell(1);
    expect(cap(bubble.root)).toBeNull();
    expect(bubble.root.querySelector('button')!.textContent).toBe(COPY.argue);
  });
});
