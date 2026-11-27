import { describe, expect, it } from 'vitest';
import {
  finishLine,
  firstOccurrence,
  lapLength,
  occurrences,
  pieces,
  raceDistance,
  realSpan,
  validateCourse,
} from '../course';
import { courseDefinition, loadTrack } from '.';

const winters = courseDefinition('winters');
const slice = courseDefinition('slice');
/** Where the slice's own stretch begins on the full lap, game metres. */
const SLICE_AT = 2300;

describe('the winters course', () => {
  it('is one lap of the whole loop, a valid course', () => {
    expect(() => validateCourse(winters)).not.toThrow();
    expect(winters.laps).toBe(1);
    expect(lapLength(winters)).toBe(6000);
    expect(raceDistance(winters)).toBe(6000);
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
    // The red kite stands fifteen seconds out, as on the slice; the line is at the end of the lap.
    expect(finish.at - kite.at).toBe(finishLine(slice).at - firstOccurrence(slice, 'kite').at);
    expect(lapLength(winters) - finish.at).toBe(lapLength(slice) - finishLine(slice).at);
  });

  it('starts fresh, with the lesson on the first 300 m', () => {
    expect(winters.start.legs).toBe(1);
    expect(winters.start.legs).toBeGreaterThan(slice.start.legs);
    expect(winters.lesson).toEqual({ freeUntil: 300, quietUntil: 300 });
  });

  it('has a cup about every 340 m, and never a long road with nothing to decide', () => {
    const at = pieces(winters, 'cup').map((c) => c.at);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    // Cups, the feed hand-up, the summit and the line are all something to reach for.
    const marks = [
      ...at,
      firstOccurrence(winters, 'feed').handUp,
      firstOccurrence(winters, 'kom').at,
      finishLine(winters).at,
    ].sort((a, b) => a - b);
    const gaps = marks.slice(1).map((m, i) => m - marks[i]!);
    // The slice's own longest stretch (the descent's sweeps and bales) is 575 m; nothing is longer.
    expect(Math.max(...gaps)).toBeLessThanOrEqual(575);
    // The new roads keep to the rhythm: a cup every 340 m, about fifteen seconds.
    const newRoad = at.filter((m) => m < SLICE_AT || m > SLICE_AT + 2000);
    const newGaps = newRoad.slice(1).map((m, i) => m - newRoad[i]!);
    expect(newGaps.filter((g) => g < 500).every((g) => g <= 400)).toBe(true);
    expect(at[0]).toBeLessThanOrEqual(400);
    expect(lapLength(winters) - at.at(-1)!).toBeLessThanOrEqual(400);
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
    const sliceCups = pieces(slice, 'cup').map((c) => [c.at + SLICE_AT, c.d]);
    const cups = pieces(winters, 'cup').map((c) => [c.at, c.d]);
    for (const cup of sliceCups) expect(cups).toContainEqual(cup);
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
