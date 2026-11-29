import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import type { Allocation, Role } from './allocation';
import type { MoveState } from './move';
import { NO_MOVE } from './move';
import { scene } from './testScene';
import { allyBlocksFor, tacticsLine } from './tacticsLine';
import type { Race } from './types';

const winters = loadTrack('winters');
const slice = loadTrack('slice');

const IDS = ['you', 'diesel', 'feather', 'metronome', 'limpet', 'rookie'];
const live = (ids: string[]): MoveState => ({
  tick: 5,
  move: { riders: ids, since: 2, gap: 4, trend: 0, streak: {} },
  ended: null,
});

/** A race on the full lap with a move made of `ids`, the jobs `roles` (by roster index) and holders on the front. */
function race(
  ids: string[],
  roles: Partial<Record<number, Role>> = {},
  holding: readonly number[] = [],
  track = winters,
): Race {
  const base = scene(
    IDS.map((_, i) => ({ s: 1000 - i * 5, d: 1.8, v: 20 })),
    [],
    track,
  );
  const allocation: Allocation = {
    tick: 5,
    roles: IDS.map((_, i) => roles[i] ?? 'ride'),
    since: IDS.map(() => 0),
    rest: IDS.map(() => 0),
    passed: IDS.map(() => 0),
    sitUp: -1,
    members: IDS.map((id) => ids.includes(id)),
  };
  return {
    ...base,
    move: live(ids),
    allocation,
    riders: base.riders.map((r, i) =>
      holding.includes(i) ? { ...r, brain: { intent: 'block', memory: { hold: 1 } } } : r,
    ),
  };
}

describe('the line under THE RACE while a move is live', () => {
  it('says nothing when there is no move', () => {
    expect(tacticsLine({ ...race(['diesel']), move: NO_MOVE })).toBeNull();
  });

  it('says nothing on a course without tactics', () => {
    expect(tacticsLine(race(['diesel'], { 2: 'chase' }, [], slice))).toBeNull();
  });

  it('BUNCH HESITATING while nobody is working', () => {
    expect(tacticsLine(race(['diesel']))).toEqual({ kind: 'hesitating', working: 0 });
  });

  it('CHASE ON, with how many are working: chasers and bridgers both count', () => {
    expect(tacticsLine(race(['diesel'], { 2: 'chase' }))).toEqual({ kind: 'chase', working: 1 });
    expect(tacticsLine(race(['diesel'], { 2: 'chase', 3: 'chase', 5: 'bridge' }))).toEqual({
      kind: 'chase',
      working: 3,
    });
  });

  it('BLOCKING when an ally of the move is on the front, over the chase', () => {
    expect(tacticsLine(race(['diesel'], { 2: 'chase', 4: 'block' }, [4]))).toEqual({
      kind: 'blocking',
      working: 1,
    });
  });

  it('a blocker still coming through to the front is not yet blocking: the chase shows', () => {
    expect(tacticsLine(race(['diesel'], { 2: 'chase', 4: 'block' }, []))).toEqual({
      kind: 'chase',
      working: 1,
    });
  });

  it('MOVE HAS GONE when every pair has a rider in it, whatever else is going on', () => {
    const gone = tacticsLine(race(['you', 'diesel', 'feather'], { 4: 'block' }, [4]));
    expect(gone).toEqual({ kind: 'gone', working: 0 });
  });

  it('is not gone while one pair has no rider in the move', () => {
    expect(tacticsLine(race(['diesel', 'feather']))?.kind).not.toBe('gone');
  });
});

describe('when the player’s ally blocks for the player', () => {
  it('names the Metronome once it holds the front while the player is in the move', () => {
    expect(allyBlocksFor(race(['you'], { 3: 'block' }, [3]))).toBe(3);
  });

  it('not while it is still coming through, not for another rider’s move, not for no move', () => {
    expect(allyBlocksFor(race(['you'], { 3: 'block' }, []))).toBeNull();
    expect(allyBlocksFor(race(['diesel'], { 4: 'block' }, [4]))).toBeNull();
    expect(allyBlocksFor({ ...race(['you'], { 3: 'block' }, [3]), move: NO_MOVE })).toBeNull();
  });

  it('not on a course without tactics', () => {
    expect(allyBlocksFor(race(['you'], { 3: 'block' }, [3], slice))).toBeNull();
  });
});
