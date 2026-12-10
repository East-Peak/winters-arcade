import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loopTrack } from '../../test/loopCourse';
import { SLICE_MARKS } from '../../test/sliceMarks';
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import profile from '../../data/course-profile.json';
import type { EffortState, Readout, RiderReadout } from '../../game/readout';
import type { NeighbourGap, RaceGroup, Situation, SituationRider } from '../../game/situation';
import { finishLine, firstOccurrence, lapLength, loadTrack, pieces } from '../../track';
import { CALM } from '../../sim';
import { AHEAD_ROOM, gapToY, YOU_Y } from './bunch';
import { fitOutline, gameToRealMetres, pointAtRealMetres, toPoints } from './course';
import { createReadouts, type Frame, type Readouts } from './index';
import { MAP_BOX } from './minimap';

const KITS = ['#ff3d6e', '#1fa6a0', '#f08a1c', '#6b4fd8', '#9bd13a', '#2b4fa8'];
const NAMES = ['You', 'Ana', 'Bea', 'Cy', 'Dov', 'Eli'];
const track = loadTrack('slice');

function rider(kit: number, place: number, over: Partial<RiderReadout> = {}): RiderReadout {
  return {
    id: `r${kit}`,
    name: NAMES[kit] as string,
    kit,
    isPlayer: kit === 0,
    place,
    s: 1000 - place * 20,
    v: 20,
    gap: kit === 0 ? 0 : (3 - place) * 1.2,
    effort: 'cruising' as EffortState,
    windUp: false,
    ...over,
  };
}

function readout(order: number[] = [1, 2, 0, 3, 4, 5], over: Partial<Readout> = {}): Readout {
  return {
    wind: CALM,
    riders: order.map((kit, i) => rider(kit, i + 1)),
    moto: { s: 400, watching: false },
    s: 960,
    grade: 0.083,
    sector: 'climb',
    toKom: 320,
    toFinish: 1000,
    lap: 1,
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
const frame = (over: { readout?: Readout; situation?: Situation; time?: number } = {}): Frame => ({
  time: over.time ?? 222.1,
  readout: over.readout ?? readout(),
  situation: over.situation ?? BUNCH,
});

/** The readout with these riders' gaps (kit to seconds), the rest as `readout` makes them. */
const withGaps = (gaps: Record<number, number>): Readout => {
  const base = readout();
  return {
    ...base,
    riders: base.riders.map((x) => (x.kit in gaps ? { ...x, gap: gaps[x.kit] as number } : x)),
  };
};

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
describe('structure', () => {
  it('is one inert layer: ladder, course strip, minimap and card; no list, tag or chips', () => {
    expect(r.root.classList.contains('wr-root')).toBe(true);
    for (const piece of ['.wr-radar', '.wr-road', '.wr-map', '.wr-card'])
      expect(q(piece).parentElement).toBe(r.root);
    expect(q('.wr-radar').classList.contains('plate')).toBe(true);
    for (const gone of ['.wr-strip', '.wr-list', '.wr-row', '.wr-tag', '.wr-chip', '.wr-state'])
      expect(r.root.querySelector(gone), gone).toBeNull();
    expect(r.root.getAttribute('aria-hidden')).toBeNull();
    expect(q('.wr-radar').getAttribute('aria-hidden')).toBe('true');
  });

  it('has a dot per kit, the player last', () => {
    const dots = qa('.wr-radar .wr-rdot');
    expect(dots).toHaveLength(6);
    expect(dots[dots.length - 1]?.classList.contains('wr-you')).toBe(true);
  });
});

describe('ladder: dots', () => {
  it('colours dots by kit, not position', () => {
    const colours = qa('.wr-radar .wr-rdot .wr-rdot-body').map((d) => d.style.backgroundColor);
    expect(colours).toEqual([1, 2, 3, 4, 5, 0].map((k) => rgb(KITS[k]!)));
  });

  it('shows a rider’s trim under the jersey color when trims are given, so allies tell apart', () => {
    const TRIMS = ['#ffffff', '#f7c81e', '#2a1c12', '#1d1b22', '#12343a', '#f4efe4'];
    document.body.replaceChildren();
    r = createReadouts({ track, loop: profile.points, kits: KITS, trims: TRIMS });
    document.body.append(r.root);
    const bodies = qa('.wr-radar .wr-rdot .wr-rdot-body');
    // the dots are drawn rivals first, the player last: kits 1…5, then 0
    [1, 2, 3, 4, 5, 0].forEach((kit, i) => {
      const body = bodies[i] as HTMLElement;
      expect(body.style.backgroundColor, `jersey ${kit}`).toBe(rgb(KITS[kit]!));
      const probe = document.createElement('i');
      probe.style.backgroundImage = `linear-gradient(to bottom, transparent 55%, ${TRIMS[kit]} 55%)`;
      expect(body.style.backgroundImage, `trim ${kit}`).toBe(probe.style.backgroundImage);
    });
  });

  it('leaves the dots a plain jersey color when no trims are given', () => {
    for (const body of qa('.wr-radar .wr-rdot .wr-rdot-body'))
      expect(body.style.backgroundImage).toBe('');
  });

  it('fixes the player at 62% down and puts a rival up the road above, behind below', () => {
    r.update(
      frame({
        readout: withGaps({ 1: 4, 2: -3 }),
        situation: sit({ groups: [grp([1], 4), grp([0], 0), grp([2], -3)] }),
      }),
    );
    expect(tr('.wr-rdot.wr-you')).toBe(`translate(0%, ${YOU_Y}%)`);
    const dot = (kit: number): HTMLElement =>
      qa('.wr-radar .wr-rdot')[[1, 2, 3, 4, 5, 0].indexOf(kit)]!;
    const y = (kit: number): number => parseFloat(dot(kit).style.transform.split(', ')[1]!);
    expect(y(1)).toBeCloseTo(gapToY(4, 8), 1);
    expect(y(2)).toBeCloseTo(gapToY(-3, 8), 1);
    expect(y(1)).toBeLessThan(YOU_Y);
  });

  it('puts each rider of a bunch at their own true gap, front highest, with no slots or columns', () => {
    r.update(frame());
    const dots = qa('.wr-radar .wr-rdot');
    const byKit = (kit: number): HTMLElement => dots[[1, 2, 3, 4, 5, 0].indexOf(kit)]!;
    const y = (kit: number): number => parseFloat(byKit(kit).style.transform.split(', ')[1]!);
    const gaps: Record<number, number> = { 1: 2.4, 2: 1.2, 0: 0, 3: -1.2, 4: -2.4, 5: -3.6 };
    // (a pin rounds to a tenth of a percent)
    for (const kit of [1, 2, 0, 3, 4, 5])
      expect(Math.abs(y(kit) - gapToY(gaps[kit]!, 8))).toBeLessThanOrEqual(0.05 + 1e-9);
    for (const kit of [0, 1, 2, 3, 4, 5]) {
      expect(byKit(kit).style.getPropertyValue('--k')).toBe('');
      expect(byKit(kit).style.getPropertyValue('--c')).toBe('');
    }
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

  it('draws a lone rival bigger than a rider in a group', () => {
    r.update(frame({ situation: sit({ groups: [grp([1, 2], 5), grp([0], 0), grp([3], -4)] }) }));
    const dot = (kit: number): HTMLElement =>
      qa('.wr-radar .wr-rdot')[[1, 2, 3, 4, 5, 0].indexOf(kit)]!;
    expect(dot(3).classList.contains('wr-lone')).toBe(true);
    expect(dot(1).classList.contains('wr-lone')).toBe(false);
    expect(dot(0).classList.contains('wr-lone')).toBe(false);
  });

  it('puts one pill round each rival group of two or more, and none round a lone rider', () => {
    r.update(
      frame({
        readout: withGaps({ 1: 6, 2: 5.5, 3: 5, 4: -3 }),
        situation: sit({ groups: [grp([1, 2, 3], 5), grp([0], 0), grp([4], -3)] }),
      }),
    );
    const shown = qa('.wr-pill').filter((p) => !p.hidden);
    expect(shown).toHaveLength(1);
    // The pill is as long as its riders' true gaps: 1 s of the 8 s lane, in 12 px pitches of a 400 px lane.
    expect(parseFloat(shown[0]!.style.getPropertyValue('--span'))).toBeCloseTo(
      AHEAD_ROOM / 8 / 3,
      6,
    );
  });

  it('has the ticks of the range the race fits, both sides, and no others', () => {
    r.update(frame()); // a bunch from 2.4 s ahead to 3.6 s behind: the 8 s range
    const shown = (): string[] =>
      qa('.wr-tick')
        .filter((t) => !t.hidden)
        .map((t) => t.textContent!)
        .sort();
    expect(shown()).toEqual(['2s', '2s', '4s', '4s', '6s']);
    // A group 24 s up the road zooms out at once; the ticks follow to the 60 s range.
    r.update(
      frame({
        time: 230,
        readout: withGaps({ 1: 24 }),
        situation: sit({ groups: [grp([1], 24), grp([0], 0)] }),
      }),
    );
    r.update(
      frame({
        time: 231,
        readout: withGaps({ 1: 24 }),
        situation: sit({ groups: [grp([1], 24), grp([0], 0)] }),
      }),
    );
    expect(shown()).toEqual(['15s', '15s', '30s', '30s', '45s']);
  });

  it('leaves no stale text on a tick the range does not use', () => {
    const far = (time: number): Frame =>
      frame({
        time,
        readout: withGaps({ 1: 100 }),
        situation: sit({ groups: [grp([1], 100), grp([0], 0)] }),
      });
    r.update(frame()); // the 8 s range: five ticks
    r.update(far(230));
    r.update(far(231)); // the 180 s range: three ticks (1:00, 1:00, 2:00)
    const ticks = qa('.wr-tick');
    expect(ticks.filter((t) => !t.hidden).map((t) => t.textContent)).toHaveLength(3);
    for (const t of ticks.filter((t) => t.hidden)) expect(t.textContent).toBe('');
    expect(qa('.wr-tick-label').map((n) => n.textContent)).toEqual([
      '1:00',
      '1:00',
      '2:00',
      '',
      '',
    ]);
  });

  it('moves a far group as its gap closes: 40 s and 24 s are not the same place', () => {
    const at = (time: number, gap: number): number => {
      r.update(
        frame({
          time,
          readout: withGaps({ 1: gap }),
          situation: sit({ groups: [grp([1], gap), grp([0], 0)] }),
        }),
      );
      return parseFloat(qa('.wr-radar .wr-rdot')[0]!.style.transform.split(', ')[1]!);
    };
    const far = at(0, 40);
    const nearer = at(0.1, 24);
    expect(nearer).toBeGreaterThan(far + 5);
  });
});

describe('ladder: labels', () => {
  /**
   * The approved mockup at race time `time`: you lead alone, a chaser 0.9 s back, a bunch of four
   * at 2.2 s. With `closing` the gaps drift toward those values at that many s per s (the chaser
   * comes up to you, the bunch falls back), which is what each did over the last seconds. Speeds
   * are whatever the test says, whatever the gaps did.
   */
  const mock = (time: number, over: { closing?: number; chaserV?: number } = {}): Frame => {
    const drift = (over.closing ?? 0) * (4 - time);
    const gaps: Record<number, number> = {
      0: 0,
      4: -0.9 - drift,
      1: -2.2 + drift,
      2: -2.5 + drift,
      3: -2.9 + drift,
      5: -3.2 + drift,
    };
    const speeds: Record<number, number> = {
      0: 15,
      4: over.chaserV ?? 15,
      1: 15,
      2: 15,
      3: 15,
      5: 15,
    };
    const riders = [0, 4, 1, 2, 3, 5].map((kit, i) =>
      rider(kit, i + 1, {
        id: kit === 4 ? 'limpet' : `r${kit}`,
        name: kit === 4 ? 'The Limpet' : (NAMES[kit] as string),
        gap: gaps[kit]!,
        v: speeds[kit]!,
        s: 1000 + gaps[kit]! * 15,
      }),
    );
    return frame({
      time,
      readout: { ...readout(), riders },
      situation: sit({
        groups: [grp([0], 0), grp([4], gaps[4]!), grp([1, 2, 3, 5], gaps[1]!)],
        behind: near(0.9, 'steady'),
        // The ref is well up the road, out of the way of the labels.
        moto: { gap: 6, watching: false },
      }),
    });
  };
  /** Every quarter second of race time from 0 to `to`, as the HUD would paint it. */
  const ride = (to: number, over: Parameters<typeof mock>[1] = {}): void => {
    for (let t = 0; t <= to + 1e-9; t += 0.25) r.update(mock(t, over));
  };
  const shown = (): HTMLElement[] => qa('.wr-label').filter((l) => !l.hidden);
  const words = (l: HTMLElement): string => (l.textContent ?? '').replace(/\s+/g, ' ').trim();
  const top = (l: HTMLElement): number =>
    parseFloat(/translateY\((.*)px\)/.exec(l.style.transform)![1]!);
  const dotY = (kit: number): number =>
    parseFloat(
      qa('.wr-radar .wr-rdot')[[1, 2, 3, 4, 5, 0].indexOf(kit)]!.style.transform.split(', ')[1]!,
    );
  const limpet = (): HTMLElement => shown().find((l) => words(l).startsWith('Wheelsucker'))!;

  it("renders the mockup's labels: You, Wheelsucker −0.9s ▲ and BUNCH ×4 −2.2s", () => {
    ride(4, { closing: 0.3 });
    // You, the nearest behind, the ref, then the rest.
    expect(shown().map(words)).toEqual([
      'You leading · alone',
      'Wheelsucker −0.9s ▲ closing',
      'REF MOTO',
      'BUNCH ×4 −2.2s ▼ dropping',
    ]);
  });

  it('says nothing about a trend before three race seconds of the gap have been seen', () => {
    ride(2.5, { closing: 0.3 });
    expect(words(limpet())).toBe('Wheelsucker −1.4s');
  });

  it('keeps YOU, the chaser, the ref and the bunch readable: none of their labels touch', () => {
    ride(4, { closing: 0.3 });
    const tops = shown().map(top);
    expect(dotY(4)).toBeCloseTo(gapToY(-0.9, 8), 1);
    expect(tops.every(Number.isFinite)).toBe(true);
    // Two lines are 38 px and one line 20 px: sorted by top, each clears the one before.
    const heights = shown().map((l) =>
      l.getAttribute('data-mode') === 'gap' ? 20 : words(l).includes('REF') ? 20 : 38,
    );
    const order = tops.map((_, i) => i).sort((x, y) => tops[x]! - tops[y]!);
    order.slice(1).forEach((i, n) => {
      const before = order[n]!;
      expect(tops[i]!).toBeGreaterThanOrEqual(tops[before]! + heights[before]! - 1e-9);
    });
    expect(tops).toHaveLength(4);
    // YOU is level with its dot.
    expect(top(shown()[0]!) + 19).toBeCloseTo((YOU_Y / 100) * 400, 0);
  });

  it('colours the trend by what it means to you: closing is bad news, dropping is good', () => {
    ride(4, { closing: 0.3 });
    const [, chaser, , bunch] = shown();
    expect(chaser!.getAttribute('data-tone')).toBe('bad');
    expect(bunch!.getAttribute('data-tone')).toBe('good');
    expect(chaser!.getAttribute('data-kind')).toBe('lone');
    expect(bunch!.getAttribute('data-kind')).toBe('group');
  });

  it('says nothing about a steady rider: no arrow, no word, a one-line label', () => {
    ride(4);
    expect(words(limpet())).toBe('Wheelsucker −0.9s');
    // An empty trend row is hidden, not left as an empty grid row that makes the label two lines.
    expect(limpet().querySelector<HTMLElement>('.wr-label-trend')!.hidden).toBe(true);
    expect(
      shown()
        .find((l) => words(l).startsWith('You'))!
        .querySelector<HTMLElement>('.wr-label-trend')!.hidden,
    ).toBe(false);
  });

  it('does not say closing because a rider is faster: only the gap counts', () => {
    ride(4, { chaserV: 19 });
    expect(words(limpet())).toBe('Wheelsucker −0.9s');
    r.reset();
    ride(4, { closing: 0.3, chaserV: 11 });
    expect(words(limpet())).toBe('Wheelsucker −0.9s ▲ closing');
  });

  it('starts the trend over on a new race', () => {
    ride(4, { closing: 0.3 });
    r.reset();
    r.update(mock(4, { closing: 0.3 }));
    expect(words(limpet())).toBe('Wheelsucker −0.9s');
  });

  it('keeps crowded labels apart, the one nearer you where its dot is and the other eased away', () => {
    // Two groups 0.2 s apart, both getting closer to you: two-line labels 38 px tall.
    const groups = [grp([1, 2], 3.2), grp([3, 4], 3), grp([0], 0)];
    const riders = [3, 4, 1, 2, 0, 5].map((kit, i) =>
      rider(kit, i + 1, { gap: kit === 0 ? 0 : kit < 3 ? 3.2 : 3, v: kit === 0 ? 15 : 14 }),
    );
    r.update(
      frame({
        readout: { ...readout(), riders },
        situation: sit({ groups, behind: null, moto: { gap: 8, watching: false } }),
      }),
    );
    const [, near, , far] = shown();
    expect(words(near!)).toContain('BUNCH ×2 +3.0s');
    expect(words(far!)).toContain('BUNCH ×2 +3.2s');
    expect(top(near!) - top(far!)).toBeGreaterThanOrEqual(38 - 1e-9);
    expect(near!.querySelector<HTMLElement>('.wr-leader')!.hidden).toBe(true);
  });

  it('labels a rider of your own group who is not on your wheel, at their real gap', () => {
    const riders = [0, 4, 1, 2, 3, 5].map((kit, i) =>
      rider(kit, i + 1, {
        id: kit === 4 ? 'limpet' : `r${kit}`,
        name: kit === 4 ? 'The Limpet' : (NAMES[kit] as string),
        gap: kit === 0 ? 0 : kit === 4 ? -0.9 : -0.05,
        s: kit === 0 ? 1000 : kit === 4 ? 986.5 : 999.5,
        v: 15,
      }),
    );
    r.update(
      frame({
        readout: { ...readout(), riders },
        situation: sit({ groups: [grp([0, 4, 1, 2, 3, 5], 0)] }),
      }),
    );
    expect(shown().map(words)).toEqual(['You with 5', 'Wheelsucker −0.9s', 'REF MOTO']);
  });

  it('never prints NaN, and hides every label that has no home', () => {
    r.update(mock(0));
    expect(r.root.textContent).not.toContain('NaN');
    r.update(frame({ situation: sit({ groups: [] }) }));
    expect(
      qa('.wr-label')
        .filter((l) => !l.hidden)
        .map(words),
    ).toEqual(['REF MOTO']);
  });
});

describe('ladder: a bunch 1.7 s up the road', () => {
  it('zooms to the 3 s range so YOU, the bunch and the ref all have a label of their own', () => {
    r.update(
      frame({
        readout: withGaps({ 1: 1.7, 2: 1.8, 3: 1.9, 4: 0.2, 5: -0.2 }),
        situation: sit({
          groups: [grp([1, 2, 3], 1.7), grp([4, 0, 5], 0)],
          moto: { gap: 1.2, watching: false },
        }),
      }),
    );
    const top = (l: HTMLElement): number =>
      parseFloat(/translateY\((.*)px\)/.exec(l.style.transform)![1]!);
    const shown = qa('.wr-label').filter((l) => !l.hidden);
    // (the two riders either side of you are not on your wheel by the metre, so they get labels too)
    const kinds = shown.map((l) => l.getAttribute('data-kind'));
    for (const kind of ['you', 'group', 'ref']) expect(kinds).toContain(kind);
    const rows = shown
      .map((l) => ({
        top: top(l),
        h: l.getAttribute('data-kind') === 'ref' || l.getAttribute('data-mode') === 'gap' ? 20 : 38,
      }))
      .sort((a, b) => a.top - b.top);
    rows
      .slice(1)
      .forEach((row, n) =>
        expect(row.top).toBeGreaterThanOrEqual(rows[n]!.top + rows[n]!.h - 1e-9),
      );
    // Your own bunch, 0.2 s either side of you, is three dots a dot apart, not one blob.
    const y = (kit: number): number =>
      parseFloat(
        qa('.wr-radar .wr-rdot')[[1, 2, 3, 4, 5, 0].indexOf(kit)]!.style.transform.split(', ')[1]!,
      );
    expect(((y(5) - y(4)) / 100) * 400).toBeGreaterThanOrEqual(2 * 10 - 1);
    expect(y(0) - y(4)).toBeGreaterThan(0);
  });
});

describe('ladder: beyond the longest range', () => {
  it('shows every group pinned at the same end, one label above the next, each with its real gap', () => {
    r.update(
      frame({
        readout: withGaps({ 1: 300, 2: 305, 3: 400, 4: 405 }),
        situation: sit({ groups: [grp([3, 4], 400), grp([1, 2], 300), grp([0], 0)] }),
      }),
    );
    const bunches = qa('.wr-label[data-kind="group"]').filter((l) => !l.hidden);
    expect(bunches.map((l) => l.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
      'BUNCH ×2 +5:00',
      'BUNCH ×2 +6:40',
    ]);
    const top = (l: HTMLElement): number =>
      parseFloat(/translateY\((.*)px\)/.exec(l.style.transform)![1]!);
    expect(Math.abs(top(bunches[0]!) - top(bunches[1]!))).toBeGreaterThanOrEqual(38 - 1e-9);
    // Both dots are at the end of the lane; neither is lost under the other's label.
    const ys = qa('.wr-radar .wr-rdot')
      .filter((d) => !d.hidden && !d.classList.contains('wr-you'))
      .map((d) => parseFloat(d.style.transform.split(', ')[1]!));
    expect(ys).toHaveLength(4);
    for (const y of ys) expect(y).toBeCloseTo(3, 1);
  });
});

describe('ladder: the ref', () => {
  it('is drawn up the road from you when its gap says so, labelled REF MOTO', () => {
    r.update(
      frame({ situation: sit({ groups: [grp([0], 0)], moto: { gap: 4, watching: false } }) }),
    );
    expect(ty('.wr-moto')).toBeLessThan(YOU_Y);
    expect(qa('.wr-label[data-kind="ref"]')[0]!.textContent!.trim()).toBe('REF MOTO');
    expect(r.root.querySelector('.wr-moto-label')).toBeNull();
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

  it('is one slim strip: the clock, the next landmark and the gradient over the profile', () => {
    r.update(frame({ time: 222.1 }));
    const strip = q('.wr-road');
    expect(strip.classList.contains('plate')).toBe(true);
    const head = [...q('.wr-strip-head').children].map((c) => c.className.split(' ')[0]);
    expect(head).toEqual(['wr-clock', 'wr-lap', 'wr-dist', 'wr-grade']);
    // A race of one lap has no lap to count.
    expect(q('.wr-lap').hidden).toBe(true);
    expect(q('.wr-clock').textContent).toBe('3:42.1');
    for (const part of ['.wr-chart', '.wr-progress'])
      expect(strip.querySelector(part), part).not.toBeNull();
  });

  it('reads the gradient and the distance to the KOM, then the finish', () => {
    r.update(frame());
    expect(q('.wr-road .wr-grade').textContent).toBe('+8%');
    expect(q('.wr-road .wr-grade').classList.contains('wr-hot')).toBe(true);
    expect(q('.wr-dist').textContent).toBe('KOM IN 320 m');
    expect(q('.wr-dist b').textContent).toBe('320 m');
    r.update(frame({ readout: readout(undefined, { grade: -0.1, toKom: null, toFinish: 644 }) }));
    expect(q('.wr-road .wr-grade').classList.contains('wr-sky')).toBe(true);
    expect(q('.wr-dist').textContent).toBe('FINISH IN 640 m');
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
    // The bar is the race, which ends at the line (1985 m), not at the end of the lap (2000 m).
    const race = SLICE_MARKS.finish;
    expect(q('.wr-progress-fill').style.width).toBe('25.2%');
    const ticks = qa('.wr-progress-tick').map((t) => parseFloat(t.style.left));
    expect(ticks[0]).toBeCloseTo((SLICE_MARKS.feedHandUp / race) * 100, 3);
    expect(ticks[1]).toBeCloseTo((SLICE_MARKS.summit / race) * 100, 3);
    expect(ticks[2]).toBeCloseTo(100, 3);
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

describe('the wind mark', () => {
  const word = (): string => q('.wr-wind-word').textContent ?? '';
  const arrow = (): SVGElement => q('.wr-wind-arrow') as unknown as SVGElement;
  it('says CALM with no arrow in calm air', () => {
    r.update(frame({ readout: readout(undefined, { wind: CALM }) }));
    expect(word()).toBe('CALM');
    expect(q('.wr-wind').getAttribute('data-calm')).toBe('true');
  });
  it('points where the wind blows to, on a north-up map, with a word for how hard', () => {
    // From the south-west (225): it blows toward the north-east, 45 degrees clockwise from up.
    r.update(frame({ readout: readout(undefined, { wind: { from: 225, speed: 4 } }) }));
    expect(word()).toBe('BREEZE');
    expect(q('.wr-wind').getAttribute('data-calm')).toBe('false');
    expect(arrow().getAttribute('transform')).toBe('rotate(45 12 12)');
    r.update(frame({ readout: readout(undefined, { wind: { from: 0, speed: 8 } }) }));
    expect(word()).toBe('WINDY');
    expect(arrow().getAttribute('transform')).toBe('rotate(180 12 12)');
  });
  it('sits inside the minimap', () => {
    expect(q('.wr-map').contains(q('.wr-wind'))).toBe(true);
  });
});

describe.each(['slice', 'winters'] as const)('minimap marks on %s', (id) => {
  const t = loadTrack(id);
  const marked = (): Readouts => {
    document.body.replaceChildren();
    const readouts = createReadouts({ track: t, loop: profile.points, kits: KITS });
    document.body.append(readouts.root);
    return readouts;
  };
  const pts = toPoints(profile.points);
  const fit = fitOutline(pts, MAP_BOX);
  const where = (s: number) =>
    fit.map(pointAtRealMetres(profile.points, pts, gameToRealMetres(t.course.sectors, s)));
  const at = (el: Element) => [Number(el.getAttribute('cx')), Number(el.getAttribute('cy'))];

  it('puts the finish and the feed zone where the road has them', () => {
    const { root } = marked();
    const finish = root.querySelector('.wr-map-finish')!;
    const feed = root.querySelector('.wr-map-feed')!;
    const line = where(finishLine(t.course).at);
    const hand = where(firstOccurrence(t.course, 'feed').handUp);
    expect(at(finish)[0]).toBeCloseTo(line.x, 1);
    expect(at(finish)[1]).toBeCloseTo(line.y, 1);
    expect(at(feed)[0]).toBeCloseTo(hand.x, 1);
    expect(at(feed)[1]).toBeCloseTo(hand.y, 1);
  });

  it('marks the start apart from the finish unless they stand together', () => {
    const { root } = marked();
    const start = root.querySelector('.wr-map-start');
    const first = where(0);
    const last = where(finishLine(t.course).at);
    const together = Math.hypot(first.x - last.x, first.y - last.y) < 6;
    expect(start === null).toBe(together);
    if (start) {
      expect(at(start)[0]).toBeCloseTo(first.x, 1);
      expect(at(start)[1]).toBeCloseTo(first.y, 1);
    }
  });
});

describe('the map shows what the course covers in gold', () => {
  it('runs the gold from the first sector to the last: the slice a part, winters nearly the loop', () => {
    const gold = (id: 'slice' | 'winters'): number => {
      document.body.replaceChildren();
      const readouts = createReadouts({ track: loadTrack(id), loop: profile.points, kits: KITS });
      document.body.append(readouts.root);
      return readouts.root.querySelector('.wr-map-slice')!.getAttribute('points')!.split(' ')
        .length;
    };
    expect(gold('winters')).toBeGreaterThan(gold('slice') * 3);
  });
});

describe('climb card', () => {
  it('says what the course says', () => {
    const base = loadTrack('slice');
    const hill = {
      ...base,
      course: {
        ...base.course,
        labels: { ...base.course.labels, card: { name: 'TESTHILL', facts: '2 MI · KOM' } },
      },
    };
    document.body.replaceChildren();
    const readouts = createReadouts({ track: hill, loop: profile.points, kits: KITS });
    expect(readouts.root.querySelector('.wr-card')!.textContent).toBe('TESTHILL2 MI · KOM');
  });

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
  it('reset clears the card, the cap and the flashes', () => {
    vi.useFakeTimers();
    r.showClimbCard();
    const away = sit({
      groups: [grp([0], 0), grp([1], -5)],
      behind: near(5, 'steady'),
      away: true,
      moto: { gap: 1, watching: true },
    });
    r.update(frame({ situation: away }));
    r.reset();
    expect(q('.wr-card').classList.contains('wr-show')).toBe(false);
    expect(q('.wr-moto').classList.contains('wr-watching')).toBe(false);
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
      time: i / 4,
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
    r.update(f);
    const watcher = new MutationObserver(() => {});
    watcher.observe(r.root, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    r.update(f);
    r.update({ ...f });
    expect(watcher.takeRecords()).toHaveLength(0);
    watcher.disconnect();
  });

  it('creates and removes no nodes over 200 changing frames (40 slices are reused)', () => {
    r.update(busy(0));
    const count = r.root.querySelectorAll('*').length;
    const watcher = new MutationObserver(() => {});
    watcher.observe(r.root, { subtree: true, childList: true });
    for (let i = 1; i <= 200; i++) r.update(busy(i));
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

describe('ladder: on a phone', () => {
  /** Measures the lane the way the browser does, with the phone's one-line labels. */
  const measure = (heightPx: number, lines: number): void => {
    let measured: ((entries: { contentRect: { height: number } }[]) => void) | undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        // The first observer watches the lane; the next one only the rail's height (railFits).
        constructor(callback: typeof measured) {
          measured ??= callback;
        }
        observe(): void {
          measured?.([{ contentRect: { height: heightPx } }]);
        }
        disconnect(): void {}
      },
    );
    r = createReadouts({
      track,
      loop: profile.points,
      kits: KITS,
    });
    document.body.replaceChildren(r.root);
    q('.wr-radar').style.setProperty('--wr-label-lines', String(lines));
    // The observer fired at construction, before the property was set: fire it again.
    measured?.([{ contentRect: { height: heightPx } }]);
  };
  afterEach(() => vi.unstubAllGlobals());

  const split = sit({ groups: [grp([1], 5), grp([0], 0), grp([2, 3], -4)] });
  const riders = [1, 0, 2, 3].map((kit) =>
    rider(kit, kit + 1, { gap: kit === 1 ? 5 : kit === 0 ? 0 : -4, v: kit === 0 ? 15 : 16 }),
  );
  const labels = (): HTMLElement[] =>
    qa('.wr-label').filter((l) => !l.hidden && l.getAttribute('data-kind') !== 'ref');

  it('draws one-line labels (gap and arrow) and no ref chip when the CSS says so', () => {
    measure(300, 1);
    r.update(frame({ readout: { ...readout(), riders }, situation: split }));
    expect(qa('.wr-label[data-kind="ref"]').filter((l) => !l.hidden)).toHaveLength(0);
    const tops = labels().map((l) =>
      parseFloat(/translateY\((.*)px\)/.exec(l.style.transform)![1]!),
    );
    // One line each: 20 px boxes level with their dots, not 38 px boxes.
    const you = labels().find((l) => l.getAttribute('data-kind') === 'you')!;
    expect(tops[labels().indexOf(you)]! + 10).toBeCloseTo((YOU_Y / 100) * 300, 0);
  });

  it('splits the trend into its arrow and its word, so a phone can drop the word', () => {
    // The rider up the road is getting further away: 0.8 s more over four race seconds.
    for (let t = 0; t <= 4 + 1e-9; t += 0.25) {
      const now = riders.map((x) => (x.kit === 1 ? { ...x, gap: 5 + 0.2 * t } : x));
      r.update(frame({ time: t, readout: { ...readout(), riders: now }, situation: split }));
    }
    const trend = qa('.wr-label[data-kind="lone"] .wr-label-trend')[0]!;
    expect(trend.querySelector('.wr-arrow')!.textContent).toBe('▼');
    expect(trend.querySelector('.wr-word')!.textContent).toBe('pulling away');
    expect(trend.textContent).toBe('▼ pulling away');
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
      kits: KITS,
    });
    document.body.append(r.root);
  });

  it('puts the finish mark at the line’s place on the lap, not its race distance', () => {
    const pts = toPoints(profile.points);
    const fit = fitOutline(pts, MAP_BOX);
    const lapAt = pieces(two.course, 'finish')[0]!.at;
    expect(finishLine(two.course).at).toBeGreaterThan(lapLength(two.course));
    const want = fit.map(
      pointAtRealMetres(profile.points, pts, gameToRealMetres(two.course.sectors, lapAt)),
    );
    const mark = r.root.querySelector('.wr-map-finish')!;
    expect(Number(mark.getAttribute('cx'))).toBeCloseTo(want.x, 1);
    expect(Number(mark.getAttribute('cy'))).toBeCloseTo(want.y, 1);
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
    // The race ends at the line (790 m of the 800 m of road), where the bar is full.
    expect(q('.wr-progress-fill').style.width).toBe('50.6%');
    const ticks = qa('.wr-progress-tick').map((t) => parseFloat(t.style.left));
    // four feed zones, four KOMs, one finish
    expect(ticks).toHaveLength(9);
    expect(ticks[0]).toBeCloseTo((40 / 790) * 100, 3);
    expect(ticks[ticks.length - 1]).toBeCloseTo(100, 3);
  });
});

describe('the status line under THE RACE (B4)', () => {
  const winters = loadTrack('winters');
  const make = (t = winters): Readouts => {
    document.body.replaceChildren();
    const readouts = createReadouts({ track: t, loop: profile.points, kits: KITS });
    document.body.append(readouts.root);
    return readouts;
  };
  const line = (x: Readouts): HTMLElement | null => x.root.querySelector('.wr-tactic');

  it('is on a course with tactics only: the slice’s panel is as it was', () => {
    expect(line(make(track))).toBeNull();
    expect(line(make())).not.toBeNull();
  });

  it('sits in the race panel between its head and its road', () => {
    const x = make();
    const radar = x.root.querySelector('.wr-radar') as HTMLElement;
    const kids = [...radar.children].map((c) => c.className.split(' ')[0]);
    expect(kids).toEqual(['wr-radar-head', 'wr-tactic', 'wr-rbody']);
  });

  it('says nothing, and keeps its place, until a move is live', () => {
    const x = make();
    x.update(frame());
    const el = line(x) as HTMLElement;
    expect(el.textContent).toBe('');
    expect(el.dataset.kind ?? '').toBe('');
  });

  it('shows the words and the kind for a live move, and clears them when it is over', () => {
    const x = make();
    x.update({ ...frame(), tactic: { kind: 'chase', text: 'CHASE ON \u00b7 2' } });
    const el = line(x) as HTMLElement;
    expect(el.textContent).toBe('CHASE ON \u00b7 2');
    expect(el.dataset.kind).toBe('chase');
    x.update({ ...frame(), tactic: { kind: 'blocking', text: 'BLOCKING' } });
    expect(el.textContent).toBe('BLOCKING');
    expect(el.dataset.kind).toBe('blocking');
    x.update(frame());
    expect(el.textContent).toBe('');
  });

  it('has no motion of its own to reduce: the stylesheet gives it no animation or transition', () => {
    const css = readFileSync(join(__dirname, 'readouts.css'), 'utf8');
    const rules = [...css.matchAll(/\.wr-tactic[^{]*\{[^}]*\}/g)].map((m) => m[0]).join('\n');
    expect(rules).toContain('.wr-tactic');
    expect(rules).not.toMatch(/animation|transition/);
  });
});

describe('the lap counter on the strip', () => {
  it('counts the laps of a race of several, beside the clock', () => {
    const two = loopTrack(2);
    const readouts = createReadouts({ track: two, loop: profile.points, kits: KITS });
    const lap = readouts.root.querySelector<HTMLElement>('.wr-lap')!;
    readouts.update(frame({ readout: readout(undefined, { s: 100, lap: 1 }) }));
    expect(lap.hidden).toBe(false);
    expect(lap.textContent).toBe('LAP 1/2');
    readouts.update(frame({ readout: readout(undefined, { s: 500, lap: 2 }) }));
    expect(lap.textContent).toBe('LAP 2/2');
    expect(lap.classList.contains('wr-lap-last')).toBe(true);
  });
});

it.each([30, 40])('keeps every radar dot and a finite minimap at %i riders', (n) => {
  const out = createReadouts({
    track,
    loop: profile.points,
    kits: Array.from({ length: n }, (_, i) => KITS[i % KITS.length]!),
  });
  const order = Array.from({ length: n }, (_, i) => i);
  const reading = readout(order);
  const riders = reading.riders.map((a, i) => ({ ...a, name: `Rider ${i + 1}` }));
  out.update(
    frame({ readout: { ...reading, riders }, situation: sit({ groups: [grp(order, 0)] }) }),
  );
  const dots = [...out.root.querySelectorAll<HTMLElement>('.wr-rdot')];
  expect(dots).toHaveLength(n);
  expect(dots.every((d) => !d.hidden && !d.style.transform.includes('NaN'))).toBe(true);
  const you = out.root.querySelector('.wr-map-you')!;
  expect(Number.isFinite(Number(you.getAttribute('cx')))).toBe(true);
  expect(Number.isFinite(Number(you.getAttribute('cy')))).toBe(true);
  out.dispose();
});

it('keeps gamble referee words and boxed-in badges out of every layout, with an accessible eye', () => {
  const stage = document.createElement('div');
  stage.id = 'stage';
  stage.append(r.root);
  document.body.append(stage);
  for (const compact of [false, true]) {
    stage.classList.toggle('touch', compact);
    r.update({
      ...frame(),
      refStatus: {
        state: 'WATCHING',
        direction: 'AHEAD',
        motion: 'CLOSING',
        over: false,
        busted: false,
        lesson: false,
      },
    });
    expect(qa('[data-kind="ref"]').filter((n) => !n.hidden)).toHaveLength(0);
    expect(r.root.textContent).not.toContain('BOXED IN');
    const accessible = q('[role="img"][aria-label="Referee watching"]');
    expect(accessible.closest('[aria-hidden="true"]')).toBeNull();
    expect(q('svg.wr-ref-eye').parentElement).toBe(compact ? q('.wr-ref-status') : q('.wr-moto'));
  }
  r.update(frame());
  expect(qa('[data-kind="ref"]').filter((n) => !n.hidden)).toHaveLength(1);
});
