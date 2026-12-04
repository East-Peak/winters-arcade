import { ARGUMENTS, COPY, REF_YELL_REPEAT, REF_YELLS } from './copy';
import { el } from './dom';

export interface RefBubble {
  readonly root: HTMLElement;
  /** The moto pulls alongside: the ref yells. `bust` counts from 1; `repeat`: a third close call in a minute. */
  yell(bust: number, repeat?: boolean): void;
  /** Tap-to-argue: your excuse, and the ref's answer. Does nothing if already argued. */
  argue(): boolean;
  /** The player's race is over: the ref's last line stays, the argument goes. */
  settle(): void;
  hide(): void;
  readonly canArgue: boolean;
}

/** The busted scene's dialogue: one yell, one optional excuse, and it never changes the penalty. */
export function createRefBubble(onArgue: () => void): RefBubble {
  const who = el('small', '', 'Chief referee');
  const excuse = el('em');
  const line = el('span');
  const argueButton = el('button', 'btn ghost', COPY.argue);
  argueButton.type = 'button';
  const root = el('div', 'bubble', who, excuse, line, argueButton);
  root.hidden = true;
  let bust = 0;
  let argued = true;

  const api: RefBubble = {
    root,
    yell(n, repeat = false) {
      bust = n;
      argued = false;
      excuse.textContent = '';
      line.textContent = repeat
        ? REF_YELL_REPEAT
        : (REF_YELLS[Math.min(n, REF_YELLS.length) - 1] ?? '');
      argueButton.hidden = false;
      root.hidden = false;
    },
    argue() {
      if (argued || root.hidden) return false;
      argued = true;
      const gag = ARGUMENTS[(bust - 1) % ARGUMENTS.length];
      excuse.textContent = gag ? `You: ${gag.you}` : '';
      line.textContent = gag?.ref ?? '';
      argueButton.hidden = true;
      return true;
    },
    settle() {
      argued = true;
      argueButton.hidden = true;
    },
    hide() {
      root.hidden = true;
      argued = true;
    },
    get canArgue() {
      return !argued && !root.hidden;
    },
  };
  argueButton.addEventListener('click', () => {
    if (api.argue()) onArgue();
  });
  return api;
}
