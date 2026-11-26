// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHud, type HudState } from './hud';

const base: HudState = {
  place: 3,
  riders: 6,
  time: 12.34,
  penaltySeconds: 0,
  legs: 0.6,
  legsState: 'cruising',
  boosts: 3,
  boostSlots: 5,
  stack: 0,
  action: 'attack',
};
const pips = (hud: ReturnType<typeof createHud>): string[] =>
  [...hud.root.querySelectorAll('.hud-pips u')].map((u) => u.className || 'ready');

describe('HUD', () => {
  it('keeps Legs and boosts apart: the Legs bar up top, the boosts in their own module', () => {
    const hud = createHud();
    hud.update(base);
    expect(hud.root.querySelector('.hud-legs .hud-pips')).toBeNull();
    expect(hud.root.querySelector('.hud-boosts .hud-pips')).not.toBeNull();
    expect(hud.root.querySelector('.hud-boosts')!.textContent).toContain('BOOSTS');
    expect(hud.root.querySelector<HTMLElement>('.hud-bar i')!.style.width).toBe('60%');
  });

  it('shows boosts in hand out of the carry limit', () => {
    const hud = createHud();
    hud.update(base);
    expect(pips(hud)).toEqual(['ready', 'ready', 'ready', 'spent', 'spent']);
    hud.update({ ...base, boosts: 5 });
    expect(pips(hud)).toEqual(['ready', 'ready', 'ready', 'ready', 'ready']);
  });

  it('shows stacked boosts alight, with the stack count', () => {
    const hud = createHud();
    hud.update({ ...base, boosts: 1, stack: 2 });
    expect(pips(hud)).toEqual(['lit', 'lit', 'ready', 'spent', 'spent']);
    expect(hud.root.querySelector('.hud-stack')!.textContent).toBe('×2');
    hud.update({ ...base, boosts: 2, stack: 1 });
    expect(hud.root.querySelector('.hud-stack')!.textContent).toBe('');
  });

  it('says what the Legs are doing', () => {
    const hud = createHud();
    const label = (): string => hud.root.querySelector('.hud-legs-label')!.textContent ?? '';
    hud.update({ ...base, legsState: 'pushing' });
    expect(label()).toBe('LEGS · PUSHING');
    hud.update({ ...base, legsState: 'easing' });
    expect(label()).toBe('LEGS · EASING');
    hud.update({ ...base, legsState: 'drafting' });
    expect(label()).toBe('LEGS · DRAFT');
    hud.update({ ...base, legsState: 'empty' });
    expect(label()).toBe('LEGS · EMPTY');
  });

  it('names what Space does right now: boost or argue', () => {
    const hud = createHud();
    const hint = (): string => hud.root.querySelector('.hud-hint')!.textContent ?? '';
    hud.update(base);
    expect(hint()).toBe('SPACEBOOST');
    hud.update({ ...base, action: 'argue' });
    expect(hint()).toBe('SPACEARGUE');
    hud.update({ ...base, action: 'none' });
    expect(hud.root.querySelector('.hud-hint')!.classList.contains('off')).toBe(true);
  });

  it('does not touch the DOM when nothing changed', () => {
    const hud = createHud();
    hud.update(base);
    const before = hud.root.querySelector('.hud-pips')!.firstElementChild;
    hud.update({ ...base });
    expect(hud.root.querySelector('.hud-pips')!.firstElementChild).toBe(before);
  });

  it('shows the place, clock and penalty', () => {
    const hud = createHud();
    hud.update({ ...base, penaltySeconds: 5 });
    expect(hud.root.querySelector('.hud-place')!.textContent).toBe('3/6');
    expect(hud.root.querySelector('.hud-clock')!.textContent).toBe('0:12.3+5 SEC');
  });

  it('can clear its pop-ups: a disqualification must not sit above "back in the race"', () => {
    const hud = createHud();
    hud.popup('+5 seconds · back in the race', 'warn');
    hud.popup('Another');
    hud.clearPopups();
    expect(hud.root.querySelectorAll('.popup')).toHaveLength(0);
    hud.popup('after');
    expect(hud.root.querySelectorAll('.popup')).toHaveLength(1);
  });

  describe('while the game is paused', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('a pop-up keeps the time it had left, and does not use it up under the pause menu', () => {
      const hud = createHud();
      hud.popup('Bottle!');
      vi.advanceTimersByTime(1000);
      hud.pause();
      vi.advanceTimersByTime(30_000);
      expect(hud.root.querySelectorAll('.popup')).toHaveLength(1);
      hud.resume();
      vi.advanceTimersByTime(800);
      expect(hud.root.querySelectorAll('.popup')).toHaveLength(1);
      vi.advanceTimersByTime(200);
      expect(hud.root.querySelectorAll('.popup')).toHaveLength(0);
    });

    it('freezes the pop-up animation too, and lets it run again on resume', () => {
      const hud = createHud();
      hud.pause();
      expect(hud.root.classList.contains('paused')).toBe(true);
      hud.resume();
      expect(hud.root.classList.contains('paused')).toBe(false);
    });

    it('clearing takes the pop-ups down and cancels their timers', () => {
      const hud = createHud();
      hud.popup('one');
      hud.clearPopups();
      hud.popup('two');
      vi.advanceTimersByTime(1500);
      // The first pop-up's timer must not take "two" down early.
      expect(hud.root.querySelectorAll('.popup')).toHaveLength(1);
      vi.advanceTimersByTime(500);
      expect(hud.root.querySelectorAll('.popup')).toHaveLength(0);
    });
  });
});
