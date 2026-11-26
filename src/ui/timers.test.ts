import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPauseClock, createTimers } from './timers';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('timers that can be held', () => {
  it('fire after their delay, like setTimeout', () => {
    const timers = createTimers();
    const fn = vi.fn();
    timers.after(fn, 1000);
    vi.advanceTimersByTime(999);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledOnce();
  });

  it('stand still while paused and finish what was left when resumed', () => {
    const timers = createTimers();
    const fn = vi.fn();
    timers.after(fn, 1000);
    vi.advanceTimersByTime(400);
    timers.pause();
    vi.advanceTimersByTime(60_000);
    expect(fn).not.toHaveBeenCalled();
    timers.resume();
    vi.advanceTimersByTime(599);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledOnce();
  });

  it('a timer set while paused starts running only on resume', () => {
    const timers = createTimers();
    const fn = vi.fn();
    timers.pause();
    timers.after(fn, 500);
    vi.advanceTimersByTime(5000);
    expect(fn).not.toHaveBeenCalled();
    timers.resume();
    vi.advanceTimersByTime(500);
    expect(fn).toHaveBeenCalledOnce();
  });

  it('can be cancelled one by one, and all at once', () => {
    const timers = createTimers();
    const a = vi.fn();
    const b = vi.fn();
    const c = vi.fn();
    const cancelA = timers.after(a, 100);
    timers.after(b, 100);
    cancelA();
    vi.advanceTimersByTime(100);
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledOnce();
    timers.after(c, 100);
    timers.clear();
    vi.advanceTimersByTime(1000);
    expect(c).not.toHaveBeenCalled();
  });

  it('clearing while paused leaves nothing to fire on resume', () => {
    const timers = createTimers();
    const fn = vi.fn();
    timers.after(fn, 100);
    timers.pause();
    timers.clear();
    timers.resume();
    vi.advanceTimersByTime(1000);
    expect(fn).not.toHaveBeenCalled();
  });

  it('pausing twice does not lose time', () => {
    const timers = createTimers();
    const fn = vi.fn();
    timers.after(fn, 1000);
    vi.advanceTimersByTime(300);
    timers.pause();
    vi.advanceTimersByTime(100);
    timers.pause();
    timers.resume();
    vi.advanceTimersByTime(700);
    expect(fn).toHaveBeenCalledOnce();
  });
});

describe('the pause clock', () => {
  it('reads like the wall clock until a pause, and leaves the pause out', () => {
    let wall = 1000;
    const clock = createPauseClock(() => wall);
    expect(clock.now()).toBe(1000);
    wall = 1500;
    expect(clock.now()).toBe(1500);
    clock.pause();
    wall = 9000;
    expect(clock.now()).toBe(1500);
    clock.resume();
    expect(clock.now()).toBe(1500);
    wall = 9100;
    expect(clock.now()).toBe(1600);
  });

  it('ignores a second pause or resume', () => {
    let wall = 0;
    const clock = createPauseClock(() => wall);
    clock.pause();
    wall = 50;
    clock.pause();
    wall = 100;
    clock.resume();
    clock.resume();
    wall = 130;
    expect(clock.now()).toBe(30);
  });
});
