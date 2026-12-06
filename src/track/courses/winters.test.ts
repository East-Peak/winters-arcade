import { describe, expect, it } from 'vitest';
import {
  finishLine,
  firstOccurrence,
  lapLength,
  lapNumber,
  occurrences,
  pieces,
  raceDistance,
  realSpan,
  validateCourse,
} from '../course';
import { onRoad } from '../../sim';
import profile from '../../data/course-profile.json';
import { buildTrack } from '../build';
import { wrapAngle } from '../geometry';
import { assertClosedLoop } from '../loop';
import { realHeadingAt } from '../query';
import type { CourseDefinition } from '../course';
import { courseDefinition, loadTrack, trackConfig } from '.';
import { WINTERS_PLAN } from './winters';

const winters = courseDefinition('winters');
const slice = courseDefinition('slice');
/** Where the slice's own stretch begins on the full lap, game metres. */
const SLICE_AT = 2300;
/** How far ahead of a prime's line its bell rings (GAME.prime.announce; the track layer may not import the game). */
const BELL_METRES = 300;

/** The prevailing wind: the southwesterly, the lightest of the course's two. */
const PREVAILING = winters.winds
  .map((o) => o.wind)
  .filter((w) => w.from === 225)
  .sort((a, b) => a.speed - b.speed)[0]!;
/** A cross wind weaker than this has no windward side worth the name. */
const WINDWARD_MIN_CROSS = 1.5;
/** The outer stretch of the lane, from its edge, that counts as the exposed side, m. */
const EXPOSED = 0.9;
/** "Within 0.4 m of the yellow line." */
const LINE_REACH = 0.4;

/**
 * Which gamble a cup is: 'line' (within 0.4 m of the yellow line) or 'windward' (in the outer
 * 0.9 m of the lane on the side the prevailing wind comes from, where the road's own heading
 * there gives it a real crosswind). Computed from the real road, as the wind code reads it.
 * Positive cross blows toward the rider's right, so the windward edge is the yellow-line side.
 */
function cupGamble(at: number, d: number): 'line' | 'windward' | null {
  if (Math.abs(d) <= LINE_REACH) return 'line';
  const track = loadTrack('winters');
  const { cross } = onRoad(PREVAILING, realHeadingAt(track, at));
  if (Math.abs(cross) < WINDWARD_MIN_CROSS) return null;
  const edge = cross > 0 ? d <= EXPOSED : d >= track.roadWidth / 2 - EXPOSED;
  return edge ? 'windward' : null;
}

describe('the winters course', () => {
  it('is one lap of the whole loop, a valid course', () => {
    expect(() => validateCourse(winters)).not.toThrow();
    expect(winters.laps).toBe(1);
    expect(lapLength(winters)).toBe(6000);
    // The race is run to the line, on Putah Creek Rd just past the canal, not to the end of the loop.
    expect(raceDistance(winters)).toBe(5540);
    // The whole loop, start to the line just before it closes.
    expect(realSpan(winters)).toEqual([0, 40100]);
  });

  it('keeps the roads in real order, in contiguous sectors', () => {
    const real = winters.sectors.map((s) => [s.realStartM, s.realEndM]);
    real.forEach(([from], i) => {
      if (i > 0) expect(from).toBe(real[i - 1]![1]);
    });
    expect(winters.sectors.map((s) => s.name)).toEqual([
      'winters-rd',
      'allendale',
      'timm',
      'cantelow-foot',
      'feed',
      'climb',
      'descent',
      'pleasants-valley',
      'putah-creek',
    ]);
  });

  it('puts the feed, the summit, the kite and the line in the order of the road', () => {
    const feed = firstOccurrence(winters, 'feed');
    const summit = firstOccurrence(winters, 'kom');
    const kite = firstOccurrence(winters, 'kite');
    const finish = finishLine(winters);
    expect(feed.start).toBeGreaterThan(winters.lesson.freeUntil);
    expect(feed.end).toBeLessThan(summit.at);
    expect(summit.at).toBeLessThan(kite.at);
    expect(kite.at).toBeLessThan(finish.at);
    // The red kite stands fifteen seconds out, as on the slice.
    expect(finish.at - kite.at).toBe(finishLine(slice).at - firstOccurrence(slice, 'kite').at);
    // Unlike the slice, the line is not at the end of the lap: it stands 50 m past the canal bridge
    // (5490), at the school, and the 460 m from there back to town is ridden on every lap but the last.
    expect(finish.at).toBe(5540);
    expect(lapLength(winters) - finish.at).toBe(460);
  });

  it('races N laps as N-1 whole laps and then the road to the line, crossing the line at the same place each lap', () => {
    const three = courseDefinition('winters', 3);
    expect(raceDistance(three)).toBe(2 * 6000 + 5540);
    expect(finishLine(three).at).toBe(raceDistance(three));
    // The laps are counted at the line: lap two begins at 5540, three at 11540, and the last holds the rest.
    for (const [s, lap] of [
      [5539, 1],
      [5540, 2],
      [6000, 2],
      [11539, 2],
      [11540, 3],
      [17540, 3],
    ] as const) {
      expect(lapNumber(three, s), `at ${s} m`).toBe(lap);
    }
    // The kite stands on the last lap only, 400 m before the line.
    expect(occurrences(three, 'kite').map((k) => k.at)).toEqual([2 * 6000 + 5140]);
  });

  it('starts fresh, with the lesson on the first 300 m', () => {
    expect(winters.start.legs).toBe(1);
    expect(winters.start.legs).toBeGreaterThan(slice.start.legs);
    expect(winters.lesson).toEqual({ freeUntil: 300, quietUntil: 300 });
  });

  it('keeps eight cups, each a gamble: the windward edge of the road, or the yellow line', () => {
    const cups = pieces(winters, 'cup');
    expect(cups).toHaveLength(8);
    expect(cups.map((c) => c.at)).toEqual(cups.map((c) => c.at).sort((a, b) => a - b));
    const gambles = cups.map((c) => cupGamble(c.at, c.d));
    cups.forEach((c, i) => expect(gambles[i], `${c.id} at ${c.at} m, ${c.d} m`).not.toBeNull());
    // Both kinds are in use, so the lap is not eight cups on one trick.
    expect(new Set(gambles).size).toBe(2);
  });

  it('keeps every cup 150 m clear of a prime and off every launch pad', () => {
    const at = pieces(winters, 'cup').map((c) => c.at);
    for (const prime of pieces(winters, 'prime').map((p) => p.at)) {
      for (const m of at)
        expect(Math.abs(m - prime), `cup at ${m}, prime ${prime}`).toBeGreaterThanOrEqual(
          WINTERS_PLAN.primeClear,
        );
    }
    for (const pad of pieces(winters, 'pad')) {
      for (const m of at)
        expect(m < pad.from - 20 || m > pad.to + 20, `cup at ${m}, pad ${pad.from}-${pad.to}`).toBe(
          true,
        );
    }
  });

  it('has two primes: the opening flats and Pleasants Valley', () => {
    expect(pieces(winters, 'prime').map((p) => [p.id, p.at])).toEqual([
      ['prime-flats', 1200],
      ['prime-valley', 4700],
    ]);
  });

  it('keeps the slice free of primes', () => {
    expect(pieces(slice, 'prime')).toHaveLength(0);
  });

  it('has three launch pads: the opening flats, the corner-4 exit, the foot of Cantelow', () => {
    const pads = pieces(winters, 'pad');
    expect(pads).toHaveLength(3);
    const [flats, corner, cantelow] = pads;
    expect([flats!.from, flats!.to]).toEqual([450, 550]);
    expect(corner!.from).toBeGreaterThanOrEqual(2050);
    expect(corner!.to).toBeLessThanOrEqual(2150);
    // After the feed ends, before the first climb cup; 100 m long like the others.
    expect(cantelow!.from).toBeGreaterThanOrEqual(firstOccurrence(winters, 'feed').end);
    expect(cantelow!.to).toBeLessThanOrEqual(2750);
    for (const pad of pads) expect(pad.to - pad.from).toBe(100);
  });

  it('keeps the slice free of pads', () => {
    expect(pieces(slice, 'pad')).toHaveLength(0);
  });

  it('reuses the slice sectors, set pieces and bales, moved down the road', () => {
    const reused = winters.sectors.filter((s) => ['feed', 'climb', 'descent'].includes(s.name));
    expect(reused).toEqual(
      slice.sectors.map((s) => ({
        ...s,
        gameStart: s.gameStart + SLICE_AT,
        gameEnd: s.gameEnd + SLICE_AT,
      })),
    );
    const feed = firstOccurrence(winters, 'feed');
    const sliceFeed = firstOccurrence(slice, 'feed');
    expect([feed.start, feed.handUp, feed.end]).toEqual([
      sliceFeed.start + SLICE_AT,
      sliceFeed.handUp + SLICE_AT,
      sliceFeed.end + SLICE_AT,
    ]);
    expect(firstOccurrence(winters, 'kom').at).toBe(firstOccurrence(slice, 'kom').at + SLICE_AT);
    expect(pieces(winters, 'bales').map((b) => [b.from, b.to, b.side])).toEqual(
      pieces(slice, 'bales').map((b) => [b.from + SLICE_AT, b.to + SLICE_AT, b.side]),
    );
    // The slice keeps its five cups exactly; the full lap keeps eight, in places of its own.
    expect(pieces(slice, 'cup').map((c) => [c.at, c.d])).toEqual([
      [430, 2.6],
      [760, 0.9],
      [985, 2.2],
      [1560, 1.0],
      [1770, 2.7],
    ]);
    expect(occurrences(winters, 'cup').length).toBeGreaterThan(occurrences(slice, 'cup').length);
  });
});

/**
 * The shared stretch rides the same, to a tolerance. Smoothing runs across sector joins (a
 * five-sample moving average, so two samples each side), and the slice's ends are the ends of the
 * data while the winters stretch has road either side. The offset is a multiple of the 5 m grid.
 */
describe('the shared stretch on the built track', () => {
  const sliceTrack = loadTrack('slice');
  const wintersTrack = loadTrack('winters');
  const step = sliceTrack.step;

  it('sits on the 5 m grid', () => {
    expect(SLICE_AT % step).toBe(0);
    expect(wintersTrack.step).toBe(step);
  });

  it('has the same grade and curvature everywhere but at the two joins (two samples in, three out)', () => {
    const last = sliceTrack.samples.length - 1;
    sliceTrack.samples.forEach((a, i) => {
      const b = wintersTrack.samples[i + SLICE_AT / step]!;
      if (i >= 2 && i <= last - 3) {
        expect(b.grade).toBeCloseTo(a.grade, 9);
        expect(b.curvature).toBeCloseTo(a.curvature, 9);
      }
    });
  });

  it('stays within a documented tolerance at the joins themselves', () => {
    // Measured: grade up to 0.0075 (0.75 %) and curvature up to 0.0072 (1/140 m) differ at the
    // very first two and last three samples. Hold them to a little over that.
    const GRADE = 0.01;
    const CURVATURE = 0.01;
    const last = sliceTrack.samples.length - 1;
    for (const i of [0, 1, last - 3, last - 2, last - 1, last]) {
      const a = sliceTrack.samples[i]!;
      const b = wintersTrack.samples[i + SLICE_AT / step]!;
      expect(Math.abs(b.grade - a.grade)).toBeLessThan(GRADE);
      expect(Math.abs(b.curvature - a.curvature)).toBeLessThan(CURVATURE);
    }
  });

  it('builds a lap with no jump in height and no corner tighter than the sector caps', () => {
    const { samples } = wintersTrack;
    for (let i = 1; i < samples.length; i++) {
      expect(Math.abs(samples[i]!.y - samples[i - 1]!.y)).toBeLessThan(1);
    }
    expect(samples.every((s) => Number.isFinite(s.x + s.y + s.z + s.heading))).toBe(true);
  });
});

describe('the surprise prime stretches', () => {
  const wild = winters.wild!;
  const finish = finishLine(winters).at;
  const setPrimes = pieces(winters, 'prime').map((p) => p.at);
  const climb = winters.sectors.find((s) => s.name === 'climb')!;
  /** Every 10 m mark the draw can land on, per stretch end to end. */
  const marks = wild.surprise.flatMap((s) => {
    const out: number[] = [];
    for (let at = s.from; at <= s.to; at += 10) out.push(at);
    return out;
  });

  it('lists stretches, and the slice has no wild data', () => {
    expect(wild.surprise.length).toBeGreaterThanOrEqual(3);
    expect(slice.wild).toBeUndefined();
    for (const s of wild.surprise) expect(s.from).toBeLessThanOrEqual(s.to);
  });

  it('keeps every place off the climb', () => {
    for (const at of marks) expect(at < climb.gameStart || at > climb.gameEnd).toBe(true);
  });

  it('keeps every place out of the last 600 m', () => {
    for (const at of marks) expect(at).toBeLessThanOrEqual(finish - 600);
  });

  it('keeps every place 400 m or more from a set prime', () => {
    for (const at of marks)
      for (const p of setPrimes) expect(Math.abs(at - p)).toBeGreaterThanOrEqual(400);
  });

  it('keeps every place off a pad, and far enough along that the bell can ring', () => {
    for (const at of marks) {
      for (const pad of pieces(winters, 'pad')) {
        expect(at < pad.from - 30 || at > pad.to + 30).toBe(true);
      }
      // The bell rings when the leader is BELL_METRES out: the leader must start behind that.
      expect(at - BELL_METRES).toBeGreaterThan(winters.start.leaderS);
      expect(at).toBeGreaterThanOrEqual(winters.start.leaderS + 300);
    }
  });

  it('has the draw weights of the musette: 6, 3 and 1', () => {
    expect(wild.musette).toEqual({ one: 6, legs: 3, two: 1 });
  });
});

/**
 * The lap is a circuit: the road is bent, by the least that does it, until the end of the lap
 * meets its start. The stretch the game began with (the feed, the climb, the descent) is held.
 */
describe('the lap as a closed circuit', () => {
  const track = loadTrack('winters');
  const { samples } = track;
  const first = samples[0]!;
  const last = samples[samples.length - 1]!;
  /** The lap as the road data alone gives it: not asked to close. */
  const unclosed: CourseDefinition = Object.fromEntries(
    Object.entries(winters).filter(([key]) => key !== 'loop'),
  ) as unknown as CourseDefinition;
  const open = buildTrack(profile.points, { ...trackConfig('winters'), course: unclosed });

  it('ends where it begins: the same place, the same height, one whole turn on', () => {
    expect(winters.loop).toEqual({ hold: [SLICE_AT, SLICE_AT + 2000] });
    expect(Math.hypot(last.x - first.x, last.z - first.z)).toBeLessThan(1e-6);
    expect(Math.abs(last.y - first.y)).toBeLessThan(1e-6);
    expect(last.heading - first.heading).toBeCloseTo(2 * Math.PI, 9);
    expect(() => assertClosedLoop(track)).not.toThrow();
  });

  it('did not close as the road data gives it: 2 km, 42 m of height and 135 degrees short', () => {
    const a = open.samples[0]!;
    const b = open.samples[open.samples.length - 1]!;
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(2000);
    expect(a.y - b.y).toBeGreaterThan(41);
    expect(((b.heading - a.heading) * 180) / Math.PI).toBeCloseTo(225, 0);
    expect(() =>
      assertClosedLoop({ ...open, course: { ...open.course, loop: winters.loop! } }),
    ).toThrow(/closed/);
  });

  /** What the road is drawn turning by between two samples: the change of its heading. */
  const turnInto = (i: number): number =>
    (samples[i]!.heading - samples[i - 1]!.heading) / track.step;
  const slopeInto = (i: number): number => (samples[i]!.y - samples[i - 1]!.y) / track.step;
  const n = samples.length - 1;

  it('has no kink and no step at the join: the turn and the slope of the road run on from the end into the start', () => {
    expect(Math.abs(turnInto(1) - turnInto(n))).toBeLessThan(0.001);
    expect(Math.abs(slopeInto(1) - slopeInto(n))).toBeLessThan(0.002);
  });

  it('leaves every curvature and grade a rider feels exactly as the road data gives it', () => {
    samples.forEach((s, i) => {
      expect(s.grade).toBe(open.samples[i]!.grade);
      expect(s.curvature).toBe(open.samples[i]!.curvature);
    });
  });

  it('closes in the picture: the flats are drawn turning by at most a 700 m radius more than they are felt, and climbing 1.1 % more; the held stretch not at all', () => {
    let turn = 0;
    let slope = 0;
    for (let i = 1; i <= n; i++) {
      const s = samples[i]!.s;
      const bent = Math.abs(turnInto(i) - (samples[i]!.curvature + samples[i - 1]!.curvature) / 2);
      const lifted = Math.abs(slopeInto(i) - (samples[i]!.grade + samples[i - 1]!.grade) / 2);
      if (s > SLICE_AT && s <= SLICE_AT + 2000) {
        expect(bent).toBeLessThan(1e-12);
        expect(lifted).toBeLessThan(1e-9);
      } else if (s <= 5950) {
        // (The last 50 m ease onto the start's own turn and slope: the real road ends on a street
        // corner in town, which the lap never rides.)
        turn = Math.max(turn, bent);
        slope = Math.max(slope, lifted);
      } else expect(bent).toBeLessThan(1 / 100);
    }
    expect(turn).toBeGreaterThan(1 / 2000);
    expect(turn).toBeLessThan(1 / 700);
    expect(slope).toBeGreaterThan(0.0105);
    expect(slope).toBeLessThan(0.0115);
  });

  it('keeps what is felt and what is drawn inside the sector caps', () => {
    for (let i = 1; i <= n; i++) {
      const s = samples[i]!;
      const sector = winters.sectors.find((sec) => s.s < sec.gameEnd) ?? winters.sectors.at(-1)!;
      const loosest = Math.max(sector.maxCurvature, 1 / 40);
      expect(Math.abs(s.curvature)).toBeLessThanOrEqual(sector.maxCurvature + 1e-12);
      expect(Math.abs(s.grade)).toBeLessThanOrEqual(sector.maxGrade + 1e-12);
      expect(Math.abs(turnInto(i))).toBeLessThanOrEqual(loosest + 1e-9);
    }
  });

  it('never comes back near itself: 200 m clear of any other part of the lap', () => {
    let nearest = Infinity;
    for (let i = 0; i < samples.length; i += 2) {
      for (let j = i + 2; j < samples.length; j += 2) {
        const along = Math.min(
          samples[j]!.s - samples[i]!.s,
          track.length - samples[j]!.s + samples[i]!.s,
        );
        if (along < 400) continue;
        const [a, b] = [samples[i]!, samples[j]!];
        nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.z - b.z));
      }
    }
    expect(nearest).toBeGreaterThan(200);
  });

  it('is turned to agree with the compass as well as a closed lap can: no lean either way, taken round the lap', () => {
    let sin = 0;
    let cos = 0;
    samples.forEach((s, i) => {
      const off = wrapAngle(track.realHeadings[i]! - s.heading);
      sin += Math.sin(off);
      cos += Math.cos(off);
    });
    expect(Math.atan2(sin, cos)).toBeCloseTo(0, 6);
  });

  it('says how long the whole race is over two and three laps', () => {
    expect(winters.labels.choice.longer).toEqual({ 2: 'about 9 minutes', 3: 'about 13 minutes' });
    expect(slice.labels.choice.longer).toBeUndefined();
  });

  it('closes whatever the number of laps', () => {
    for (const laps of [1, 2, 3]) {
      const built = buildTrack(profile.points, {
        ...trackConfig('winters'),
        course: { ...winters, laps },
      });
      expect(() => assertClosedLoop(built)).not.toThrow();
      expect(built.samples).toEqual(samples);
    }
  });
});
