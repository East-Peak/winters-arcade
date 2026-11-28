import { describe, expect, it } from 'vitest';
import { createRace } from '../game/race';
import type { Race, RaceEvent } from '../game/types';
import { firstOccurrence, loadTrack } from '../track';
import { primePopup } from '../ui/copy';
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
  it("is the course strip's to say: no pop-up and no effect over the road", () => {
    for (const player of [prime.at - 300, prime.at - 340]) {
      const reaction = createRaceReactions(track).react(ahead, raceAt(player));
      expect(reaction).toEqual({ effects: [], popups: [] });
    }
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

  it('by another rider: their name wherever they are on the road, a full rack included', () => {
    // Near, a long way up the road, and far beyond sight; with a boost paid and with none.
    for (const player of [prime.at - 20, prime.at - 101, prime.at - 500]) {
      for (const boost of [true, false]) {
        const r = fx().react(won(3, boost), raceAt(player, { index: 3, s: prime.at + 1 }));
        expect(r.effects).toEqual([]);
        expect(r.popups, `player at ${player}`).toMatchObject([
          { key: 'prime', rider: 3, text: `PRIME: ${base.riders[3]?.profile.name}`, tone: 'cool' },
        ]);
      }
    }
  });
});

describe('through the director', () => {
  it("the player's win and another rider's, wherever they are, are both a BIG banner", () => {
    const player = createRaceReactions(track).react(won(0), raceAt(prime.at + 1)).popups[0]!;
    const other = createRaceReactions(track).react(
      won(3),
      raceAt(prime.at - 500, { index: 3, s: prime.at + 1 }),
    ).popups[0]!;
    const sizeOf = (p: Parameters<typeof offer>[1]) =>
      advance(offer(idle, p, 0).state, 0).show[0]?.size;
    expect(sizeOf(player)).toBe('big');
    expect(sizeOf(other)).toBe('big');
  });
});
