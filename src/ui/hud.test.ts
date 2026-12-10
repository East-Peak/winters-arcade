// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { RaceGroup, SituationRider } from '../game/situation';
import { createHud, type HudSituation, type HudState } from './hud';

const sr = (kit: number): SituationRider => ({
  kit,
  isPlayer: kit === 0,
  effort: 'cruising',
  windUp: false,
});
const grp = (kits: number[], gap: number): RaceGroup => ({
  riders: kits.map(sr),
  size: kits.length,
  hasPlayer: kits.includes(0),
  gap,
});
const gap = (seconds: number): NonNullable<HudSituation['ahead']> => ({
  seconds,
  size: 1,
  trend: 'steady',
});
/** In a bunch of three. */
const BUNCH: HudSituation = {
  groups: [grp([1, 2, 0], 0)],
  ahead: null,
  away: false,
  offTheBack: false,
  chase: 1,
};
/** Leading, alone, with the next rider 0.9 s back. */
const FRONT: HudSituation = {
  ...BUNCH,
  groups: [grp([0], 0), grp([1], -0.9)],
};

const base: HudState = {
  situation: BUNCH,
  place: 3,
  riders: 6,
  penaltySeconds: 0,
  legs: 0.6,
  legsState: 'cruising',
  boosts: 3,
  boostSlots: 5,
  stack: 0,
  boostLeft: 0,
  boostEnding: false,
  action: 'attack',
};
const pips = (hud: ReturnType<typeof createHud>): string[] =>
  [...hud.root.querySelectorAll('.hud-boosts .hud-pips u')].map((u) => u.className || 'ready');

describe('HUD', () => {
  it('keeps place and the situation tag on the you plate, top left', () => {
    const hud = createHud();
    hud.update(base);
    const you = hud.root.querySelector('.hud-you')!;
    expect(you.classList.contains('plate')).toBe(true);
    for (const part of ['.hud-place', '.hud-tag'])
      expect(you.querySelector(part), part).not.toBeNull();
    expect(you.querySelector('.hud-boosts')).toBeNull();
  });

  it('puts Legs and boosts on one effort plate (under the course strip, by the road)', () => {
    const hud = createHud();
    hud.update(base);
    const effort = hud.root.querySelector('.hud-effort')!;
    expect(effort.classList.contains('plate')).toBe(true);
    expect(effort.parentElement).toBe(hud.root);
    for (const part of ['.hud-legs', '.hud-boosts', '.hud-hint'])
      expect(effort.querySelector(part), part).not.toBeNull();
    expect(effort.querySelector('.hud-boosts')!.textContent).toBe('SPACEBURN A MATCH');
    expect(effort.querySelector<HTMLElement>('.hud-bar i')!.style.width).toBe('60%');
  });

  it('keeps a Legs bar in the you panel for phones, saying the same as the effort plate', () => {
    const hud = createHud();
    hud.update({ ...base, legs: 0.25, legsState: 'pushing' });
    const views = [...hud.root.querySelectorAll('.hud-legs')];
    expect(views.map((v) => v.parentElement!.className)).toEqual([
      'plate hud-you',
      'plate hud-effort',
    ]);
    for (const view of views) {
      expect(view.querySelector<HTMLElement>('.hud-bar i')!.style.width).toBe('25%');
      expect(view.querySelector('.hud-bar')!.classList.contains('pushing')).toBe(true);
      expect(view.querySelector('.hud-legs-state')!.textContent).toBe('PUSHING');
    }
  });

  it('keeps the boost pips by the thumb button on a phone, as a plate of their own', () => {
    const hud = createHud();
    hud.update({ ...base, boosts: 1, stack: 2 });
    const pad = hud.root.querySelector('.hud-pad')!;
    expect(pad.classList.contains('plate')).toBe(true);
    expect(pad.parentElement).toBe(hud.root);
    const classes = (root: Element): string[] =>
      [...root.querySelectorAll('.hud-pips u')].map((u) => u.className);
    expect(classes(pad)).toEqual(['lit', 'lit', '', 'spent', 'spent']);
    expect(classes(pad)).toEqual(classes(hud.root.querySelector('.hud-boosts')!));
    expect(pad.querySelector('.hud-stack')!.textContent).toBe('×2');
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
    expect(hud.root.querySelector('.hud-boosts .hud-stack')!.textContent).toBe('×2');
    hud.update({ ...base, boosts: 2, stack: 1 });
    expect(hud.root.querySelector('.hud-boosts .hud-stack')!.textContent).toBe('');
  });

  it('says what the Legs are doing, in words', () => {
    const hud = createHud();
    const word = (): string => hud.root.querySelector('.hud-legs-state')!.textContent ?? '';
    expect(hud.root.querySelector('.hud-legs-label')!.textContent).toContain('LEGS');
    hud.update({ ...base, legsState: 'cruising' });
    expect(word()).toBe('IN THE WIND');
    hud.update({ ...base, legsState: 'pushing' });
    expect(word()).toBe('PUSHING');
    hud.update({ ...base, legsState: 'easing' });
    expect(word()).toBe('EASING');
    hud.update({ ...base, legsState: 'drafting' });
    expect(word()).toBe('DRAFT');
    hud.update({ ...base, legsState: 'empty' });
    expect(word()).toBe('EMPTY');
  });

  it('names the wind when the rider is out of shelter, and says DRAFT in a draft whatever the wind', () => {
    const hud = createHud();
    const word = (): string => hud.root.querySelector('.hud-legs-state')!.textContent ?? '';
    for (const w of ['HEADWIND', 'TAILWIND', 'CROSSWIND'] as const) {
      hud.update({ ...base, legsState: 'cruising', windWord: w });
      expect(word()).toBe(w);
    }
    hud.update({ ...base, legsState: 'cruising', windWord: null });
    expect(word()).toBe('IN THE WIND');
    hud.update({ ...base, legsState: 'drafting', windWord: 'HEADWIND' });
    expect(word()).toBe('DRAFT');
    hud.update({ ...base, legsState: 'pushing', windWord: 'CROSSWIND' });
    expect(word()).toBe('PUSHING');
  });

  it('names what Space does right now: boost or argue', () => {
    const hud = createHud();
    const hint = (): string => hud.root.querySelector('.hud-hint')!.textContent ?? '';
    hud.update(base);
    expect(hint()).toBe('SPACEBURN A MATCH');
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

  it('shows the place and the penalty (which lives in the you panel; the clock is in the course strip)', () => {
    const hud = createHud();
    hud.update({ ...base, penaltySeconds: 5 });
    expect(hud.root.querySelector('.hud-place')!.textContent).toBe('3/6');
    expect(hud.root.querySelector('.hud-clock')).toBeNull();
    expect(hud.root.querySelector('.hud-you .hud-penalty')!.textContent).toBe('+5 SEC');
    hud.update({ ...base, penaltySeconds: 0 });
    expect(hud.root.querySelector('.hud-penalty')!.textContent).toBe('');
  });

  describe('situation tag', () => {
    const tag = (hud: ReturnType<typeof createHud>): string =>
      hud.root.querySelector('.hud-tag')!.textContent ?? '';
    const settle = (
      hud: ReturnType<typeof createHud>,
      situation: HudSituation,
      at: number,
    ): void => {
      hud.update({ ...base, situation }, at);
      hud.update({ ...base, situation }, at + 1000);
    };

    it('names the five states, in the ruled precedence', () => {
      const hud = createHud();
      hud.update(base, 0);
      expect(tag(hud)).toBe('IN THE BUNCH');
      settle(hud, FRONT, 5000);
      expect(tag(hud)).toBe('OFF THE FRONT');
      settle(
        hud,
        { ...BUNCH, groups: [grp([1], 1), grp([0], 0), grp([2], -1)], ahead: gap(1) },
        10000,
      );
      expect(tag(hud)).toBe('SOLO');
      settle(
        hud,
        { ...BUNCH, groups: [grp([1], 3), grp([0], 0)], ahead: gap(3), offTheBack: true },
        15000,
      );
      expect(tag(hud)).toBe('OFF THE BACK');
      settle(hud, { ...BUNCH, groups: [grp([0], 0), grp([1], -5)], away: true }, 20000);
      expect(tag(hud)).toBe('AWAY');
    });

    it('is OFF THE BACK even when it is also true that you are alone, and AWAY beats OFF THE FRONT', () => {
      const hud = createHud();
      const alone = { ...BUNCH, groups: [grp([1], 3), grp([0], 0)], ahead: gap(3) };
      settle(hud, { ...alone, offTheBack: true }, 0);
      expect(tag(hud)).toBe('OFF THE BACK');
      settle(hud, { ...FRONT, groups: [grp([0], 0), grp([1], -2.5)], away: true }, 5000);
      expect(tag(hud)).toBe('AWAY');
    });

    it('forgets what it held on reset, so a new race starts from the first frame', () => {
      const hud = createHud();
      settle(hud, FRONT, 0);
      expect(tag(hud)).toBe('OFF THE FRONT');
      hud.reset();
      hud.update(base, 10);
      expect(tag(hud)).toBe('IN THE BUNCH');
    });

    it('holds a change for a second so it cannot flicker', () => {
      const hud = createHud();
      hud.update(base, 0);
      hud.update({ ...base, situation: FRONT }, 100);
      hud.update({ ...base, situation: FRONT }, 1000);
      expect(tag(hud)).toBe('IN THE BUNCH');
      hud.update({ ...base, situation: FRONT }, 1100);
      expect(tag(hud)).toBe('OFF THE FRONT');
    });
  });

  describe('chase assist', () => {
    const chase = (hud: ReturnType<typeof createHud>): HTMLElement =>
      hud.root.querySelector<HTMLElement>('.hud-chase')!;
    const back: HudSituation = {
      ...BUNCH,
      groups: [grp([1], 3), grp([0], 0)],
      ahead: gap(3),
      offTheBack: true,
      chase: 1.18,
    };

    it('shows as a word on the Legs row only while off the back', () => {
      const hud = createHud();
      hud.update({ ...base, situation: back }, 0);
      expect(chase(hud).hidden).toBe(false);
      expect(chase(hud).textContent).toBe('CHASE +18%');
      expect(chase(hud).parentElement!.classList.contains('hud-legs-label')).toBe(true);
      const all = [...hud.root.querySelectorAll<HTMLElement>('.hud-chase')];
      expect(all.map((c) => [c.hidden, c.textContent])).toEqual([
        [false, 'CHASE +18%'],
        [false, 'CHASE +18%'],
      ]);
      hud.update({ ...base, situation: { ...BUNCH, chase: 1.3 } }, 5000);
      hud.update({ ...base, situation: { ...BUNCH, chase: 1.3 } }, 6000);
      expect(chase(hud).hidden).toBe(true);
    });
  });

  it('draws the banners it is told to, in the size and tone it is told', () => {
    const hud = createHud();
    hud.show({ id: 1, text: 'Bottle!', size: 'big' });
    hud.show({ id: 2, text: 'Close call', size: 'big', tone: 'warn' });
    const [good, warn] = [...hud.root.querySelectorAll('.popup')];
    expect(good?.className).toBe('popup big');
    expect(good?.textContent).toBe('Bottle!');
    expect(warn?.className).toBe('popup big warn');
  });

  it('a toast carries the rider kit colour it is given, and a BIG none', () => {
    const hud = createHud();
    hud.show({
      id: 1,
      text: 'Ana is winding it up!',
      size: 'toast',
      tone: 'cool',
      accent: '#1fa6a0',
    });
    hud.show({ id: 2, text: 'Burning a match', size: 'big' });
    const [toast, big] = [...hud.root.querySelectorAll<HTMLElement>('.popup')];
    expect(toast?.classList.contains('toast')).toBe(true);
    expect(toast?.style.getPropertyValue('--kit')).toBe('#1fa6a0');
    expect(big?.style.getPropertyValue('--kit')).toBe('');
  });

  it('takes one banner down by id, and leaves the rest', () => {
    const hud = createHud();
    hud.show({ id: 1, text: 'one', size: 'big' });
    hud.show({ id: 2, text: 'two', size: 'toast' });
    hud.hide(1);
    expect([...hud.root.querySelectorAll('.popup')].map((n) => n.textContent)).toEqual(['two']);
    hud.hide(1);
    expect(hud.root.querySelectorAll('.popup')).toHaveLength(1);
  });

  it('can clear its banners: a disqualification must not sit above "back in the race"', () => {
    const hud = createHud();
    hud.show({ id: 1, text: '+5 seconds · back in the race', size: 'big', tone: 'warn' });
    hud.show({ id: 2, text: 'Another', size: 'toast' });
    hud.clear();
    expect(hud.root.querySelectorAll('.popup')).toHaveLength(0);
    hud.show({ id: 3, text: 'after', size: 'big' });
    expect(hud.root.querySelectorAll('.popup')).toHaveLength(1);
  });

  it('freezes the banner animation under the pause menu, and lets it run again on resume', () => {
    const hud = createHud();
    hud.pause();
    expect(hud.root.classList.contains('paused')).toBe(true);
    hud.resume();
    expect(hud.root.classList.contains('paused')).toBe(false);
  });
});

describe('the boost time-left bar', () => {
  const bar = (hud: ReturnType<typeof createHud>): HTMLElement =>
    hud.root.querySelector('.hud-effort .hud-boostleft')!;
  const padBar = (hud: ReturnType<typeof createHud>): HTMLElement =>
    hud.root.querySelector('.hud-pad .hud-boostleft')!;

  it('sits under the pips on both plates, hidden when nothing burns', () => {
    const hud = createHud();
    hud.update(base);
    for (const b of [bar(hud), padBar(hud)]) {
      expect(b.previousElementSibling?.className).toBe('hud-pips');
      expect(b.classList.contains('burning')).toBe(false);
    }
  });

  it('shows the fraction left as a width and the last second as a blink', () => {
    const hud = createHud();
    hud.update({ ...base, stack: 1, boostLeft: 0.5 });
    expect(bar(hud).classList.contains('burning')).toBe(true);
    expect(bar(hud).style.transform).toBe('scaleX(0.5)');
    expect(padBar(hud).style.transform).toBe('scaleX(0.5)');
    expect(bar(hud).classList.contains('ending')).toBe(false);
    hud.update({ ...base, stack: 1, boostLeft: 0.2, boostEnding: true });
    expect(bar(hud).classList.contains('ending')).toBe(true);
    hud.update({ ...base, boostLeft: 0 });
    expect(bar(hud).classList.contains('burning')).toBe(false);
  });
});

it.each([30, 40])('shows the actual %i-rider denominator', (riders) => {
  const hud = createHud();
  hud.update({ ...base, riders, place: riders });
  expect(hud.root.querySelector('.hud-place span')?.textContent).toBe(`/${riders}`);
});

it('shows measured sit-in recovery/drain with a reason in both legs displays', () => {
  const hud = createHud();
  for (const [rate, reason, text] of [
    [0.02, 'draft', '↑ IN THE DRAFT'],
    [-0.03, 'wind', '↓ IN THE WIND'],
    [0.035, 'coasting', '↑ COASTING'],
    [0, 'wind', '− IN THE WIND'],
  ] as const) {
    hud.update({ ...base, effortFlow: { rate, reason } });
    const labels = [...hud.root.querySelectorAll('.hud-legs-state')];
    expect(labels.map((l) => l.textContent)).toEqual([text, text]);
    expect(labels[0]!.getAttribute('aria-label')).toContain(
      rate > 0 ? 'Recovering' : rate < 0 ? 'Draining' : 'Steady',
    );
  }
  hud.update(base);
  expect(hud.root.querySelector('.hud-legs-state')!.textContent).toBe('IN THE WIND');
});
