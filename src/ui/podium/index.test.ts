// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Result } from '../../game/race';
import { trackKeys } from '../pressGate';
import { createPodium, DURATIONS, INPUT_GRACE, type Podium, type PodiumOptions } from './index';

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

/** A press gate whose answer the test decides. */
function gateStub(open = true) {
  const gate = { isOpen: open, open: () => gate.isOpen };
  return gate;
}

function rig(results: Result[], extra: Partial<PodiumOptions> = {}): Rig {
  const clk = clock();
  const onDone = vi.fn();
  const podium = createPodium({
    results,
    onDone,
    reducedMotion: false,
    timers: clk.timers,
    makeGate: () => gateStub(),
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

const press = (key = ' '): void => void window.dispatchEvent(new KeyboardEvent('keydown', { key }));

const text = (root: HTMLElement, sel: string): string => root.querySelector(sel)?.textContent ?? '';

describe('sequence', () => {
  it('shows the podium for under two seconds before the prize', () => {
    expect(DURATIONS.podium).toBeLessThanOrEqual(2000);
  });

  it('is a full-stage overlay with the wp- prefix', () => {
    const { podium } = rig(field(1));
    expect(podium.root.classList.contains('wp-root')).toBe(true);
    expect(podium.root.dataset['beat']).toBe('1');
  });

  it('moves from the podium to the prize by itself', () => {
    const { podium, clk } = rig(field(1));
    clk.advance(DURATIONS.podium - 1);
    expect(podium.root.dataset['beat']).toBe('1');
    clk.advance(1);
    expect(podium.root.dataset['beat']).toBe('2');
  });

  it('then waits: the prize and the receipt each stay until the player asks for more', () => {
    const { podium, clk, onDone } = rig(field(1));
    clk.advance(DURATIONS.podium);
    clk.advance(60_000);
    expect(podium.root.dataset['beat']).toBe('2');
    press();
    expect(podium.root.dataset['beat']).toBe('3');
    clk.advance(60_000);
    expect(onDone).not.toHaveBeenCalled();
    press();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('has a NEXT button that steps one beat at a time and says CONTINUE on the receipt', () => {
    const { podium, clk, onDone } = rig(field(1));
    const next = podium.root.querySelector<HTMLButtonElement>('.wp-next');
    expect(next?.textContent).toContain('NEXT');
    clk.advance(INPUT_GRACE);
    next?.click();
    expect(podium.root.dataset['beat']).toBe('2');
    clk.advance(INPUT_GRACE);
    next?.click();
    expect(podium.root.dataset['beat']).toBe('3');
    expect(next?.textContent).toContain('CONTINUE');
    expect(onDone).not.toHaveBeenCalled();
    clk.advance(INPUT_GRACE);
    next?.click();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('does not let one mashed key run through two beats: each beat re-arms', () => {
    const { podium, clk } = rig(field(1));
    clk.advance(DURATIONS.podium + INPUT_GRACE);
    press();
    press();
    press();
    expect(podium.root.dataset['beat']).toBe('3');
    clk.advance(INPUT_GRACE - 1);
    press();
    expect(podium.root.dataset['beat']).toBe('3');
  });

  it('removes its window listeners when the sequence ends', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { podium } = rig(field(1));
    podium.skip();
    expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function));
    remove.mockRestore();
  });
});

describe('the podium beat', () => {
  it('names 2nd, 1st and 3rd, each under its own box in the scene', () => {
    const { podium } = rig(field(5));
    const slots = [...podium.root.querySelectorAll<HTMLElement>('.wp-slot')];
    expect(slots.map((s) => s.dataset['place'])).toEqual(['2', '1', '3']);
    expect(slots.map((s) => text(s, '.wp-name'))).toEqual(['Rider b', 'Rider a', 'Rider c']);
  });

  it('keeps each name out of sight until the scene says where its box is, then puts it there', () => {
    const { podium } = rig(field(5));
    const first = podium.root.querySelector<HTMLElement>('.wp-slot[data-place="1"]');
    expect(first?.style.getPropertyValue('--wp-x')).toBe('');
    podium.moveLabels([
      { place: 1, x: 0.25, y: 0.5 },
      { place: 3, x: 0.4, y: 0.6 },
    ]);
    expect(first?.style.getPropertyValue('--wp-x')).toBe('25.00%');
    // The height goes in a variable: the style sheet keeps the name above the bottom safe area.
    expect(first?.style.getPropertyValue('--wp-y')).toBe('50.00%');
    expect(first?.style.top).toBe('');
    const second = podium.root.querySelector<HTMLElement>('.wp-slot[data-place="2"]');
    expect(second?.style.getPropertyValue('--wp-x')).toBe('');
  });

  it('marks the player only when they are on the podium', () => {
    for (const place of [1, 2, 3]) {
      const { podium } = rig(field(place));
      const marked = podium.root.querySelectorAll('.wp-marker');
      expect(marked).toHaveLength(1);
      expect(marked[0]?.closest('.wp-slot')?.getAttribute('data-place')).toBe(String(place));
      expect(podium.root.querySelector('.wp-you')).toBeNull();
    }
  });

  it('says where a player off the podium finished, since no box shows them', () => {
    for (const place of [4, 5, 6]) {
      const { podium } = rig(field(place));
      expect(podium.root.querySelector('.wp-marker')).toBeNull();
      expect(text(podium.root, '.wp-you')).toBe(`You finished ${['4TH', '5TH', '6TH'][place - 4]}`);
    }
  });

  it('hides a name when fewer than three finished', () => {
    const dnf = { status: 'dnf', totalTime: null } as const;
    const { podium } = rig(field(1, { 3: dnf, 4: dnf, 5: dnf, 6: dnf }));
    const third = podium.root.querySelector<HTMLElement>('.wp-slot[data-place="3"]');
    expect(third?.hidden).toBe(true);
  });

  it('tells the scene as each beat comes up, so the picture can make room for the card', () => {
    const beats: number[] = [];
    const { podium, clk } = rig(field(1), { onBeat: (b) => beats.push(b) });
    expect(beats).toEqual([1]);
    clk.advance(DURATIONS.podium);
    expect(beats).toEqual([1, 2]);
    clk.advance(INPUT_GRACE);
    press();
    expect(beats).toEqual([1, 2, 3]);
    expect(podium.root.dataset['beat']).toBe('3');
  });
});

describe('the prize beat', () => {
  const prizeText = (place: number): string => {
    const { podium } = rig(field(place));
    return podium.root.querySelector('.wp-prize')?.textContent ?? '';
  };

  it('writes the novelty check out in full for 1st', () => {
    const t = prizeText(1);
    expect(t).toContain('1ST PLACE WINS…');
    expect(t).toContain('PAY TO THE ORDER OF');
    expect(t).toContain('YOU');
    expect(t).toContain('TWENTY DOLLARS AND 00/100');
    expect(t).toContain('$20.00');
    expect(t).toContain('A novelty check');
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

describe('the receipt prints in a stagger', () => {
  it('gives every line, the rule and NET their own place, 0.12 s apart', () => {
    const { podium } = rig(field(2));
    const rows = [...podium.root.querySelectorAll<HTMLElement>('.wp-line, .wp-rule, .wp-net')];
    expect(rows.map((r) => r.style.getPropertyValue('--i'))).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
    ]);
    expect(podium.root.querySelector('.wp-receipt')?.getAttribute('style')).toContain(
      '--step: 0.12s',
    );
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
    const { podium, clk, onDone } = rig(field(1));
    clk.advance(INPUT_GRACE);
    podium.root.querySelector<HTMLElement>('.wp-skip')?.click();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('jumps to onDone on Escape once armed', () => {
    const { clk, onDone } = rig(field(1));
    clk.advance(INPUT_GRACE + 100);
    press('Escape');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it.each([' ', 'Enter'])('steps one beat on %j once armed, never straight to the end', (key) => {
    const { podium, clk, onDone } = rig(field(1));
    clk.advance(INPUT_GRACE + 100);
    press(key);
    expect(podium.root.dataset['beat']).toBe('2');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('ignores keys while the finish-line mashing is still going, then arms at 600 ms', () => {
    expect(INPUT_GRACE).toBe(600);
    const { podium, clk } = rig(field(1));
    const mash = (): void => {
      const e = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
      window.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
    };
    mash();
    clk.advance(100);
    mash();
    clk.advance(400);
    mash();
    expect(podium.root.dataset['beat']).toBe('1');
    clk.advance(200);
    press();
    expect(podium.root.dataset['beat']).toBe('2');
  });

  it('holds the first beat to the same gate as the results screen: grace, keys let go, no mashing', () => {
    const gate = gateStub(false);
    const { podium, clk, onDone } = rig(field(1), { makeGate: () => gate });
    clk.advance(INPUT_GRACE + 100);
    press();
    podium.root.querySelector<HTMLElement>('.wp-next')?.click();
    podium.root.querySelector<HTMLElement>('.wp-skip')?.click();
    podium.root.click();
    expect(podium.root.dataset['beat']).toBe('1');
    expect(onDone).not.toHaveBeenCalled();
    gate.isOpen = true;
    press();
    expect(podium.root.dataset['beat']).toBe('2');
  });

  it('asks a fresh gate on every beat: a rhythm cannot carry through prize and receipt', () => {
    const gates: ReturnType<typeof gateStub>[] = [];
    const makeGate = () => {
      const g = gateStub(true);
      gates.push(g);
      return g;
    };
    const { podium, clk, onDone } = rig(field(1), { makeGate });
    clk.advance(INPUT_GRACE);
    press();
    expect(podium.root.dataset['beat']).toBe('2');
    expect(gates).toHaveLength(2);
    gates[1]!.isOpen = false;
    clk.advance(INPUT_GRACE);
    press();
    podium.root.querySelector<HTMLElement>('.wp-next')?.click();
    podium.root.click();
    expect(podium.root.dataset['beat']).toBe('2');
    gates[1]!.isOpen = true;
    press();
    expect(podium.root.dataset['beat']).toBe('3');
    gates[2]!.isOpen = false;
    clk.advance(INPUT_GRACE);
    press();
    expect(onDone).not.toHaveBeenCalled();
    gates[2]!.isOpen = true;
    press();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('Escape is always immediate, even through a closed gate', () => {
    const { clk, onDone } = rig(field(1), { makeGate: () => gateStub(false) });
    clk.advance(INPUT_GRACE);
    press('Escape');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('works from skip() at 0 ms, but its buttons wait out the mashing like the keys do', () => {
    const a = rig(field(1));
    a.podium.root.querySelector<HTMLElement>('.wp-skip')?.click();
    a.podium.root.querySelector<HTMLElement>('.wp-next')?.click();
    expect(a.onDone).not.toHaveBeenCalled();
    expect(a.podium.root.dataset['beat']).toBe('1');
    a.clk.advance(INPUT_GRACE);
    a.podium.root.querySelector<HTMLElement>('.wp-skip')?.click();
    expect(a.onDone).toHaveBeenCalledTimes(1);
    const b = rig(field(1));
    b.podium.skip();
    expect(b.onDone).toHaveBeenCalledTimes(1);
  });

  it('prevents default on a key it acts on while running and armed, not before and not after', () => {
    const { clk } = rig(field(1));
    clk.advance(INPUT_GRACE);
    const during = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    window.dispatchEvent(during);
    expect(during.defaultPrevented).toBe(true);
    const after = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it('ignores other keys (arrows, WASD) and held-down repeats', () => {
    const { podium, clk } = rig(field(1));
    clk.advance(INPUT_GRACE + 100);
    for (const key of ['a', 'w', 'ArrowUp', 'ArrowLeft', 'd']) press(key);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat: true }));
    expect(podium.root.dataset['beat']).toBe('1');
  });

  it('ignores a tap outside the buttons until armed, then steps one beat', () => {
    const { podium, clk, onDone } = rig(field(1));
    const name = podium.root.querySelector<HTMLElement>('.wp-name');
    name?.click();
    expect(podium.root.dataset['beat']).toBe('1');
    clk.advance(INPUT_GRACE + 100);
    name?.click();
    expect(podium.root.dataset['beat']).toBe('2');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('cancels every pending timer when skipped', () => {
    const { podium, clk } = rig(field(1));
    podium.skip();
    expect(clk.count).toBe(0);
  });

  it('never fires onDone twice', () => {
    const { podium, clk, onDone } = rig(field(1));
    clk.advance(10_000);
    podium.skip();
    podium.skip();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    podium.root.querySelector<HTMLElement>('.wp-skip')?.click();
    podium.root.querySelector<HTMLElement>('.wp-next')?.click();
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

describe('only a finisher gets a ceremony', () => {
  it('bypasses a player who did not finish', async () => {
    const { podium, onDone } = rig(field(5, { 5: { status: 'dnf', totalTime: null } }));
    await Promise.resolve();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(podium.root.childElementCount).toBe(0);
  });

  it('bypasses when there is no player at all', async () => {
    const { podium, onDone } = rig(field(1).map((r) => ({ ...r, isPlayer: false })));
    await Promise.resolve();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(podium.root.childElementCount).toBe(0);
  });
});

describe('reduced motion', () => {
  it('is a class on the root, keeping the same sequence', () => {
    const { podium, clk, onDone } = rig(field(1), { reducedMotion: true });
    expect(podium.root.classList.contains('wp-reduced')).toBe(true);
    clk.advance(DURATIONS.podium);
    expect(podium.root.dataset['beat']).toBe('2');
    clk.advance(60_000);
    expect(onDone).not.toHaveBeenCalled();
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

describe('a steady tapper (about 1.7 Hz) through every beat', () => {
  const PERIOD = 590;
  const tapOf: Record<string, (podium: Podium) => void> = {
    keyboard: () => {
      press();
      window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space' }));
    },
    touch: (podium) => {
      window.dispatchEvent(new Event('pointerdown'));
      podium.root.click();
    },
  };
  let untrack: () => void;
  afterEach(() => {
    untrack();
    vi.useRealTimers();
  });

  it.each(Object.keys(tapOf))(
    'is not carried past the prize by %s taps, and one deliberate press after a pause moves on',
    (mode) => {
      vi.useFakeTimers();
      vi.setSystemTime(0);
      untrack = trackKeys(window);
      const { podium, clk, onDone } = rig(field(1), { makeGate: undefined });
      const elapse = (ms: number): void => {
        clk.advance(ms);
        vi.advanceTimersByTime(ms);
      };
      // The rhythm began before the podium and runs on well past its automatic first step.
      for (let i = 0; i < 40; i++) {
        tapOf[mode]!(podium);
        elapse(PERIOD);
      }
      expect(podium.root.dataset['beat']).toBe('2');
      expect(onDone).not.toHaveBeenCalled();
      // The thumb lifts; after a quiet spell one press steps one beat, and so on to the end.
      for (const beat of ['3']) {
        elapse(1500);
        tapOf[mode]!(podium);
        expect(podium.root.dataset['beat']).toBe(beat);
      }
      elapse(PERIOD);
      tapOf[mode]!(podium);
      expect(onDone).not.toHaveBeenCalled();
      elapse(1500);
      tapOf[mode]!(podium);
      expect(onDone).toHaveBeenCalledTimes(1);
    },
  );
});

it('uses the display name on the podium without changing the recorded result', () => {
  const results = field(2, { 1: { id: 'limpet', name: 'The Limpet' } });
  const { podium } = rig(results);
  expect(podium.root.textContent).toContain('Wheelsucker');
  expect(podium.root.textContent).not.toContain('The Limpet');
  expect(results[0]!.name).toBe('The Limpet');
});
