// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Result } from '../game/race';
import { REPLAY_GRACE_MS, resultsScreen, titleScreen } from './screens';
import { LINKS } from './copy';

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
const handlers = () => ({ onStart: vi.fn(), onReplay: vi.fn(), onRegister: vi.fn() });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('title screen', () => {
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

  it('starts the race from the start button', () => {
    const h = handlers();
    const screen = titleScreen(h);
    [...screen.querySelectorAll('button')].find((b) => /race/i.test(b.textContent ?? ''))!.click();
    expect(h.onStart).toHaveBeenCalledOnce();
  });
});

describe('results screen', () => {
  it('shows placing, time, penalties, Replay, Register and copy link', () => {
    const screen = resultsScreen(table, handlers());
    expect(screen.querySelector('h1')!.textContent).toBe('2ND');
    expect(screen.querySelector('.result-time')!.textContent).toMatch(/1:30\.0.*\+5 s/);
    expect(screen.querySelectorAll('.board tr')).toHaveLength(3);
    expect(screen.querySelector('.board tr.you')!.textContent).toContain('+5s');
    const labels = [...screen.querySelectorAll('button, a')].map((n) => n.textContent);
    expect(labels).toEqual(
      expect.arrayContaining(['Race again', 'Register for the real race', 'Copy link']),
    );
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
