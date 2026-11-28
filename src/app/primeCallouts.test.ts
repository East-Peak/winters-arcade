import { describe, expect, it } from 'vitest';
import { createRace } from '../game/race';
import type { Race, RaceEvent } from '../game/types';
import { firstOccurrence, loadTrack } from '../track';
import { primeAheadPopup, primePopup, POPUPS } from '../ui/copy';
import { advance, idle, offer } from './director';
import { createRaceReactions } from './raceEffects';

const track = loadTrack('winters');
const prime = firstOccurrence(track.course, 'prime');
const base = createRace(track);

/** A race with the player (and optionally rider `other`) at given places. */
function raceAt(player: number, other?: { index: number; s: number }): Race {
  return {
    ...base,
    time: 5,
    riders: base.riders.map((r, i) =>
      i === 0 ? { ...r, s: player } : other && i === other.index ? { ...r, s: other.s } : r,
    ),
  };
}

const ahead: RaceEvent = { type: 'primeAhead', occurrence: prime.occurrence };
const won = (rider: number, boost = true): RaceEvent => ({
  type: 'prime',
  rider,
  boost,
  occurrence: prime.occurrence,
});

describe('the prime bell', () => {
  it('says how far the line is for the player: PRIME IN 300 m when the player leads', () => {
    const reaction = createRaceReactions(track).react(ahead, raceAt(prime.at - 300));
    expect(reaction.effects).toEqual([]);
    expect(reaction.popups).toMatchObject([{ key: 'primeAhead', text: 'PRIME IN 300 m' }]);
    expect(reaction.popups[0]?.rider).toBeUndefined();
    expect(POPUPS.primeAhead).toBe('PRIME IN');
  });

  it('is honest to the nearest 10 m for a player behind the front', () => {
    expect(primeAheadPopup(300)).toBe('PRIME IN 300 m');
    expect(primeAheadPopup(324)).toBe('PRIME IN 320 m');
    expect(primeAheadPopup(386)).toBe('PRIME IN 390 m');
    const reaction = createRaceReactions(track).react(ahead, raceAt(prime.at - 340));
    expect(reaction.popups[0]?.text).toBe('PRIME IN 340 m');
  });
});

describe('a prime won', () => {
  const fx = () => createRaceReactions(track);

  it('by the player: a reward with a sound, and it only promises a boost when one came', () => {
    const r = fx().react(won(0), raceAt(prime.at + 1));
    expect(r.effects).toMatchObject([{ kind: 'sound', name: 'grab' }]);
    expect(r.popups).toMatchObject([
      { key: 'prime', rider: 0, text: primePopup(true), tone: 'good' },
    ]);
    expect(primePopup(true)).toBe('PRIME! +1 boost');
    expect(fx().react(won(0, false), raceAt(prime.at + 1)).popups).toMatchObject([
      { text: 'PRIME!' },
    ]);
  });

  it('by a rider the player can see: a small note naming them, in their own colors', () => {
    const near = fx().react(won(3), raceAt(prime.at - 20, { index: 3, s: prime.at + 1 }));
    expect(near.effects).toEqual([]);
    expect(near.popups).toMatchObject([
      { key: 'prime', rider: 3, text: `PRIME: ${base.riders[3]?.profile.name}`, tone: 'cool' },
    ]);
  });

  it('by a rider out of sight: nothing', () => {
    const far = fx().react(won(3), raceAt(prime.at - 500, { index: 3, s: prime.at + 1 }));
    expect(far).toEqual({ effects: [], popups: [] });
  });
});

describe('through the director', () => {
  it("the player's win is a BIG reward; another rider's is a toast; the bell is a toast", () => {
    const player = createRaceReactions(track).react(won(0), raceAt(prime.at + 1)).popups[0]!;
    const other = createRaceReactions(track).react(
      won(3),
      raceAt(prime.at - 20, { index: 3, s: prime.at + 1 }),
    ).popups[0]!;
    const bell = createRaceReactions(track).react(ahead, raceAt(prime.at - 300)).popups[0]!;
    const sizeOf = (p: Parameters<typeof offer>[1]) =>
      advance(offer(idle, p, 0).state, 0).show[0]?.size;
    expect(sizeOf(player)).toBe('big');
    expect(sizeOf(other)).toBe('toast');
    expect(sizeOf(bell)).toBe('toast');
  });
});
