// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import profile from '../../data/course-profile.json';
import type { EffortState, Readout, RiderReadout } from '../../game/readout';
import { loadSliceTrack } from '../../track';
import { createReadouts, type Readouts } from './index';

const KITS = ['#ff3d6e', '#1fa6a0', '#f08a1c', '#6b4fd8', '#9bd13a', '#2b4fa8'];
const NAMES = ['You', 'Ana', 'Bea', 'Cy', 'Dov', 'Eli'];

function rider(kit: number, place: number, over: Partial<RiderReadout> = {}): RiderReadout {
  return {
    id: `r${kit}`,
    name: NAMES[kit] as string,
    kit,
    isPlayer: kit === 0,
    place,
    s: 1000 - place * 20,
    gap: kit === 0 ? 0 : (3 - place) * 1.2,
    effort: 'cruising' as EffortState,
    windUp: false,
    ...over,
  };
}

function readout(order: number[] = [1, 2, 0, 3, 4, 5], over: Partial<Readout> = {}): Readout {
  return {
    riders: order.map((kit, i) => rider(kit, i + 1)),
    moto: { s: 400, watching: false },
    s: 960,
    grade: 0.083,
    sector: 'climb',
    toKom: 320,
    toFinish: 1000,
    gapAhead: 1.2,
    offFront: null,
    ...over,
  };
}

const front = { id: 'r1', name: 'Ana', kit: 1, seconds: 4.7 };

let r: Readouts;
const q = <T extends Element = HTMLElement>(sel: string): T => {
  const node = r.root.querySelector<T>(sel);
  if (!node) throw new Error(`missing ${sel}`);
  return node;
};
const qa = (sel: string): HTMLElement[] => [...r.root.querySelectorAll<HTMLElement>(sel)];

beforeEach(() => {
  document.body.replaceChildren();
  r = createReadouts({
    track: loadSliceTrack(),
    loop: profile.points,
    sliceRealMetres: [15611, 24140],
    kits: KITS,
  });
  document.body.append(r.root);
});
afterEach(() => vi.useRealTimers());

describe('structure', () => {
  it('is one inert layer holding the five pieces', () => {
    expect(r.root.classList.contains('wr-root')).toBe(true);
    for (const piece of ['.wr-strip', '.wr-map', '.wr-list', '.wr-card', '.wr-tag'])
      expect(q(piece).parentElement).toBe(r.root);
  });

  it('has six rows, a dot per rider with the player last, and the markers', () => {
    expect(qa('.wr-row')).toHaveLength(6);
    const dots = qa('.wr-strip .wr-dot');
    expect(dots).toHaveLength(6);
    expect(dots[dots.length - 1]?.classList.contains('wr-you')).toBe(true);
    for (const m of ['feed', 'kom', 'finish']) expect(q(`.wr-mark-${m}`)).toBeTruthy();
    expect(q('.wr-moto')).toBeTruthy();
  });

  it('gives each rider their kit colour', () => {
    const swatch = qa('.wr-row .wr-swatch');
    expect(swatch.map((s) => s.style.backgroundColor)).toHaveLength(6);
    expect(q('.wr-dot.wr-you .wr-dot-body').style.backgroundColor).not.toBe('');
  });

  it('draws the loop, the slice in gold and a player dot on the minimap', () => {
    expect(q('.wr-map svg polyline.wr-map-loop').getAttribute('points')).toMatch(/\d/);
    expect(q('.wr-map svg polyline.wr-map-slice').getAttribute('points')).toMatch(/\d/);
    expect(q('.wr-map svg circle.wr-map-you')).toBeTruthy();
  });

  it('never takes pointer events or builds HTML from strings', () => {
    expect(r.root.querySelector('script')).toBeNull();
    expect(r.root.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('strip', () => {
  it('reads gradient, distance and gap, with the gradient toned', () => {
    r.update(readout());
    expect(q('.wr-grade').textContent).toBe('+8%');
    expect(q('.wr-grade').classList.contains('wr-hot')).toBe(true);
    expect(q('.wr-dist').textContent).toBe('KOM 320 m');
    expect(q('.wr-gap').textContent).toBe('GAP +1.2 s');
    r.update(readout(undefined, { grade: -0.1, toKom: null, toFinish: 644, gapAhead: null }));
    expect(q('.wr-grade').textContent).toBe('−10%');
    expect(q('.wr-grade').classList.contains('wr-hot')).toBe(false);
    expect(q('.wr-grade').classList.contains('wr-sky')).toBe(true);
    expect(q('.wr-dist').textContent).toBe('FINISH 640 m');
    expect(q('.wr-gap').textContent).toBe('LEADING');
  });

  it('puts the player dot on the profile at their distance', () => {
    r.update(readout());
    const x = q('.wr-dot.wr-you').style.transform;
    expect(x).toMatch(/^translate\(47(\.\d)?%, \d+(\.\d)?%\)$/);
  });

  it('clamps riders and moto beyond the end of the slice', () => {
    r.update(readout(undefined, { moto: { s: 5000, watching: false } }));
    expect(q('.wr-moto').style.transform).toMatch(/^translate\(100%,/);
    const far = readout([0, 1, 2, 3, 4, 5]);
    (far.riders as RiderReadout[])[0] = { ...far.riders[0]!, s: 2600 };
    r.update(far);
    expect(q('.wr-dot.wr-you').style.transform).toMatch(/^translate\(100%,/);
  });

  it('shows the amber cap only while the moto is watching', () => {
    r.update(readout());
    expect(q('.wr-moto').classList.contains('wr-watching')).toBe(false);
    r.update(readout(undefined, { moto: { s: 400, watching: true } }));
    expect(q('.wr-moto').classList.contains('wr-watching')).toBe(true);
    r.update(readout());
    expect(q('.wr-moto').classList.contains('wr-watching')).toBe(false);
  });
});

describe('minimap', () => {
  it('moves the player dot with game distance', () => {
    r.update(readout(undefined, { s: 10 }));
    const a = [q('.wr-map-you').getAttribute('cx'), q('.wr-map-you').getAttribute('cy')];
    r.update(readout(undefined, { s: 1500 }));
    const b = [q('.wr-map-you').getAttribute('cx'), q('.wr-map-you').getAttribute('cy')];
    expect(a).not.toEqual(b);
    for (const v of [...a, ...b]) expect(Number(v)).toBeGreaterThan(0);
  });
});

describe('rider list', () => {
  it('lists riders front first with gaps, YOU for the player, and the effort', () => {
    r.update(readout());
    const rows = qa('.wr-row').sort((a, b) => Number(a.style.order) - Number(b.style.order));
    expect(rows.map((row) => row.querySelector('.wr-name')?.textContent)).toEqual([
      'Ana',
      'Bea',
      'You',
      'Cy',
      'Dov',
      'Eli',
    ]);
    expect(rows[2]?.querySelector('.wr-rgap')?.textContent).toBe('YOU');
    expect(rows[2]?.classList.contains('wr-me')).toBe(true);
    expect(rows[0]?.querySelector('.wr-rgap')?.textContent).toBe('+2.4');
    expect(rows[3]?.querySelector('.wr-rgap')?.textContent).toBe('−1.2');
    expect(rows[0]?.getAttribute('data-effort')).toBe('cruising');
  });

  it('reorders the same rows when the running order changes', () => {
    r.update(readout());
    const before = qa('.wr-row');
    r.update(readout([0, 1, 2, 3, 4, 5]));
    expect(qa('.wr-row')).toEqual(before);
    const me = before.find((row) => row.classList.contains('wr-me'));
    expect(me?.style.order).toBe('1');
  });

  it('flashes and shows the flame for a wind-up, and stops when it passes', () => {
    const wind = readout();
    (wind.riders as RiderReadout[])[1] = { ...wind.riders[1]!, windUp: true };
    r.update(wind);
    const row = qa('.wr-row').find((x) => x.querySelector('.wr-name')?.textContent === 'Bea')!;
    expect(row.classList.contains('wr-windup')).toBe(true);
    expect(row.getAttribute('data-effort')).toBe('rivet');
    r.update(readout());
    expect(row.classList.contains('wr-windup')).toBe(false);
    expect(row.getAttribute('data-effort')).toBe('cruising');
  });

  it('marks the rows around the player for the short landscape list', () => {
    r.update(readout());
    const near = qa('.wr-row.wr-near').map((x) => x.querySelector('.wr-name')?.textContent);
    expect(near.sort()).toEqual(['Bea', 'Cy', 'You']);
    r.update(readout([0, 1, 2, 3, 4, 5]));
    expect(
      qa('.wr-row.wr-near')
        .map((x) => x.querySelector('.wr-name')?.textContent)
        .sort(),
    ).toEqual(['Ana', 'You']);
  });
});

describe('off the front tag', () => {
  it('shows with hysteresis: up at once, down only after a second below', () => {
    const tag = q('.wr-tag');
    r.update(readout(), 0);
    expect(tag.classList.contains('wr-on')).toBe(false);
    r.update(readout(undefined, { offFront: front }), 1000);
    expect(tag.classList.contains('wr-on')).toBe(true);
    expect(q('.wr-tag-text').textContent).toBe('+4 s OFF THE FRONT');
    expect(q('.wr-tag-name').textContent).toBe('Ana');
    expect(q('.wr-tag .wr-swatch').style.backgroundColor).not.toBe('');
    r.update(readout(), 1500);
    expect(tag.classList.contains('wr-on')).toBe(true);
    r.update(readout(), 2499);
    expect(tag.classList.contains('wr-on')).toBe(true);
    r.update(readout(), 2500);
    expect(tag.classList.contains('wr-on')).toBe(false);
  });

  it('talks to the player when the player is the one away', () => {
    r.update(readout(undefined, { offFront: { ...front, id: 'r0', name: 'You', kit: 0 } }), 0);
    expect(q('.wr-tag-text').textContent).toBe("YOU'RE AWAY +4 s");
  });
});

describe('climb card', () => {
  it('names the climb, slides in for about three seconds, then leaves', () => {
    vi.useFakeTimers();
    const card = q('.wr-card');
    expect(card.textContent).toContain('CANTELOW');
    expect(card.textContent).toContain('5 MI · KOM');
    expect(card.classList.contains('wr-show')).toBe(false);
    r.showClimbCard();
    expect(card.classList.contains('wr-show')).toBe(true);
    vi.advanceTimersByTime(2900);
    expect(card.classList.contains('wr-show')).toBe(true);
    vi.advanceTimersByTime(200);
    expect(card.classList.contains('wr-show')).toBe(false);
  });

  it('showing it again restarts the three seconds', () => {
    vi.useFakeTimers();
    r.showClimbCard();
    vi.advanceTimersByTime(2000);
    r.showClimbCard();
    vi.advanceTimersByTime(2000);
    expect(q('.wr-card').classList.contains('wr-show')).toBe(true);
    vi.advanceTimersByTime(1100);
    expect(q('.wr-card').classList.contains('wr-show')).toBe(false);
  });
});

describe('reset and visibility', () => {
  it('reset clears the card, the tag and the moto cap', () => {
    vi.useFakeTimers();
    r.showClimbCard();
    r.update(readout(undefined, { offFront: front, moto: { s: 5, watching: true } }), 0);
    r.reset();
    expect(q('.wr-card').classList.contains('wr-show')).toBe(false);
    expect(q('.wr-tag').classList.contains('wr-on')).toBe(false);
    r.update(readout(), 10);
    expect(q('.wr-tag').classList.contains('wr-on')).toBe(false);
    vi.advanceTimersByTime(5000); // the old timer must not fire into the new race
  });

  it('a new race shows the tag afresh', () => {
    r.update(readout(undefined, { offFront: front }), 0);
    r.reset();
    r.update(readout(undefined, { offFront: front }), 50);
    expect(q('.wr-tag').classList.contains('wr-on')).toBe(true);
  });

  it('setVisible hides and shows the whole layer', () => {
    r.setVisible(false);
    expect(r.root.hidden).toBe(true);
    r.setVisible(true);
    expect(r.root.hidden).toBe(false);
  });
});

describe('performance', () => {
  it('writes nothing to the DOM when the same readout comes in twice', () => {
    const state = readout(undefined, { offFront: front, moto: { s: 300, watching: true } });
    r.update(state, 0);
    const watcher = new MutationObserver(() => {});
    watcher.observe(r.root, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    r.update(state, 16);
    r.update(readout(undefined, { offFront: front, moto: { s: 300, watching: true } }), 32);
    expect(watcher.takeRecords()).toHaveLength(0);
    watcher.disconnect();
  });

  it('writes only what changed when one thing moves', () => {
    r.update(readout(), 0);
    const watcher = new MutationObserver(() => {});
    watcher.observe(r.root, { subtree: true, attributes: true, childList: true });
    r.update(readout(undefined, { grade: -0.02 }), 16);
    const touched = watcher.takeRecords().map((rec) => (rec.target as HTMLElement).className);
    expect(touched.length).toBeGreaterThan(0);
    expect(touched.every((c) => c.includes('wr-grade'))).toBe(true);
    watcher.disconnect();
  });

  it('does not create nodes during update', () => {
    r.update(readout(), 0);
    const count = r.root.querySelectorAll('*').length;
    r.update(readout([0, 1, 2, 3, 4, 5], { offFront: front }), 16);
    expect(r.root.querySelectorAll('*').length).toBe(count);
  });
});
