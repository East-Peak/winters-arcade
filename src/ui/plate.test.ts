// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import profile from '../data/course-profile.json';
import { loadTrack } from '../track';
import { createHud } from './hud';
import { createMuteButton } from './muteButton';
import { createPauseButton } from './pauseButton';
import { createReadouts } from './readouts';

/**
 * Every HUD piece sits on one plate (the `.plate` class and its tokens in style.css). This reads
 * the real stylesheets into the page and compares each panel's COMPUTED background, border and
 * shadow with a bare `.plate`, so a component rule that restyles its own box fails here.
 */
const css = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

/** The panels, by selector, across both HUD roots and the corner buttons. */
const PANELS = [
  '.hud-you',
  '.hud-effort',
  '.hud-pad',
  '.wr-road',
  '.wr-radar',
  '.wr-map',
  '.wr-card',
  '.mute',
  '.pause-btn',
] as const;

const SIDES = ['Top', 'Right', 'Bottom', 'Left'] as const;
const look = (e: Element): string[] => {
  const c = getComputedStyle(e);
  return [
    c.backgroundColor,
    c.boxShadow,
    ...SIDES.flatMap((s) => [
      c.getPropertyValue(`border-${s.toLowerCase()}-width`),
      c.getPropertyValue(`border-${s.toLowerCase()}-style`),
      c.getPropertyValue(`border-${s.toLowerCase()}-color`),
    ]),
  ];
};

beforeAll(() => {
  const style = document.createElement('style');
  style.textContent = css('./style.css') + css('./readouts/readouts.css');
  document.head.append(style);
  const hud = createHud();
  const readouts = createReadouts({
    track: loadTrack('slice'),
    loop: profile.points,
    kits: ['#ff3d6e', '#1fa6a0'],
  });
  const mute = createMuteButton({
    off: () => false,
    toggle: () => undefined,
  });
  const pause = createPauseButton(() => undefined);
  document.body.append(hud.root, readouts.root, mute.root, pause.root);
});

describe('the plate', () => {
  it('is dark ink at 86%, a 3px ink border and a 4px square drop shadow', () => {
    const bare = document.createElement('div');
    bare.className = 'plate';
    document.body.append(bare);
    const c = getComputedStyle(bare);
    expect(c.backgroundColor).toBe('rgba(29, 27, 34, 0.86)');
    expect(c.borderTopWidth).toBe('3px');
    expect(c.borderTopColor).toBe('rgb(29, 27, 34)');
    expect(c.boxShadow).toBe('rgb(29, 27, 34) 0px 4px');
    expect(c.borderTopLeftRadius).toBe('0px');
  });

  it.each(PANELS)('%s is a plate, and its computed look is the plate look', (selector) => {
    const panel = document.querySelector(selector);
    expect(panel, `${selector} is on the page`).not.toBeNull();
    expect(panel?.classList.contains('plate')).toBe(true);
    const bare = document.createElement('div');
    bare.className = 'plate';
    document.body.append(bare);
    expect(look(panel as Element)).toEqual(look(bare));
  });
});

describe('the sound toggle', () => {
  const inStage = (touch: boolean): HTMLElement => {
    const stage = document.createElement('div');
    stage.id = 'stage';
    stage.classList.toggle('touch', touch);
    const button = createMuteButton({
      off: () => false,
      toggle: () => undefined,
    }).root;
    stage.append(button);
    document.body.append(stage);
    return button;
  };

  it('is not on the desktop HUD: sound lives in the pause menu there (the M key still works)', () => {
    expect(getComputedStyle(inStage(false)).display).toBe('none');
  });

  it('stays on the desktop title and results, which have no sound item of their own', () => {
    const button = inStage(false);
    const screen = document.createElement('section');
    screen.className = 'screen';
    button.parentElement!.append(screen);
    expect(getComputedStyle(button).display).not.toBe('none');
    screen.className = 'screen pause';
    expect(getComputedStyle(button).display).toBe('none');
  });

  it('is not on a phone while racing either: the pause menu has it there too', () => {
    const button = inStage(true);
    expect(getComputedStyle(button).display).toBe('none');
    expect(button.classList.contains('plate')).toBe(true);
  });

  it('comes back on a phone over the title and the results, not over the pause menu', () => {
    const button = inStage(true);
    const screen = document.createElement('section');
    button.parentElement!.append(screen);
    screen.className = 'screen';
    expect(getComputedStyle(button).display).not.toBe('none');
    // The pause menu has its own Sound item: one toggle, not two.
    screen.className = 'screen pause';
    expect(getComputedStyle(button).display).toBe('none');
  });
});

describe('a phone reads at a glance', () => {
  const touchStage = (): HTMLElement => {
    const stage = document.createElement('div');
    stage.id = 'stage';
    stage.className = 'touch';
    document.body.append(stage);
    return stage;
  };

  it('has no minimap: the course strip says where you are', () => {
    const stage = touchStage();
    const readouts = createReadouts({
      track: loadTrack('slice'),
      loop: profile.points,
      kits: ['#ff3d6e', '#1fa6a0'],
    });
    stage.append(readouts.root);
    expect(getComputedStyle(stage.querySelector('.wr-map')!).display).toBe('none');
  });

  it('draws the boost pips on the BOOST button, not on a box of their own', () => {
    const stage = touchStage();
    stage.append(createHud().root);
    const pad = stage.querySelector('.hud-pad')!;
    const c = getComputedStyle(pad);
    expect(c.display).not.toBe('none');
    expect(c.backgroundColor).toMatch(/^(transparent|rgba\(0, 0, 0, 0\))$/);
    expect(c.borderTopStyle).toBe('none');
  });

  it('keeps the effort plate off the phone: its Legs are in the you panel', () => {
    const stage = touchStage();
    stage.append(createHud().root);
    expect(getComputedStyle(stage.querySelector('.hud-effort')!).display).toBe('none');
  });
});
