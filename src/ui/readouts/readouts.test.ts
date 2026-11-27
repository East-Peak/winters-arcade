import { loopTrack } from '../../test/loopCourse';
import { SLICE_MARKS } from '../../test/sliceMarks';
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import profile from '../../data/course-profile.json';
import type { EffortState, Readout, RiderReadout } from '../../game/readout';
import type { NeighbourGap, RaceGroup, Situation, SituationRider } from '../../game/situation';
import { loadSliceTrack } from '../../track';
import { gapToY, YOU_Y } from './bunch';
import { fitOutline, gameToRealMetres, pointAtRealMetres, toPoints } from './course';
import { createReadouts, type Frame, type Readouts } from './index';
import { MAP_BOX } from './minimap';

const KITS = ['#ff3d6e', '#1fa6a0', '#f08a1c', '#6b4fd8', '#9bd13a', '#2b4fa8'];
const NAMES = ['You', 'Ana', 'Bea', 'Cy', 'Dov', 'Eli'];
const track = loadSliceTrack();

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

const sr = (kit: number, over: Partial<SituationRider> = {}): SituationRider => ({
  kit,
  isPlayer: kit === 0,
  effort: 'cruising',
  windUp: false,
  ...over,
});
const grp = (kits: number[], gap: number, over: Partial<RaceGroup> = {}): RaceGroup => ({
  riders: kits.map((k) => sr(k)),
  size: kits.length,
  hasPlayer: kits.includes(0),
  gap,
  ...over,
});
const near = (seconds: number, trend: NeighbourGap['trend'], size = 1): NeighbourGap => ({
  seconds,
  size,
  trend,
});

/** One group of six, you in the middle of it. */
const BUNCH: Situation = {
  groups: [grp([1, 2, 0, 3, 4, 5], 0)],
  ahead: null,
  behind: null,
  offTheBack: false,
  away: false,
  moto: { gap: 2, watching: false },
  chase: 1,
};
const sit = (over: Partial<Situation> = {}): Situation => ({ ...BUNCH, ...over });
const frame = (
  over: { readout?: Readout; situation?: Situation; you?: Frame['you'] } = {},
): Frame => ({
  readout: over.readout ?? readout(),
  situation: over.situation ?? BUNCH,
  ...(over.you ? { you: over.you } : {}),
});

let r: Readouts;
const q = <T extends Element = HTMLElement>(sel: string): T => {
  const node = r.root.querySelector<T>(sel);
  if (!node) throw new Error(`missing ${sel}`);
  return node;
};
const qa = (sel: string): HTMLElement[] => [...r.root.querySelectorAll<HTMLElement>(sel)];
const tr = (sel: string): string => q(sel).style.transform;

beforeEach(() => {
  document.body.replaceChildren();
  r = createReadouts({
    track,
    loop: profile.points,
    sliceRealMetres: [15611, 24140],
    kits: KITS,
  });
  document.body.append(r.root);
});
afterEach(() => vi.useRealTimers());

const rgb = (css: string): string => {
  const probe = document.createElement('i');
  probe.style.backgroundColor = css;
  return probe.style.backgroundColor;
};
/** The y of a pin layer, percent down its lane. */
const ty = (sel: string): number => parseFloat(tr(sel).split(', ')[1]!);
/** A header's visible lines joined with a space. */
const lines = (sel: string): string =>
  qa(`${sel} .wr-line`)
    .filter((l) => !l.hidden)
    .map((l) => l.textContent)
    .join(' ');

describe('structure', () => {
  it('is one inert layer: radar, road ahead, minimap and card; no strip, tag or rider list', () => {
    expect(r.root.classList.contains('wr-root')).toBe(true);
    for (const piece of ['.wr-radar', '.wr-road', '.wr-map', '.wr-card'])
      expect(q(piece).parentElement).toBe(r.root);
    expect(r.root.querySelector('.wr-strip')).toBeNull();
    expect(r.root.querySelector('.wr-list')).toBeNull();
    expect(r.root.querySelector('.wr-row')).toBeNull();
    expect(r.root.querySelector('.wr-tag')).toBeNull();
    expect(r.root.getAttribute('aria-hidden')).toBe('true');
  });

  it('has a dot per kit, the player last', () => {
    const dots = qa('.wr-radar .wr-rdot');
    expect(dots).toHaveLength(6);
    expect(dots[dots.length - 1]?.classList.contains('wr-you')).toBe(true);
  });
});

describe('bunch radar: dots', () => {
  it('colours dots by kit, not position', () => {
    const colours = qa('.wr-radar .wr-rdot .wr-rdot-body').map((d) => d.style.backgroundColor);
    expect(colours).toEqual([1, 2, 3, 4, 5, 0].map((k) => rgb(KITS[k]!)));
  });

  it('fixes the player at 62% down and puts a rival up the road above, behind below', () => {
    r.update(frame({ situation: sit({ groups: [grp([1], 4), grp([0], 0), grp([2], -3)] }) }));
    expect(tr('.wr-rdot.wr-you')).toBe(`translate(0%, ${YOU_Y}%)`);
    const dot = (kit: number): HTMLElement =>
      qa('.wr-radar .wr-rdot')[[1, 2, 3, 4, 5, 0].indexOf(kit)]!;
    const y = (kit: number): number => parseFloat(dot(kit).style.transform.split(', ')[1]!);
    expect(y(1)).toBeCloseTo(gapToY(4), 1);
    expect(y(2)).toBeCloseTo(gapToY(-3), 1);
    expect(y(1)).toBeLessThan(YOU_Y);
  });

  it('draws a six-rider bunch two-abreast: columns alternate, front highest', () => {
    r.update(frame());
    const dots = qa('.wr-radar .wr-rdot');
    const byKit = (kit: number): HTMLElement => dots[[1, 2, 3, 4, 5, 0].indexOf(kit)]!;
    const k = (kit: number): number => parseFloat(byKit(kit).style.getPropertyValue('--k'));
    const order = [1, 2, 0, 3, 4, 5]; // front first, as the bunch is listed
    for (let i = 1; i < order.length; i++) expect(k(order[i]!)).toBeGreaterThan(k(order[i - 1]!));
    expect(byKit(0).style.getPropertyValue('--c')).toBe('0');
    expect(
      new Set(order.filter((x) => x).map((x) => byKit(x).style.getPropertyValue('--c'))),
    ).toEqual(new Set(['1', '-1']));
  });

  it('spaces the riders of a bunch by pitch index', () => {
    r.update(frame());
    const ks = qa('.wr-radar .wr-rdot').map((d) => d.style.getPropertyValue('--k'));
    expect(new Set(ks).size).toBe(6);
  });

  it('flags the spark for effort rivet and the flash for a wind-up', () => {
    const g: RaceGroup = {
      riders: [sr(1, { effort: 'rivet' }), sr(0), sr(2, { windUp: true })],
      size: 3,
      hasPlayer: true,
      gap: 0,
    };
    r.update(frame({ situation: sit({ groups: [g] }) }));
    const dots = qa('.wr-radar .wr-rdot');
    const byKit = (k: number): HTMLElement => dots[[1, 2, 3, 4, 5, 0].indexOf(k)]!;
    expect(byKit(1).classList.contains('wr-rivet')).toBe(true);
    expect(byKit(1).classList.contains('wr-windup')).toBe(false);
    expect(byKit(2).classList.contains('wr-windup')).toBe(true);
    expect(byKit(0).classList.contains('wr-rivet')).toBe(false);
    r.update(frame());
    expect(qa('.wr-radar .wr-windup, .wr-radar .wr-rivet')).toHaveLength(0);
  });

  it('hides the dots of riders not in the situation', () => {
    r.update(frame({ situation: sit({ groups: [grp([1, 0, 2], 0)] }) }));
    expect(qa('.wr-radar .wr-rdot').filter((d) => d.hidden)).toHaveLength(3);
    r.update(frame());
    expect(qa('.wr-radar .wr-rdot').filter((d) => d.hidden)).toHaveLength(0);
  });

  it('shows ×2 for a foreign group of exactly two, and nothing for one', () => {
    r.update(frame({ situation: sit({ groups: [grp([1, 2], 5), grp([0], 0), grp([3], -4)] }) }));
    expect(
      qa('.wr-count')
        .filter((c) => !c.hidden)
        .map((c) => c.textContent),
    ).toEqual(['×2']);
  });

  it('shows a count only for rival groups of two or more', () => {
    r.update(
      frame({ situation: sit({ groups: [grp([1, 2, 3], 5), grp([0, 4], 0), grp([5], -3)] }) }),
    );
    const shown = qa('.wr-count').filter((c) => !c.hidden);
    expect(shown.map((c) => c.textContent)).toEqual(['×3']);
  });

  it('has the YOU label and the 1 s / 5 s ticks on the lane', () => {
    expect(q('.wr-youlabel').textContent).toBe('YOU');
    expect(
      qa('.wr-tick-label')
        .map((t) => t.textContent)
        .sort(),
    ).toEqual(['1s', '1s', '5s', '5s']);
  });
});

describe('bunch radar: chips', () => {
  const split = sit({
    groups: [grp([1], 5), grp([0, 2], 0), grp([3], -6)],
    ahead: near(2.1, 'closing'),
    behind: near(4, 'opening'),
  });

  it('measures the chips from you when the frame carries player gaps', () => {
    r.update(
      frame({ situation: split, you: { ahead: near(1.7, 'steady'), behind: near(2.2, 'steady') } }),
    );
    expect(q('.wr-chip-ahead').textContent).toContain('1.7 s');
    expect(q('.wr-chip-behind').textContent).toContain('2.2 s');
  });

  it('shows a chip each way with seconds, a side-independent glyph and the trend', () => {
    r.update(frame({ situation: split }));
    const a = q('.wr-chip-ahead');
    expect(a.hidden).toBe(false);
    expect(a.textContent).toContain('2.1 s');
    expect(a.getAttribute('data-trend')).toBe('closing');
    expect(a.textContent).toContain('▶◀');
    const b = q('.wr-chip-behind');
    expect(b.textContent).toContain('4.0 s');
    expect(b.getAttribute('data-trend')).toBe('opening');
    expect(b.textContent).toContain('◀▶');
  });

  it('uses the same glyph and trend for the same meaning on both sides', () => {
    for (const [trend, glyph] of [
      ['closing', '▶◀'],
      ['opening', '◀▶'],
      ['steady', '='],
    ] as const) {
      r.reset();
      r.update(
        frame({
          situation: sit({
            groups: [grp([1], 5), grp([0], 0), grp([3], -5)],
            ahead: near(5, trend),
            behind: near(5, trend),
          }),
        }),
        0,
      );
      for (const side of ['ahead', 'behind']) {
        expect(q(`.wr-chip-${side}`).getAttribute('data-trend')).toBe(trend);
        expect(q(`.wr-chip-${side} .wr-chip-arrow`).textContent).toBe(glyph);
      }
    }
  });

  it('puts a chip between your cluster and the next one', () => {
    r.update(frame({ situation: split }));
    const y = ty('.wr-chip-ahead');
    expect(y).toBeLessThan(YOU_Y);
    expect(y).toBeGreaterThan(gapToY(5));
  });

  it('hides a chip when its neighbour is null, and when no group is placed there', () => {
    r.update(frame({ situation: split }));
    r.update(
      frame({
        situation: sit({ groups: [grp([1], 5), grp([0, 2], 0)], ahead: near(2.1, 'steady') }),
      }),
    );
    expect(q('.wr-chip-ahead').hidden).toBe(false);
    expect(q('.wr-chip-behind').hidden).toBe(true);
    r.update(frame());
    expect(q('.wr-chip-ahead').hidden).toBe(true);
    // a neighbour with no group drawn there has nowhere to put its chip
    r.update(frame({ situation: sit({ ahead: near(2.1, 'steady') }) }));
    expect(q('.wr-chip-ahead').hidden).toBe(true);
  });

  it('hides the chip for a gap that is not a number and never prints NaN', () => {
    r.update(
      frame({ situation: sit({ groups: [grp([1], 3), grp([0], 0)], ahead: near(NaN, 'steady') }) }),
    );
    expect(q('.wr-chip-ahead').hidden).toBe(true);
    expect(r.root.textContent).not.toContain('NaN');
  });

  it('holds a change of trend for 500 ms so the chip cannot flicker', () => {
    const at = (trend: NeighbourGap['trend']): Frame =>
      frame({ situation: sit({ groups: [grp([1], 5), grp([0], 0)], ahead: near(5, trend) }) });
    r.update(at('closing'), 0);
    r.update(at('opening'), 100);
    r.update(at('opening'), 599);
    expect(q('.wr-chip-ahead').getAttribute('data-trend')).toBe('closing');
    r.update(at('opening'), 600);
    expect(q('.wr-chip-ahead').getAttribute('data-trend')).toBe('opening');
  });
});

describe('bunch radar: state tag', () => {
  it('reads the bunch size, SOLO, OFF THE BACK with chase, and AWAY', () => {
    vi.useFakeTimers();
    const text = (): string => lines('.wr-state');
    r.update(frame(), 0);
    expect(text()).toBe('IN THE BUNCH ×6');
    expect(q('.wr-chase').hidden).toBe(true);
    r.update(frame({ situation: sit({ groups: [grp([0], 0)] }) }), 5000);
    r.update(frame({ situation: sit({ groups: [grp([0], 0)] }) }), 6000);
    expect(text()).toBe('SOLO');
    const back = sit({
      groups: [grp([1], 3), grp([0], 0)],
      ahead: near(3, 'opening'),
      offTheBack: true,
      chase: 1.18,
    });
    r.update(frame({ situation: back }), 7000);
    r.update(frame({ situation: back }), 8000);
    expect(text()).toBe('OFF THE BACK');
    expect(q('.wr-state').classList.contains('wr-hot')).toBe(true);
    expect(q('.wr-chase').hidden).toBe(false);
    expect(lines('.wr-chase')).toBe('CHASE +18%');
    const away = sit({
      groups: [grp([0], 0), grp([1], -5)],
      behind: near(5, 'steady'),
      away: true,
    });
    r.update(frame({ situation: away }), 9000);
    r.update(frame({ situation: away }), 10000);
    expect(text()).toBe('AWAY');
    expect(q('.wr-state').classList.contains('wr-gold')).toBe(true);
    expect(q('.wr-chase').hidden).toBe(true);
  });

  it('shows the chase bonus only while off the back', () => {
    r.update(frame({ situation: sit({ chase: 1.3 }) }), 0);
    expect(q('.wr-chase').hidden).toBe(true);
  });

  it('holds a change for a second so it cannot flicker', () => {
    r.update(frame(), 0);
    const solo = sit({ groups: [grp([0], 0)] });
    r.update(frame({ situation: solo }), 100);
    r.update(frame({ situation: solo }), 1000);
    expect(lines('.wr-state')).toBe('IN THE BUNCH ×6');
    r.update(frame({ situation: solo }), 1100);
    expect(lines('.wr-state')).toBe('SOLO');
  });
});

describe('bunch radar: the ref', () => {
  it('is drawn up the road from you when its gap says so, with a REF label', () => {
    r.update(frame({ situation: sit({ moto: { gap: 4, watching: false } }) }));
    expect(ty('.wr-moto')).toBeLessThan(YOU_Y);
    expect(q('.wr-moto .wr-moto-label').textContent).toBe('REF');
    const kids = [...q('.wr-rlane').children];
    expect(kids.indexOf(q('.wr-moto'))).toBeGreaterThan(kids.indexOf(q('.wr-rdot.wr-you')));
  });

  it('shows the amber cap only while watching', () => {
    r.update(frame());
    expect(q('.wr-moto').classList.contains('wr-watching')).toBe(false);
    r.update(frame({ situation: sit({ moto: { gap: 2, watching: true } }) }));
    expect(q('.wr-moto').classList.contains('wr-watching')).toBe(true);
    r.update(frame());
    expect(q('.wr-moto').classList.contains('wr-watching')).toBe(false);
  });
});

describe('road ahead', () => {
  it('has 40 band slices, a ridge line, and your dot at the left edge', () => {
    expect(qa('.wr-slice')).toHaveLength(40);
    expect(q('.wr-ridge')).toBeTruthy();
    r.update(frame());
    expect(tr('.wr-me-dot')).toMatch(/^translate\(0%, /);
  });

  it('colours each slice by its band and sizes it to the terrain', () => {
    r.update(frame());
    const bands = new Set(qa('.wr-slice').map((s) => s.getAttribute('data-band')));
    for (const b of bands) expect(['down', 'flat', 'rolling', 'climb', 'steep']).toContain(b);
    expect(bands.size).toBeGreaterThan(0);
    for (const s of qa('.wr-slice')) expect(Number(s.getAttribute('height'))).toBeGreaterThan(0);
  });

  it('shows a steep ramp coming into the window', () => {
    r.update(frame({ readout: readout(undefined, { s: 280 }) }));
    const bands = qa('.wr-slice').map((s) => s.getAttribute('data-band'));
    expect(bands.some((b) => b === 'climb' || b === 'steep')).toBe(true);
  });

  it('reads the gradient and the distance to the KOM, then the finish', () => {
    r.update(frame());
    expect(q('.wr-road .wr-grade').textContent).toBe('+8%');
    expect(q('.wr-road .wr-grade').classList.contains('wr-hot')).toBe(true);
    expect(q('.wr-dist').textContent).toBe('KOM 320 m');
    r.update(frame({ readout: readout(undefined, { grade: -0.1, toKom: null, toFinish: 644 }) }));
    expect(q('.wr-road .wr-grade').classList.contains('wr-sky')).toBe(true);
    expect(q('.wr-dist').textContent).toBe('FINISH 640 m');
  });

  it('flags the marks that are in the window, with a distance, and hides the rest', () => {
    r.update(frame({ readout: readout(undefined, { s: 900 }) })); // KOM at 1100 is 200 m ahead
    expect(q('.wr-road .wr-mark-kom').hidden).toBe(false);
    expect(parseFloat(q('.wr-road .wr-mark-kom').style.left)).toBeCloseTo(50, 1);
    expect(q('.wr-road .wr-mark-kom .wr-mark-dist').textContent).toBe('200 m');
    expect(q('.wr-road .wr-mark-feed').hidden).toBe(true);
    expect(q('.wr-road .wr-mark-finish').hidden).toBe(true);
    r.update(frame({ readout: readout(undefined, { s: 0 }) }));
    expect(q('.wr-road .wr-mark-feed').hidden).toBe(false);
    expect(q('.wr-road .wr-mark-kom').hidden).toBe(true);
  });

  it('draws the course progress line with ticks at the feed, KOM and finish', () => {
    r.update(frame({ readout: readout(undefined, { s: 500 }) }));
    expect(q('.wr-progress-fill').style.width).toBe('25%');
    const ticks = qa('.wr-progress-tick').map((t) => parseFloat(t.style.left));
    expect(ticks[0]).toBeCloseTo((SLICE_MARKS.feedHandUp / track.length) * 100, 3);
    expect(ticks[1]).toBeCloseTo((SLICE_MARKS.summit / track.length) * 100, 3);
    expect(ticks[2]).toBeCloseTo((SLICE_MARKS.finish / track.length) * 100, 3);
  });

  it('redraws the terrain only after the rider has moved 5 m', () => {
    r.update(frame({ readout: readout(undefined, { s: 600 }) }));
    const watcher = new MutationObserver(() => {});
    watcher.observe(q('.wr-chart'), { subtree: true, attributes: true });
    r.update(frame({ readout: readout(undefined, { s: 603 }) }));
    expect(watcher.takeRecords()).toHaveLength(0);
    r.update(frame({ readout: readout(undefined, { s: 606 }) }));
    expect(watcher.takeRecords().length).toBeGreaterThan(0);
    watcher.disconnect();
  });
});

describe('minimap', () => {
  it('moves the player dot through the sectors on the real loop', () => {
    const pts = toPoints(profile.points);
    const fit = fitOutline(pts, MAP_BOX);
    for (const s of [300, 1100]) {
      r.update(frame({ readout: readout(undefined, { s }) }));
      const at = fit.map(
        pointAtRealMetres(profile.points, pts, gameToRealMetres(track.course.sectors, s)),
      );
      expect(Number(q('.wr-map-you').getAttribute('cx'))).toBeCloseTo(at.x, 1);
      expect(Number(q('.wr-map-you').getAttribute('cy'))).toBeCloseTo(at.y, 1);
    }
  });
});

describe('climb card', () => {
  it('slides in for about three seconds, then leaves; again restarts it', () => {
    vi.useFakeTimers();
    const card = q('.wr-card');
    expect(card.textContent).toContain('CANTELOW');
    r.showClimbCard();
    expect(card.classList.contains('wr-show')).toBe(true);
    vi.advanceTimersByTime(2000);
    r.showClimbCard();
    vi.advanceTimersByTime(2000);
    expect(card.classList.contains('wr-show')).toBe(true);
    vi.advanceTimersByTime(1100);
    expect(card.classList.contains('wr-show')).toBe(false);
  });
});

describe('climb card under the pause menu', () => {
  it('keeps the card up for the time it had left, not the time the pause took', () => {
    vi.useFakeTimers();
    const card = q('.wr-card');
    r.showClimbCard();
    vi.advanceTimersByTime(1000);
    r.pause();
    vi.advanceTimersByTime(60_000);
    expect(card.classList.contains('wr-show')).toBe(true);
    r.resume();
    vi.advanceTimersByTime(1900);
    expect(card.classList.contains('wr-show')).toBe(true);
    vi.advanceTimersByTime(200);
    expect(card.classList.contains('wr-show')).toBe(false);
  });
});

describe('reset and visibility', () => {
  it('reset clears the card, the cap, the flashes, the held state and the chips', () => {
    vi.useFakeTimers();
    r.showClimbCard();
    const away = sit({
      groups: [grp([0], 0), grp([1], -5)],
      behind: near(5, 'steady'),
      away: true,
      moto: { gap: 1, watching: true },
    });
    r.update(frame({ situation: away }), 0);
    expect(lines('.wr-state')).toBe('AWAY');
    r.reset();
    expect(q('.wr-card').classList.contains('wr-show')).toBe(false);
    expect(q('.wr-moto').classList.contains('wr-watching')).toBe(false);
    expect(q('.wr-chip-behind').hidden).toBe(true);
    r.update(frame(), 10);
    expect(lines('.wr-state')).toBe('IN THE BUNCH ×6');
    vi.advanceTimersByTime(5000);
  });

  it('a new race redraws the road from scratch', () => {
    r.update(frame());
    r.reset();
    const watcher = new MutationObserver(() => {});
    watcher.observe(q('.wr-chart'), { subtree: true, attributes: true });
    r.update(frame({ readout: readout(undefined, { s: 964 }) })); // 4 m on: only a reset redraws
    expect(watcher.takeRecords().length).toBeGreaterThan(0);
  });

  it('setVisible hides and shows the whole layer', () => {
    r.setVisible(false);
    expect(r.root.hidden).toBe(true);
    r.setVisible(true);
    expect(r.root.hidden).toBe(false);
  });
});

describe('performance', () => {
  const busy = (i: number): Frame => {
    const s = 300 + i * 4;
    const gap = 1 + (i % 9);
    return {
      readout: readout(i % 2 ? [1, 2, 0, 3, 4, 5] : [0, 1, 2, 3, 4, 5], {
        s,
        grade: ((i % 25) - 8) / 100,
        toKom: 800 - i * 4,
      }),
      situation: sit({
        groups: [grp([1, 2], gap + 2), grp([0, 3], 0), grp([4, 5], -gap)],
        ahead: near(gap, i % 3 ? 'closing' : 'opening'),
        behind: near(gap, 'steady'),
        chase: 1 + (i % 5) / 20,
        offTheBack: i % 7 === 0,
        moto: { gap: gap - 4, watching: i % 2 === 0 },
      }),
    };
  };

  it('writes nothing when the same frame comes in twice', () => {
    const f = busy(7);
    r.update(f, 0);
    const watcher = new MutationObserver(() => {});
    watcher.observe(r.root, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    r.update(f, 16);
    r.update({ readout: f.readout, situation: f.situation }, 32);
    expect(watcher.takeRecords()).toHaveLength(0);
    watcher.disconnect();
  });

  it('creates and removes no nodes over 200 changing frames (40 slices are reused)', () => {
    r.update(busy(0), 0);
    const count = r.root.querySelectorAll('*').length;
    const watcher = new MutationObserver(() => {});
    watcher.observe(r.root, { subtree: true, childList: true });
    for (let i = 1; i <= 200; i++) r.update(busy(i), i * 16);
    expect(watcher.takeRecords()).toHaveLength(0);
    expect(r.root.querySelectorAll('*').length).toBe(count);
    expect(qa('.wr-slice')).toHaveLength(40);
    watcher.disconnect();
  });
});

describe('road: course end, flags, ticks', () => {
  it('draws no fill for slices that start at or past the end of the course', () => {
    r.update(frame({ readout: readout(undefined, { s: 1900 }) }));
    const slices = qa('.wr-slice');
    expect(Number(slices[9]!.getAttribute('height'))).toBeGreaterThan(0); // starts at 1990 m
    expect(Number(slices[10]!.getAttribute('height'))).toBe(0); // starts at 2000 m
    expect(Number(slices[39]!.getAttribute('height'))).toBe(0);
  });

  it('flips a flag label to the left of the flag only past 60% of the window', () => {
    r.update(frame({ readout: readout(undefined, { s: 900 }) })); // KOM 200 m ahead: 50%
    expect(q('.wr-mark-kom').classList.contains('wr-flip')).toBe(false);
    r.update(frame({ readout: readout(undefined, { s: 780 }) })); // KOM 320 m ahead: 80%
    expect(q('.wr-mark-kom').classList.contains('wr-flip')).toBe(true);
  });

  it('keeps your dot inside the chart', () => {
    r.update(frame());
    const y = parseFloat(tr('.wr-me-dot').split(', ')[1]!);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThanOrEqual(85);
  });
});

describe('radar: tick labels', () => {
  it('hides the label of a tick that a foreign group count sits on', () => {
    r.update(frame({ situation: sit({ groups: [grp([1, 2], 1), grp([0], 0)] }) }));
    const labels = qa('.wr-tick-label');
    expect(labels[2]!.hidden).toBe(true); // the +1 s tick
    expect(labels[0]!.hidden).toBe(false);
    r.update(frame({ situation: sit({ groups: [grp([0], 0)] }) }));
    expect(qa('.wr-tick-label').every((l) => !l.hidden)).toBe(true);
  });
});

describe('dispose', () => {
  it('can be torn down without error and leaves the layer in place', () => {
    r.update(frame());
    expect(() => r.dispose()).not.toThrow();
    expect(r.root.isConnected).toBe(true);
  });
});

describe('on a course of two laps', () => {
  const two = loopTrack(2);
  beforeEach(() => {
    document.body.replaceChildren();
    r = createReadouts({
      track: two,
      loop: profile.points,
      sliceRealMetres: [0, 4000],
      kits: KITS,
    });
    document.body.append(r.root);
  });

  it('puts the player dot at the same place on the loop on each lap', () => {
    const dot = (s: number): [string, string] => {
      r.update(frame({ readout: readout(undefined, { s }) }));
      return [q('.wr-map-you').getAttribute('cx') ?? '', q('.wr-map-you').getAttribute('cy') ?? ''];
    };
    expect(dot(700)).toEqual(dot(300));
    expect(dot(300)).not.toEqual(dot(100));
  });

  it('fills the progress line over the whole race, and ticks every zone, KOM and the finish', () => {
    r.update(frame({ readout: readout(undefined, { s: 400 }) }));
    expect(q('.wr-progress-fill').style.width).toBe('50%');
    const ticks = qa('.wr-progress-tick').map((t) => parseFloat(t.style.left));
    // four feed zones, four KOMs, one finish
    expect(ticks).toHaveLength(9);
    expect(ticks[0]).toBeCloseTo((40 / 800) * 100, 3);
    expect(ticks[ticks.length - 1]).toBeCloseTo((790 / 800) * 100, 3);
  });
});
