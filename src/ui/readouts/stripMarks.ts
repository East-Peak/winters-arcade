/**
 * The pads and primes on the course strip: a pad as a span on the chart, a prime as a line with a
 * tag, and both again as ticks on the progress line. They are built from the list of marks the
 * strip is handed (see `marks.ts`) and from nothing else: a mark that leaves the list leaves the
 * strip, one that joins it appears on the next update.
 */
import { STRIP } from '../copy';
import { el } from '../dom';
import { flagSetter, hiddenSetter } from './cache';
import type { StripMark } from './marks';
import { markX, progressFraction, ROAD_SPAN } from './terrain';

interface Drawn {
  readonly mark: StripMark;
  readonly root: HTMLElement;
  readonly tag: HTMLElement;
  readonly hide: (hidden: boolean) => void;
  readonly flip: (on: boolean) => void;
  readonly tick: HTMLElement;
  left: string;
  width: string;
  metres: number;
}

export interface StripMarks {
  /** Make the strip's marks the list's: add what joined, drop what left. True when it changed. */
  sync(marks: readonly StripMark[]): boolean;
  /** Place every mark for a rider at race distance `s`. */
  layout(s: number): void;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

export function createStripMarks(
  chart: HTMLElement,
  before: Element,
  progress: HTMLElement,
  total: number,
): StripMarks {
  let drawn = new Map<string, Drawn>();
  let key = '';

  const build = (mark: StripMark): Drawn => {
    const tag = el('b', mark.kind === 'pad' ? 'wr-pad-tag' : 'wr-prime-tag');
    const root = el('span', `wr-${mark.kind}`, tag);
    root.dataset.mark = mark.id;
    root.hidden = true;
    chart.insertBefore(root, before);
    const tick = el('i', `wr-progress-tick wr-tick-${mark.kind}`);
    const from = mark.kind === 'pad' ? mark.from : mark.at;
    tick.style.left = `${progressFraction(from, total) * 100}%`;
    if (mark.kind === 'pad')
      tick.style.width = `${progressFraction(mark.to - mark.from, total) * 100}%`;
    progress.append(tick);
    return {
      mark,
      root,
      tag,
      hide: hiddenSetter(root),
      flip: flagSetter(root, 'wr-flip'),
      tick,
      left: '',
      width: '',
      metres: Number.NaN,
    };
  };

  return {
    sync(marks) {
      const next = marks.map((m) => m.id).join('|');
      if (next === key) return false;
      key = next;
      const kept = new Map<string, Drawn>();
      for (const m of marks) kept.set(m.id, drawn.get(m.id) ?? build(m));
      for (const [id, d] of drawn) {
        if (kept.has(id)) continue;
        d.root.remove();
        d.tick.remove();
      }
      drawn = kept;
      return true;
    },
    layout(s) {
      for (const d of drawn.values()) {
        const m = d.mark;
        const start = m.kind === 'pad' ? m.from : m.at;
        const end = m.kind === 'pad' ? m.to : m.at;
        // Not yet in the window, or already behind the rider: nothing to show.
        const gone = start - s > ROAD_SPAN || end <= s;
        d.hide(gone);
        if (gone) continue;
        const ahead = Math.max(start - s, 0);
        const left = `${round1(markX(ahead))}%`;
        if (d.left !== left) {
          d.left = left;
          d.root.style.left = left;
        }
        if (m.kind === 'pad') {
          const width = `${round1(markX(m.to - s) - markX(ahead))}%`;
          if (d.width !== width) {
            d.width = width;
            d.root.style.width = width;
          }
        } else {
          d.flip(markX(ahead) > 60);
        }
        const metres = Math.round(ahead / 10) * 10;
        if (d.metres !== metres) {
          d.metres = metres;
          // On a pad there is no distance to say: the rider is on it.
          const word = m.kind === 'pad' ? STRIP.padTag : 'PRIME';
          d.tag.textContent = ahead > 0 ? `${word} ${metres} m` : word;
        }
      }
    },
  };
}
