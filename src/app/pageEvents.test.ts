// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { consumesPause, isPauseKey, watchPageLeave } from './pageEvents';

const key = (k: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent('keydown', { key: k, ...init });

describe('which key pauses', () => {
  it.each(['Escape', 'p', 'P'])('%s', (k) => expect(isPauseKey(key(k))).toBe(true));

  it.each(['m', ' ', 'Enter', 'ArrowUp', 'w', 'Tab'])('not %s', (k) =>
    expect(isPauseKey(key(k))).toBe(false),
  );

  it('not a held key repeating, and not with a modifier (Cmd-P is print)', () => {
    expect(isPauseKey(key('p', { repeat: true }))).toBe(false);
    expect(isPauseKey(key('p', { metaKey: true }))).toBe(false);
    expect(isPauseKey(key('p', { ctrlKey: true }))).toBe(false);
    expect(isPauseKey(key('Escape', { altKey: true }))).toBe(false);
  });
});

describe('leaving the page', () => {
  let stop: () => void = () => undefined;
  afterEach(() => {
    stop();
    vi.restoreAllMocks();
  });
  const visibility = (state: DocumentVisibilityState) =>
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);

  it('fires when the page is hidden', () => {
    const onLeave = vi.fn();
    stop = watchPageLeave(window, document, onLeave);
    visibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it('does not fire when the page comes back', () => {
    const onLeave = vi.fn();
    stop = watchPageLeave(window, document, onLeave);
    visibility('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('fires when the window loses focus', () => {
    const onLeave = vi.fn();
    stop = watchPageLeave(window, document, onLeave);
    window.dispatchEvent(new Event('blur'));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it('stops listening when told to', () => {
    const onLeave = vi.fn();
    watchPageLeave(window, document, onLeave)();
    window.dispatchEvent(new Event('blur'));
    expect(onLeave).not.toHaveBeenCalled();
  });
});

it('consumes pause keys only where togglePause acts', () => {
  for (const state of ['title', 'finishing', 'disqualified', 'podium', 'results'] as const) {
    expect(consumesPause(state, key('Escape'))).toBe(false);
    expect(consumesPause(state, key('p'))).toBe(false);
  }
  for (const state of ['racing', 'paused'] as const) {
    expect(consumesPause(state, key('Escape'))).toBe(true);
    expect(consumesPause(state, key('p'))).toBe(true);
    expect(consumesPause(state, key('p', { repeat: true }))).toBe(false);
  }
});
