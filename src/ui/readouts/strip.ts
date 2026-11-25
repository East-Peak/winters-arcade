/** Elevation strip: the slice's profile, kit-coloured riders on it, the moto, and the numbers. */
import type { Readout } from '../../game/readout';
import type { Track } from '../../track';
import { el } from '../dom';
import { flagSetter, hiddenSetter, keyedText, pinSetter } from './cache';
import {
  distanceKey,
  formatDistance,
  formatGapAhead,
  formatGapInline,
  formatGradient,
  gapAheadKey,
  gradeKey,
  gradientTone,
} from './format';
import { bottleIcon, finishIcon, komIcon, motoIcon } from './icons';
import { createProfile } from './profile';
import { svg } from './svg';

/** Where the line sits in the lane (percent from the top): leaves room above it for the flags. */
const FRAME = { top: 38, bottom: 90 } as const;

export interface Strip {
  readonly root: HTMLElement;
  update(readout: Readout): void;
  reset(): void;
}

export function createStrip(track: Track, kits: readonly string[]): Strip {
  const profile = createProfile(track.samples, track.length, FRAME);

  const grade = el('span', 'wr-grade');
  const gap = el('span', 'wr-gap');
  const dist = el('span', 'wr-dist');
  const gapInline = el('span', 'wr-gap-inline');

  const mark = (name: string, icon: SVGSVGElement, s: number): HTMLElement => {
    const node = el('span', `wr-mark wr-mark-${name}`, icon);
    node.style.left = `${profile.xAt(s)}%`;
    node.style.top = `${profile.yAt(s)}%`;
    return node;
  };
  const { feedHandUp, summit, finish } = track.landmarks;

  // Pin layers fill the lane and are moved by percentage transforms; their children sit at the origin.
  const motoCap = el('i', 'wr-cap');
  const moto = el(
    'span',
    'wr-pin wr-moto',
    el('span', 'wr-moto-box', motoCap, motoIcon(), el('b', 'wr-moto-label', 'REF')),
  );
  const dots = kits.map((colour, kit) => {
    const body = el('i', 'wr-dot-body');
    body.style.backgroundColor = colour;
    return el('span', kit === 0 ? 'wr-pin wr-dot wr-you' : 'wr-pin wr-dot', body);
  });

  const plot = el(
    'div',
    'wr-plot',
    svg(
      'svg',
      { viewBox: '0 0 100 100', preserveAspectRatio: 'none', class: 'wr-profile' },
      svg('polygon', { points: profile.polygon, class: 'wr-fill' }),
      svg('polyline', {
        points: profile.line,
        class: 'wr-ridge',
        'vector-effect': 'non-scaling-stroke',
      }),
    ),
    mark('feed', bottleIcon(), feedHandUp),
    mark('kom', komIcon(), summit),
    mark('finish', finishIcon(), finish),
    // The player is drawn after the rivals, and the moto after everyone: it is the thing to find.
    ...dots.slice(1),
    ...dots.slice(0, 1),
    moto,
  );

  const root = el(
    'div',
    'wr-strip',
    el('div', 'wr-cell wr-cell-l', grade, gap),
    el('div', 'wr-lane', plot),
    el('div', 'wr-cell wr-cell-r', dist, gapInline),
  );

  const setGrade = keyedText(grade, gradeKey, formatGradient);
  const setHot = flagSetter(grade, 'wr-hot');
  const setSky = flagSetter(grade, 'wr-sky');
  const setGap = keyedText(gap, gapAheadKey, formatGapAhead);
  const setInline = keyedText(gapInline, gapAheadKey, formatGapInline);
  const setDist = keyedText(
    dist,
    (r: Readout) => distanceKey(r.toKom, r.toFinish),
    (r) => formatDistance(r.toKom, r.toFinish),
  );
  const pins = dots.map(pinSetter);
  const hides = dots.map(hiddenSetter);
  const pinMoto = pinSetter(moto);
  const setWatching = flagSetter(moto, 'wr-watching');
  const seen = new Uint8Array(dots.length);

  return {
    root,
    update(readout) {
      setGrade(readout.grade);
      const tone = gradientTone(readout.grade);
      setHot(tone === 'hot');
      setSky(tone === 'sky');
      setDist(readout);
      setGap(readout.gapAhead);
      setInline(readout.gapAhead);

      seen.fill(0);
      for (const rider of readout.riders) {
        const pin = pins[rider.kit];
        const hide = hides[rider.kit];
        if (!pin || !hide) continue;
        pin(profile.xAt(rider.s), profile.yAt(rider.s));
        hide(false);
        seen[rider.kit] = 1;
      }
      hides.forEach((hide, kit) => {
        if (!seen[kit]) hide(true);
      });

      pinMoto(profile.xAt(readout.moto.s), profile.yAt(readout.moto.s));
      setWatching(readout.moto.watching);
    },
    reset() {
      setWatching(false);
    },
  };
}
