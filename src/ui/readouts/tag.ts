/** Off-the-front tag. Visibility is decided by the caller (see offFront.ts); this only draws. */
import { el } from '../dom';
import { colorSetter, flagSetter, keyedText, textSetter } from './cache';
import { formatTag } from './format';
import type { OffFrontInfo } from './offFront';

export interface Tag {
  readonly root: HTMLElement;
  /** `shown` null hides the tag and leaves its last text in place for the exit. */
  update(shown: OffFrontInfo | null, isPlayer: boolean, kits: readonly string[]): void;
}

export function createTag(): Tag {
  const swatch = el('i', 'wr-swatch');
  const text = el('span', 'wr-tag-text');
  const name = el('span', 'wr-tag-name');
  const root = el('div', 'wr-tag', swatch, el('div', 'wr-tag-copy', text, name));
  const on = flagSetter(root, 'wr-on');
  // Whole seconds and who it is about decide the words, so key on those.
  const setText = keyedText(
    text,
    ({ seconds, you }: { seconds: number; you: boolean }) =>
      (Number.isFinite(seconds) ? Math.floor(seconds) : Number.NaN) * 2 + (you ? 1 : 0),
    ({ seconds, you }) => formatTag(seconds, you),
  );
  const setName = textSetter(name);
  const setColour = colorSetter(swatch);
  return {
    root,
    update(shown, isPlayer, kits) {
      on(shown !== null);
      if (!shown) return;
      setText({ seconds: shown.seconds, you: isPlayer });
      setName(shown.name);
      setColour(kits[shown.kit] ?? '');
    },
  };
}
