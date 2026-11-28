/** The wind mark that sits with the minimap: which way the wind blows, and a word for how hard. */
import { strengthWord, type Wind } from '../../sim';
import { el } from '../dom';
import { attrSetter, textSetter } from './cache';
import { svg } from './svg';

export interface WindMark {
  readonly root: HTMLElement;
  update(wind: Wind): void;
}

/**
 * Where the wind is blowing TO, as a compass bearing in degrees (0 is up the map: the minimap is
 * north-up, so the arrow is too). The wind's own bearing is where it blows FROM.
 */
export function blowsToward(wind: Wind): number {
  return (wind.from + 180) % 360;
}

/** Arrow length in the mark's 24-unit box: longer for a harder wind, never past the box. */
export function arrowLength(speed: number): number {
  return Math.min(20, 9 + speed * 1.5);
}

export function createWindMark(): WindMark {
  const arrow = svg('path', { class: 'wr-wind-arrow', d: '' });
  // The same arrow again, on the map itself (desktop: the header carries the word).
  const onMap = svg('path', { class: 'wr-wind-arrow', d: '' });
  const word = el('span', 'wr-wind-word');
  const root = el(
    'div',
    'wr-wind',
    el(
      'div',
      'wr-wind-head',
      svg('svg', { viewBox: '0 0 24 24', class: 'wr-wind-svg' }, arrow),
      word,
    ),
    svg('svg', { viewBox: '0 0 24 24', class: 'wr-wind-onmap' }, onMap),
  );
  const arrows = [arrow, onMap].map((a) => ({
    path: attrSetter(a, 'd'),
    transform: attrSetter(a, 'transform'),
  }));
  const setWord = textSetter(word);
  const setCalm = attrSetter(root, 'data-calm');
  return {
    root,
    update(wind) {
      const calm = wind.speed < 0.5;
      setCalm(String(calm));
      setWord(strengthWord(wind.speed));
      if (calm) {
        for (const a of arrows) a.path('');
        return;
      }
      // An arrow centred in the box, pointing up before it is turned to where the wind goes.
      const half = arrowLength(wind.speed) / 2;
      const head = 4.5;
      const d = `M12 ${12 + half} L12 ${12 - half} M12 ${12 - half} L${12 - head} ${12 - half + head} M12 ${12 - half} L${12 + head} ${12 - half + head}`;
      const turn = `rotate(${Math.round(blowsToward(wind))} 12 12)`;
      for (const a of arrows) {
        a.path(d);
        a.transform(turn);
      }
    },
  };
}
