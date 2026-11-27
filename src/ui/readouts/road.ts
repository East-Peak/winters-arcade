/** Road ahead: the next 400 m as a banded area chart, plus the course progress line. */
import type { Readout } from '../../game/readout';
import { roadAhead, type RoadAhead } from '../../game/situation';
import { anchor, occurrences, raceDistance } from '../../track/course';
import { type Track } from '../../track/types';
import { el } from '../dom';
import { flagSetter, hiddenSetter, keyedText, pinSetter, textSetter } from './cache';
import { distanceKey, distanceParts, formatGradient, gradeKey, gradientTone } from './format';
import { formatTime } from '../format';
import { bottleIcon, finishIcon, komIcon } from './icons';
import { svg } from './svg';
import {
  BAND_COLOURS,
  markX,
  progressFraction,
  ridgePoints,
  roadYs,
  ROAD_SPAN,
  shouldRedraw,
  SLICES,
  sliceBand,
  sliceLive,
  sliceRect,
  yAtAhead,
} from './terrain';

/** Where the highest and lowest terrain sit in the chart, percent from the top. */
const FRAME = { top: 22, bottom: 80 } as const;

export interface Road {
  readonly root: HTMLElement;
  /** `time` is the race clock, seconds. */
  update(readout: Readout, time: number): void;
  reset(): void;
}

export function createRoad(track: Track): Road {
  const clock = el('span', 'wr-clock');
  const grade = el('span', 'wr-grade');
  const distLabel = el('span');
  const distValue = el('b');
  const dist = el('span', 'wr-dist', distLabel, ' ', distValue);

  const slices = Array.from({ length: SLICES }, (_, i) =>
    svg('rect', {
      class: 'wr-slice',
      x: (i * 100) / SLICES,
      width: 100 / SLICES + 0.2,
      y: 100,
      height: 0,
      'data-band': 'flat',
    }),
  );
  const ridge = svg('polyline', {
    class: 'wr-ridge',
    points: '',
    'vector-effect': 'non-scaling-stroke',
  });
  const chartSvg = svg(
    'svg',
    { viewBox: '0 0 100 100', preserveAspectRatio: 'none', class: 'wr-chart-svg' },
    ...slices,
    ridge,
  );

  const markDefs = [
    { kind: 'feed', icon: bottleIcon },
    { kind: 'kom', icon: komIcon },
    { kind: 'finish', icon: finishIcon },
  ] as const;
  const marks = markDefs.map(({ kind, icon }) => {
    const dist = el('b', 'wr-mark-dist');
    const root = el('span', `wr-mark wr-mark-${kind}`, icon(), dist);
    return {
      kind,
      root,
      hide: hiddenSetter(root),
      flip: flagSetter(root, 'wr-flip'),
      dist: keyedText(
        dist,
        (m: number) => m,
        (m) => `${m} m`,
      ),
      left: '',
      top: '',
    };
  });

  const me = el('span', 'wr-pin wr-me-dot', el('i', 'wr-me-body'));
  const chart = el('div', 'wr-chart', chartSvg, ...marks.map((m) => m.root), me);
  for (const [band, colour] of Object.entries(BAND_COLOURS))
    chart.style.setProperty(`--wr-band-${band}`, colour);

  const fill = el('i', 'wr-progress-fill');
  const total = raceDistance(track.course);
  const ticks = (['feed', 'kom', 'finish'] as const)
    .flatMap((kind) => occurrences(track.course, kind).map(anchor))
    .map((s) => {
      const tick = el('i', 'wr-progress-tick');
      tick.style.left = `${progressFraction(s, total) * 100}%`;
      return tick;
    });
  const progress = el('div', 'wr-progress', fill, ...ticks);

  const root = el(
    'div',
    'plate wr-road',
    el('div', 'wr-strip-head', clock, dist, grade),
    chart,
    progress,
  );

  const setGrade = keyedText(grade, gradeKey, formatGradient);
  const setHot = flagSetter(grade, 'wr-hot');
  const setSky = flagSetter(grade, 'wr-sky');
  const setClock = keyedText(
    clock,
    (tenths: number) => tenths,
    (tenths) => formatTime(tenths / 10),
  );
  const setDistLabel = textSetter(distLabel);
  const setDistValue = textSetter(distValue);
  let lastDist = Number.NaN;
  const pinMe = pinSetter(me);

  let lastS: number | null = null;
  let lastRidge = '';
  let lastFill = '';
  const lastY = slices.map(() => Number.NaN);
  const lastH = slices.map(() => Number.NaN);
  const lastBand = slices.map(() => '');

  const redraw = (readout: Readout): void => {
    const road: RoadAhead = roadAhead(track, readout.s, ROAD_SPAN, SLICES);
    const ys = roadYs(road, FRAME);
    const ridgeNow = ridgePoints(road, ys);
    if (ridgeNow !== lastRidge) {
      lastRidge = ridgeNow;
      ridge.setAttribute('points', ridgeNow);
    }
    slices.forEach((slice, i) => {
      // Past the end of the course there is no road, so no fill.
      const { y, height } = sliceLive(readout.s, i, total)
        ? sliceRect(ys, i)
        : { y: 100, height: 0 };
      if (lastY[i] !== y) {
        lastY[i] = y;
        slice.setAttribute('y', String(y));
      }
      if (lastH[i] !== height) {
        lastH[i] = height;
        slice.setAttribute('height', String(height));
      }
      const band = sliceBand(road.points, i);
      if (lastBand[i] !== band) {
        lastBand[i] = band;
        slice.setAttribute('data-band', band);
      }
    });
    pinMe(0, ys[0] ?? 50);
    for (const m of marks) {
      const found = road.marks.find((x) => x.kind === m.kind);
      m.hide(found === undefined);
      if (!found) continue;
      m.flip(markX(found.ahead) > 60);
      const left = `${Math.round(markX(found.ahead) * 10) / 10}%`;
      const top = `${Math.round(yAtAhead(ys, found.ahead, ROAD_SPAN) * 10) / 10}%`;
      if (m.left !== left) {
        m.left = left;
        m.root.style.left = left;
      }
      if (m.top !== top) {
        m.top = top;
        m.root.style.top = top;
      }
      m.dist(Math.round(found.ahead / 10) * 10);
    }
  };

  return {
    root,
    update(readout, time) {
      setClock(Math.max(0, Math.round(time * 10)));
      setGrade(readout.grade);
      const tone = gradientTone(readout.grade);
      setHot(tone === 'hot');
      setSky(tone === 'sky');
      const distKey = distanceKey(readout.toKom, readout.toFinish);
      if (!Object.is(distKey, lastDist)) {
        lastDist = distKey;
        const parts = distanceParts(readout.toKom, readout.toFinish);
        setDistLabel(parts.label);
        setDistValue(parts.value);
      }

      const width = `${Math.round(progressFraction(readout.s, total) * 1000) / 10}%`;
      if (width !== lastFill) {
        lastFill = width;
        fill.style.width = width;
      }

      if (shouldRedraw(lastS, readout.s)) {
        lastS = readout.s;
        redraw(readout);
      }
    },
    reset() {
      lastS = null;
    },
  };
}
