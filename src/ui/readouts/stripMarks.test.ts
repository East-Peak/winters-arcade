// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import profile from '../../data/course-profile.json';
import type { Readout, RiderReadout } from '../../game/readout';
import type { Situation } from '../../game/situation';
import { CALM } from '../../sim';
import { loadTrack } from '../../track';
import { createReadouts, type Frame, type Readouts } from './index';
import { courseMarks, type StripMark } from './marks';

const track = loadTrack('winters');
const KITS = ['#ff3d6e', '#1fa6a0', '#f08a1c', '#6b4fd8', '#9bd13a', '#2b4fa8'];

const rider: RiderReadout = {
  id: 'you',
  name: 'You',
  kit: 0,
  isPlayer: true,
  place: 1,
  s: 0,
  v: 30,
  gap: 0,
  effort: 'cruising',
  windUp: false,
};
const readout = (s: number): Readout => ({
  wind: CALM,
  riders: [{ ...rider, s }],
  moto: { s: s + 50, watching: false },
  s,
  grade: 0,
  sector: 'winters-rd',
  toKom: 3000,
  toFinish: 5000,
  lap: 1,
  gapAhead: null,
  offFront: null,
});
const situation = {
  groups: [],
  ahead: null,
  behind: null,
  offTheBack: false,
  away: false,
  moto: { gap: 2, watching: false },
  chase: 1,
} as Situation;

const frame = (s: number, over: Partial<Frame> = {}): Frame => ({
  time: 20,
  readout: readout(s),
  situation,
  marks: courseMarks(track.course),
  primeCall: null,
  boosts: 0,
  ...over,
});

let r: Readouts;
const qa = (sel: string): HTMLElement[] => [...r.root.querySelectorAll<HTMLElement>(sel)];
const q = (sel: string): HTMLElement => {
  const node = r.root.querySelector<HTMLElement>(sel);
  if (!node) throw new Error(`missing ${sel}`);
  return node;
};
const shown = (sel: string): HTMLElement[] => qa(sel).filter((n) => !n.hidden);

beforeEach(() => {
  document.body.replaceChildren();
  r = createReadouts({ track, loop: profile.points, kits: KITS });
  document.body.append(r.root);
});
afterEach(() => document.body.replaceChildren());

describe('the course strip marks pads', () => {
  it('draws a pad as a span once it is inside the 400 m window, with its distance', () => {
    r.update(frame(380)); // pad-flats runs 450 to 550: 70 m ahead
    const [pad] = shown('.wr-road .wr-pad');
    expect(pad).toBeDefined();
    expect(parseFloat(pad!.style.left)).toBeCloseTo(17.5, 1);
    expect(parseFloat(pad!.style.width)).toBeCloseTo(25, 1);
    expect(pad!.textContent).toContain('70 m');
  });

  it('shows nothing for a pad more than 400 m out', () => {
    r.update(frame(0));
    expect(shown('.wr-road .wr-pad')).toHaveLength(0);
  });

  it('keeps the span at the rider while they ride it, and drops it once they are off', () => {
    r.update(frame(500));
    const [pad] = shown('.wr-road .wr-pad');
    expect(parseFloat(pad!.style.left)).toBe(0);
    expect(parseFloat(pad!.style.width)).toBeCloseTo(12.5, 1);
    r.update(frame(560));
    expect(shown('.wr-road .wr-pad')).toHaveLength(0);
  });

  it('is at the same place as the pad in the lane: Cantelow pad from 2640', () => {
    r.update(frame(2540));
    const [pad] = shown('.wr-road .wr-pad');
    expect(parseFloat(pad!.style.left)).toBeCloseTo(25, 1);
  });
});

describe('the course strip marks primes only from the list it is handed', () => {
  const prime = courseMarks(track.course).find((m) => m.kind === 'prime') as StripMark;

  it('draws a prime in the list as a line at its place', () => {
    r.update(frame(1000)); // prime-flats at 1200
    const [line] = shown('.wr-road .wr-prime');
    expect(parseFloat(line!.style.left)).toBeCloseTo(50, 1);
    expect(line!.textContent).toContain('200 m');
  });

  it('does not draw a prime that is not in the list', () => {
    r.update(frame(1000, { marks: courseMarks(track.course).filter((m) => m.id !== prime.id) }));
    expect(shown('.wr-road .wr-prime')).toHaveLength(0);
    // The course has it, the list does not: the strip stays off the course pieces.
    expect(qa('.wr-road .wr-prime').map((n) => n.dataset.mark)).not.toContain(prime.id);
  });

  it('draws a prime added to the list mid-race, at once, and drops it when it is taken off', () => {
    const without = courseMarks(track.course).filter((m) => m.kind !== 'prime');
    const surprise: StripMark = { kind: 'prime', id: 'surprise#0', at: 3400 };
    r.update(frame(3200, { marks: without }));
    expect(shown('.wr-road .wr-prime')).toHaveLength(0);
    r.update(frame(3200, { marks: [...without, surprise] }));
    expect(shown('.wr-road .wr-prime')).toHaveLength(1);
    r.update(frame(3205, { marks: without }));
    expect(qa('.wr-road .wr-prime')).toHaveLength(0);
  });

  it('puts pads and primes on the progress line too, from the list', () => {
    r.update(frame(0));
    expect(qa('.wr-progress .wr-tick-pad')).toHaveLength(3);
    expect(qa('.wr-progress .wr-tick-prime')).toHaveLength(2);
    r.update(frame(0, { marks: [] }));
    expect(qa('.wr-progress .wr-tick-pad')).toHaveLength(0);
    expect(qa('.wr-progress .wr-tick-prime')).toHaveLength(0);
  });
});

describe('the strip says what is coming', () => {
  const word = (): string => q('.wr-road .wr-dist').textContent ?? '';

  it('says KOM IN … when nothing is called', () => {
    r.update(frame(100));
    expect(word()).toBe('KOM IN 3000 m');
  });

  it('counts down to a prime from the bell: PRIME IN 300 m, then the rider’s own distance', () => {
    r.update(frame(900, { primeCall: { id: 'prime-flats#0', metres: 300 } }));
    expect(word()).toBe('PRIME IN 300 m');
    expect(q('.wr-road .wr-dist').classList.contains('wr-dist-prime')).toBe(true);
    r.update(frame(960, { primeCall: { id: 'prime-flats#0', metres: 244 } }));
    expect(word()).toBe('PRIME IN 240 m');
  });

  it('goes back to the landmark when the call clears', () => {
    r.update(frame(900, { primeCall: { id: 'prime-flats#0', metres: 300 } }));
    r.update(frame(1210));
    expect(word()).toBe('KOM IN 3000 m');
    expect(q('.wr-road .wr-dist').classList.contains('wr-dist-prime')).toBe(false);
  });

  it('says BOOST ZONE IN to a rider with a boost, from 150 m, and not to one without', () => {
    r.update(frame(330, { boosts: 1 }));
    expect(word()).toBe('BOOST ZONE IN 120 m');
    expect(q('.wr-road .wr-dist').classList.contains('wr-dist-pad')).toBe(true);
    r.update(frame(330, { boosts: 0 }));
    expect(word()).toBe('KOM IN 3000 m');
    r.update(frame(250, { boosts: 3 }));
    expect(word()).toBe('KOM IN 3000 m');
  });
});

describe('the minimap marks pads and primes in their two colors', () => {
  it('puts a pad mark per pad and a prime mark per listed prime', () => {
    r.update(frame(0));
    expect(qa('.wr-map .wr-map-pad')).toHaveLength(3);
    expect(qa('.wr-map .wr-map-prime')).toHaveLength(2);
  });

  it('draws no prime that is not in the list, and one that joins it', () => {
    const without = courseMarks(track.course).filter((m) => m.kind !== 'prime');
    r.update(frame(0, { marks: without }));
    expect(qa('.wr-map .wr-map-prime')).toHaveLength(0);
    expect(qa('.wr-map .wr-map-pad')).toHaveLength(3);
    r.update(frame(0, { marks: [...without, { kind: 'prime', id: 's#0', at: 3400 }] }));
    expect(qa('.wr-map .wr-map-prime')).toHaveLength(1);
  });

  it('a pad sits where the road has it', () => {
    r.update(frame(0));
    const [first] = qa('.wr-map .wr-map-pad');
    expect(Number.isFinite(Number(first!.getAttribute('cx')))).toBe(true);
    expect(Number.isFinite(Number(first!.getAttribute('cy')))).toBe(true);
  });
});

describe('a course with no pads and primes', () => {
  it('draws none', () => {
    document.body.replaceChildren();
    const slice = loadTrack('slice');
    r = createReadouts({ track: slice, loop: profile.points, kits: KITS });
    document.body.append(r.root);
    r.update({ ...frame(100), marks: courseMarks(slice.course) });
    expect(qa('.wr-pad, .wr-prime, .wr-map-pad, .wr-map-prime')).toHaveLength(0);
  });
});
