import { describe, expect, it } from 'vitest';
import type { Allocation } from '../game/allocation';
import { GAME } from '../game/config';
import { scene } from '../game/testScene';
import type { Race } from '../game/types';
import { loadTrack } from '../track';
import { createMoveWatch } from './moveWatch';

/*
 * B4 review, ruling 27: what moves do in real play. The watch sees a race one step at a time and keeps the
 * moves' lives, the player's seconds in a move, and the seconds each status line would show.
 */
const track = loadTrack('winters');
const base = scene(
  [0, 1, 2, 3, 4, 5].map((i) => ({ s: 1000 + i, d: 1.8, v: 20 })),
  [],
  track,
);
const me = base.riders[0]!.profile.id;
const other = base.riders[3]!.profile.id;

const noWork: Allocation['roles'] = ['ride', 'ride', 'ride', 'ride', 'ride', 'ride'];
const chasing: Allocation['roles'] = ['ride', 'chase', 'ride', 'ride', 'ride', 'ride'];

function at(riders: string[] | null, roles = noWork, ended?: 'caught' | 'race'): Race {
  return {
    ...base,
    move: {
      tick: 0,
      move: riders ? { riders, since: 2, gap: 3, trend: 0, streak: {} } : null,
      ended: ended ? { how: ended, at: 0, riders: [] } : null,
    },
    allocation: { ...base.allocation, roles },
  };
}

describe('the move watch', () => {
  it('follows a move from the step it appears to the step it ends, and says how it ended', () => {
    const w = createMoveWatch();
    w.observe(at(null));
    for (let i = 0; i < 10; i++) w.observe(at([other]));
    w.observe(at(null, noWork, 'caught'));
    const s = w.finish();
    expect(s.moves).toHaveLength(1);
    expect(s.moves[0]).toMatchObject({ end: 'caught', withPlayer: false });
    expect(s.moves[0]!.seconds).toBeCloseTo(10 * GAME.dt, 9);
    expect(s.secondsInMove).toBe(0);
  });

  it('a move still live at the finish stayed away; one that ended as the race says so', () => {
    const w = createMoveWatch();
    w.observe(at([other]));
    expect(w.finish().moves[0]!.end).toBe('away');
    const v = createMoveWatch();
    v.observe(at([other]));
    v.observe(at(null, noWork, 'race'));
    expect(v.finish().moves[0]!.end).toBe('race');
  });

  it('two moves one after the other are two lives', () => {
    const w = createMoveWatch();
    w.observe(at([other]));
    w.observe(at(null, noWork, 'caught'));
    w.observe(at(null, noWork, 'caught'));
    w.observe(at([me]));
    expect(w.finish().moves.map((m) => m.end)).toEqual(['caught', 'away']);
  });

  it('counts the player’s own seconds in a move, and everyone who was ever in it', () => {
    const w = createMoveWatch();
    w.observe(at([other]));
    w.observe(at([other, me]));
    w.observe(at([other, me]));
    const s = w.finish();
    expect(s.secondsInMove).toBeCloseTo(2 * GAME.dt, 9);
    expect(s.moves[0]!.withPlayer).toBe(true);
    expect([...s.moves[0]!.riders].sort()).toEqual([me, other].sort());
  });

  it('counts seconds under each status line the panel would show, and none with no move', () => {
    const w = createMoveWatch();
    w.observe(at(null));
    w.observe(at([other], noWork));
    w.observe(at([other], chasing));
    w.observe(at([other], chasing));
    const s = w.finish();
    expect(s.lineSeconds.hesitating).toBeCloseTo(GAME.dt, 9);
    expect(s.lineSeconds.chase).toBeCloseTo(2 * GAME.dt, 9);
    expect(s.lineSeconds.blocking).toBe(0);
  });
});
