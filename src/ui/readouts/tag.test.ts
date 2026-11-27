import { describe, expect, it } from 'vitest';
import type { NeighbourGap, RaceGroup, SituationRider } from '../../game/situation';
import { chaseText, stateKey, stateView, type TagSituation } from './tag';

const rider = (kit: number): SituationRider => ({
  kit,
  isPlayer: kit === 0,
  effort: 'cruising',
  windUp: false,
});
const group = (kits: number[], gap: number): RaceGroup => ({
  riders: kits.map(rider),
  size: kits.length,
  hasPlayer: kits.includes(0),
  gap,
});
const next = (seconds: number): NeighbourGap => ({ seconds, size: 1, trend: 'steady' });
const sit = (over: Partial<TagSituation> = {}): TagSituation => ({
  groups: [group([1, 2, 0], 0)],
  ahead: null,
  offTheBack: false,
  away: false,
  ...over,
});

describe('stateKey', () => {
  it('is IN THE BUNCH with two or more in your group', () => {
    expect(stateKey(sit({ groups: [group([0, 1], 0)] }))).toBe('bunch');
    expect(stateKey(sit())).toBe('bunch');
  });

  it('is OFF THE FRONT when you lead and are alone in your group, with the next one close', () => {
    expect(stateKey(sit({ groups: [group([0], 0), group([1], -0.9)] }))).toBe('front');
  });

  it('is SOLO when alone between groups, or when nobody else is in the race', () => {
    const between = sit({
      groups: [group([1], 1), group([0], 0), group([2], -1)],
      ahead: next(1),
    });
    expect(stateKey(between)).toBe('solo');
    expect(stateKey(sit({ groups: [group([0], 0)] }))).toBe('solo');
  });

  it('is OFF THE BACK, then AWAY, ahead of every other state', () => {
    const back = sit({
      groups: [group([1], 3), group([0], 0)],
      ahead: next(3),
      offTheBack: true,
    });
    expect(stateKey(back)).toBe('back');
    const away = sit({ groups: [group([0], 0), group([1], -5)], away: true });
    expect(stateKey(away)).toBe('away');
    expect(stateKey({ ...away, offTheBack: true })).toBe('back');
  });

  it('survives a situation with no player group', () => {
    expect(stateKey(sit({ groups: [] }))).toBe('solo');
  });
});

describe('stateView', () => {
  it('words each state, with a tone for the ones that matter', () => {
    expect(stateView('bunch')).toEqual({ text: 'IN THE BUNCH', tone: '' });
    expect(stateView('solo')).toEqual({ text: 'SOLO', tone: '' });
    expect(stateView('front')).toEqual({ text: 'OFF THE FRONT', tone: 'hot' });
    expect(stateView('back')).toEqual({ text: 'OFF THE BACK', tone: 'hot' });
    expect(stateView('away')).toEqual({ text: 'AWAY', tone: 'gold' });
  });
});

describe('chaseText', () => {
  it('is the bonus as a whole percent over CHASE while there is one', () => {
    expect(chaseText(1.18)).toBe('CHASE +18%');
    expect(chaseText(1.3)).toBe('CHASE +30%');
  });
  it('is empty without a bonus or with junk', () => {
    for (const bad of [1, 1.004, 0.9, NaN]) expect(chaseText(bad)).toBe('');
  });
});
