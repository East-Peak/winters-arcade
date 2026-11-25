// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Result } from '../../game/race';
import { createPodium, DURATIONS, type Podium, type PodiumOptions } from './index';

/** A manual clock injected through `timers`, so the sequence can be walked millisecond by millisecond. */
function clock() {
  let now = 0;
  let next = 1;
  const pending = new Map<number, { at: number; fn: () => void }>();
  return {
    timers: {
      set(fn: () => void, ms: number): number {
        const id = next++;
        pending.set(id, { at: now + ms, fn });
        return id;
      },
      clear(id: number): void {
        pending.delete(id);
      },
    },
    advance(ms: number): void {
      const end = now + ms;
      for (;;) {
        const due = [...pending.entries()]
          .filter(([, t]) => t.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        pending.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = end;
    },
    get count(): number {
      return pending.size;
    },
    fireAll(): void {
      for (const [id, t] of [...pending]) {
        pending.delete(id);
        t.fn();
      }
    },
  };
}

const KITS = Object.fromEntries(
  ['you', 'a', 'b', 'c', 'd', 'e'].map((id, i) => [
    id,
    { jersey: `rgb(${i}, 0, 0)`, shorts: '#111', helmet: '#eee' },
  ]),
);

function field(playerPlace: number, over: Record<number, Partial<Result>> = {}): Result[] {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const others = [...ids];
  return Array.from({ length: 6 }, (_, i) => {
    const place = i + 1;
    const isPlayer = place === playerPlace;
    const id = isPlayer ? 'you' : (others.shift() as string);
    return {
      id,
      name: isPlayer ? 'You' : `Rider ${id}`,
      isPlayer,
      place,
      totalTime: 80 + place,
      penaltySeconds: 0,
      status: 'finished',
      ...over[place],
    } satisfies Result;
  });
}

interface Rig {
  podium: Podium;
  clk: ReturnType<typeof clock>;
  onDone: ReturnType<typeof vi.fn>;
}

const live: Podium[] = [];

function rig(results: Result[], extra: Partial<PodiumOptions> = {}): Rig {
  const clk = clock();
  const onDone = vi.fn();
  const podium = createPodium({
    results,
    kits: KITS,
    onDone,
    reducedMotion: false,
    timers: clk.timers,
    ...extra,
  });
  live.push(podium);
  document.body.append(podium.root);
  return { podium, clk, onDone };
}

afterEach(() => {
  live.splice(0).forEach((p) => p.dispose());
  document.body.replaceChildren();
});

const text = (root: HTMLElement, sel: string): string => root.querySelector(sel)?.textContent ?? '';

describe('sequence', () => {
  it('totals no more than 6.5 seconds', () => {
    expect(DURATIONS.podium + DURATIONS.prize + DURATIONS.ledger).toBeLessThanOrEqual(6500);
  });

  it('is a full-stage overlay with the wp- prefix', () => {
    const { podium } = rig(field(1));
    expect(podium.root.classList.contains('wp-root')).toBe(true);
    expect(podium.root.dataset['beat']).toBe('1');
  });

  it('advances the beats at the documented times', () => {
    const { podium, clk, onDone } = rig(field(1));
    clk.advance(DURATIONS.podium - 1);
    expect(podium.root.dataset['beat']).toBe('1');
    clk.advance(1);
    expect(podium.root.dataset['beat']).toBe('2');
    clk.advance(DURATIONS.prize - 1);
    expect(podium.root.dataset['beat']).toBe('2');
    clk.advance(1);
    expect(podium.root.dataset['beat']).toBe('3');
    clk.advance(DURATIONS.ledger - 1);
    expect(onDone).not.toHaveBeenCalled();
    clk.advance(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('removes its window listeners when the sequence ends', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { clk } = rig(field(1));
    clk.advance(10_000);
    expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function));
    remove.mockRestore();
  });
});

describe('the podium beat', () => {
  it('stands 2nd left, 1st centre, 3rd right, each with a number and a name', () => {
    const { podium } = rig(field(5));
    const slots = [...podium.root.querySelectorAll<HTMLElement>('.wp-slot')];
    expect(slots.map((s) => s.dataset['place'])).toEqual(['2', '1', '3']);
    expect(slots.map((s) => text(s, '.wp-name'))).toEqual(['Rider b', 'Rider a', 'Rider c']);
    expect(slots.map((s) => text(s, '.wp-number'))).toEqual(['2', '1', '3']);
  });

  it('dresses each figure in that rider’s kit', () => {
    const { podium } = rig(field(5));
    const first = podium.root.querySelector<HTMLElement>('.wp-slot[data-place="1"]');
    const jersey = first?.querySelector<HTMLElement>('.wp-jersey');
    expect(jersey?.style.background).toBe('rgb(1, 0, 0)');
    expect(first?.querySelector<HTMLElement>('.wp-shorts')?.style.background).toBe(
      'rgb(17, 17, 17)',
    );
    expect(first?.querySelector<HTMLElement>('.wp-helmet')?.style.background).toBe(
      'rgb(238, 238, 238)',
    );
  });

  it('marks the player only when they are on the podium', () => {
    for (const place of [1, 2, 3]) {
      const { podium } = rig(field(place));
      const marked = podium.root.querySelectorAll('.wp-marker');
      expect(marked).toHaveLength(1);
      expect(marked[0]?.closest('.wp-slot')?.getAttribute('data-place')).toBe(String(place));
    }
    for (const place of [4, 5, 6]) {
      expect(rig(field(place)).podium.root.querySelector('.wp-marker')).toBeNull();
    }
  });

  it('leaves a box empty when fewer than three finished', () => {
    const dnf = { status: 'dnf', totalTime: null } as const;
    const { podium } = rig(field(1, { 3: dnf, 4: dnf, 5: dnf, 6: dnf }));
    const third = podium.root.querySelector('.wp-slot[data-place="3"]');
    expect(third?.querySelector('.wp-figure')).toBeNull();
    expect(third?.querySelector('.wp-number')?.textContent).toBe('3');
  });

  it('copes with a rider missing from the kits', () => {
    expect(() => rig(field(1), { kits: {} })).not.toThrow();
  });
});

describe('the prize beat', () => {
  const prizeText = (place: number): string => {
    const { podium } = rig(field(place));
    return podium.root.querySelector('.wp-prize')?.textContent ?? '';
  };

  it('writes the novelty cheque out in full for 1st', () => {
    const t = prizeText(1);
    expect(t).toContain('1ST PLACE WINS…');
    expect(t).toContain('PAY TO THE ORDER OF');
    expect(t).toContain('YOU');
    expect(t).toContain('TWENTY DOLLARS AND 00/100');
    expect(t).toContain('$20.00');
  });

  it('raises a pair of socks for 2nd', () => {
    const t = prizeText(2);
    expect(t).toContain('2ND PLACE WINS…');
    expect(t.toLowerCase()).toContain('socks');
  });

  it('hands over walnuts for 3rd', () => {
    expect(prizeText(3).toLowerCase()).toContain('walnuts');
  });

  it('gives one sock for 4th and 5th', () => {
    for (const place of [4, 5]) expect(prizeText(place).toLowerCase()).toContain('one sock');
  });

  it('hands nothing over for 6th, in a single straight line', () => {
    const { podium } = rig(field(6));
    expect(text(podium.root, '.wp-prize')).toBe('6TH: the satisfaction of finishing.');
    expect(podium.root.querySelector('.wp-prize-art')).toBeNull();
  });
});

describe('the ledger beat', () => {
  it('prints six lines and a net', () => {
    const { podium } = rig(field(2));
    const lines = [...podium.root.querySelectorAll('.wp-line')].map((l) => l.textContent);
    expect(lines).toEqual([
      'Bike$9,400',
      'Wheels$2,100',
      'Gas$86',
      'Entry$62',
      'Coffee$14',
      'PrizePair of socks',
    ]);
    expect(text(podium.root, '.wp-net')).toBe('NET−$11,662');
  });

  it('shows the cash prize and the smaller loss for 1st', () => {
    const { podium } = rig(field(1));
    expect(podium.root.querySelectorAll('.wp-line')[5]?.textContent).toBe('Prize+$20');
    expect(text(podium.root, '.wp-net')).toBe('NET−$11,642');
  });
});

describe('skipping', () => {
  it('has a SKIP button that is a ghost button', () => {
    const { podium } = rig(field(1));
    const skip = podium.root.querySelector('button.wp-skip');
    expect(skip?.textContent).toBe('SKIP');
    expect(skip?.classList.contains('btn')).toBe(true);
    expect(skip?.classList.contains('ghost')).toBe(true);
  });

  it('jumps to onDone from the button', () => {
    const { podium, onDone } = rig(field(1));
    podium.root.querySelector<HTMLElement>('.wp-skip')?.click();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it.each([' ', 'Enter', 'Escape'])('jumps to onDone on %j', (key) => {
    const { onDone } = rig(field(1));
    window.dispatchEvent(new KeyboardEvent('keydown', { key }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('ignores other keys and held-down repeats', () => {
    const { onDone } = rig(field(1));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat: true }));
    expect(onDone).not.toHaveBeenCalled();
  });

  it('jumps to onDone on a tap anywhere outside the button', () => {
    const { podium, onDone } = rig(field(1));
    podium.root.querySelector<HTMLElement>('.wp-name')?.click();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('cancels every pending timer when skipped', () => {
    const { podium, clk } = rig(field(1));
    podium.skip();
    expect(clk.count).toBe(0);
  });

  it('never fires onDone twice', () => {
    const { podium, clk, onDone } = rig(field(1));
    clk.advance(DURATIONS.podium + DURATIONS.prize + DURATIONS.ledger - 1);
    podium.skip();
    podium.skip();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    clk.advance(10_000);
    clk.fireAll();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('does nothing when skipped after the end', () => {
    const { podium, clk, onDone } = rig(field(1));
    clk.advance(10_000);
    podium.skip();
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('dispose', () => {
  it('removes the window listeners, cancels timers and never calls onDone', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { podium, clk, onDone } = rig(field(1));
    podium.dispose();
    expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function));
    expect(clk.count).toBe(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    clk.fireAll();
    clk.advance(10_000);
    expect(onDone).not.toHaveBeenCalled();
    expect(podium.root.isConnected).toBe(false);
    remove.mockRestore();
  });

  it('is safe to call twice', () => {
    const { podium } = rig(field(1));
    podium.dispose();
    expect(() => podium.dispose()).not.toThrow();
  });
});

describe('a disqualified player', () => {
  const dq = field(6, { 6: { status: 'dq', totalTime: null } });

  it('gets no podium: onDone fires on the next microtask and nothing renders', async () => {
    const { podium, clk, onDone } = rig(dq);
    expect(onDone).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(podium.root.childElementCount).toBe(0);
    expect(clk.count).toBe(0);
    podium.skip();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('does not call onDone if disposed before the microtask', async () => {
    const { podium, onDone } = rig(dq);
    podium.dispose();
    await Promise.resolve();
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('reduced motion', () => {
  it('is a class on the root, keeping the same timings', () => {
    const { podium, clk, onDone } = rig(field(1), { reducedMotion: true });
    expect(podium.root.classList.contains('wp-reduced')).toBe(true);
    clk.advance(DURATIONS.podium);
    expect(podium.root.dataset['beat']).toBe('2');
    clk.advance(DURATIONS.prize + DURATIONS.ledger);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('is absent by default when matchMedia is unavailable or says no', () => {
    expect(
      rig(field(1), { reducedMotion: undefined }).podium.root.classList.contains('wp-reduced'),
    ).toBe(false);
  });

  it('defaults from matchMedia', () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: q.includes('reduce'),
    })) as typeof window.matchMedia;
    const { podium } = rig(field(1), { reducedMotion: undefined });
    window.matchMedia = original;
    expect(podium.root.classList.contains('wp-reduced')).toBe(true);
  });
});
