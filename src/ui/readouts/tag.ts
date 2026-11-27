/** The situation tag in the you panel: where you are in the race, in a word or three. */
import type { Situation } from '../../game/situation';

export type TagSituation = Pick<Situation, 'groups' | 'ahead' | 'offTheBack' | 'away'>;
export type StateKey = 'back' | 'away' | 'front' | 'solo' | 'bunch';

/**
 * Off the back beats away beats off the front beats solo beats the bunch. OFF THE FRONT is
 * display only: you lead, alone in your group, and not yet clear enough to be AWAY.
 */
export function stateKey(s: TagSituation): StateKey {
  if (s.offTheBack) return 'back';
  if (s.away) return 'away';
  const mine = s.groups.find((g) => g.hasPlayer);
  if (mine && mine.size > 1) return 'bunch';
  if (mine && s.ahead === null && s.groups.length > 1) return 'front';
  return 'solo';
}

const VIEWS: Readonly<Record<StateKey, { text: string; tone: '' | 'hot' | 'gold' }>> = {
  back: { text: 'OFF THE BACK', tone: 'hot' },
  away: { text: 'AWAY', tone: 'gold' },
  front: { text: 'OFF THE FRONT', tone: 'hot' },
  solo: { text: 'SOLO', tone: '' },
  bunch: { text: 'IN THE BUNCH', tone: '' },
};

export function stateView(key: StateKey): { text: string; tone: '' | 'hot' | 'gold' } {
  return VIEWS[key];
}

/** "CHASE +18%" while the catch-up help is on; nothing when there is none. */
export function chaseText(chase: number): string {
  const pct = Math.round((chase - 1) * 100);
  return Number.isFinite(pct) && pct >= 1 ? `CHASE +${pct}%` : '';
}
