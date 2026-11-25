/** Off-the-front tag. Visibility is decided by the caller (see offFront.ts); this only draws. */
import { el } from '../dom';
import { colorSetter, flagSetter, textSetter } from './cache';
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
  const setText = textSetter(text);
  const setName = textSetter(name);
  const setColour = colorSetter(swatch);
  return {
    root,
    update(shown, isPlayer, kits) {
      on(shown !== null);
      if (!shown) return;
      setText(formatTag(shown.seconds, isPlayer));
      setName(shown.name);
      setColour(kits[shown.kit] ?? '');
    },
  };
}
