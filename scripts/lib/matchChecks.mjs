// Public wording assertions, independent of the product copy module.
export const MATCH_ACTION = 'BURN A MATCH';
export const MATCH_POPUP = /^Burning (a match|two matches|three matches)( · lasts 1\.5x)?$/;
export const DOUBLE_MATCH_POPUP = /^Burning two matches( · lasts 1\.5x)?$/;

export function roadHeadlineValid(text, landmark) {
  if (/^(ATTACK ZONE \d+ m|BURN A MATCH LASTS 1\.5x|PRIME IN \d+ m)$/.test(text)) return true;
  return /^(KOM|FINISH) IN \d+ m$/.test(text) && (landmark === null || text.startsWith(landmark));
}
