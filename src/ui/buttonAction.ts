import type { ContextAction } from '../game/types';

/** What the HUD's one button shows: nothing at all once the player's race is over. */
export function buttonAction(
  mode: 'title' | 'racing' | 'over',
  canArgue: boolean,
  action: ContextAction,
): ContextAction | 'argue' {
  if (mode !== 'racing') return 'none';
  return canArgue ? 'argue' : action;
}
