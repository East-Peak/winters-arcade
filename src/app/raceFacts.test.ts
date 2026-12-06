import { describe, expect, it } from 'vitest';
import { createRace } from '../game/race';
import type { Race, Rider } from '../game/types';
import { loadTrack } from '../track';
import { raceFacts } from './raceFacts';

const base = createRace(loadTrack('slice'));

/** The race with each rider put at the given distance and speed (the player first). */
function placed(spots: [number, number][], busts = 0): Race {
  const riders = base.riders.slice(0, spots.length).map((r, i): Rider => {
    const [s, v] = spots[i] as [number, number];
    return i === 0 ? { ...r, s, v, penalty: { ...r.penalty, busts } } : { ...r, s, v };
  });
  return { ...base, riders, time: 10 };
}

const DT = 1 / 60;

describe('raceFacts', () => {
  it('reads the player distance, field size, busts and tick', () => {
    const facts = raceFacts(
      placed(
        [
          [500, 10],
          [400, 10],
        ],
        2,
      ),
      'slice',
      42,
      DT,
    );
    expect(facts).toMatchObject({
      course: 'slice',
      seed: 42,
      tick: 600,
      distanceM: 500,
      fieldSize: 2,
      busts: 2,
    });
  });

  it('counts the riders ahead for the place', () => {
    const third = placed([
      [500, 10],
      [600, 10],
      [700, 10],
    ]);
    expect(raceFacts(third, 'slice', 1, DT)?.position).toBe(3);
    const first = placed([
      [800, 10],
      [600, 10],
    ]);
    expect(raceFacts(first, 'slice', 1, DT)?.position).toBe(1);
  });

  it('gives the gaps in seconds at the player speed, to the nearest rider each side', () => {
    const facts = raceFacts(
      placed([
        [500, 10],
        [520, 9],
        [450, 9],
        [600, 9],
      ]),
      'slice',
      1,
      DT,
    );
    expect(facts?.gapAheadS).toBeCloseTo(2, 5);
    expect(facts?.gapBehindS).toBeCloseTo(5, 5);
  });

  it('leaves out a gap with nobody on that side', () => {
    const facts = raceFacts(
      placed([
        [500, 10],
        [520, 9],
      ]),
      'slice',
      1,
      DT,
    );
    expect(facts && 'gapBehindS' in facts).toBe(false);
  });

  it('leaves the gaps out when the player is at a standstill', () => {
    const facts = raceFacts(
      placed([
        [500, 0],
        [520, 9],
      ]),
      'slice',
      1,
      DT,
    );
    expect(facts && 'gapAheadS' in facts).toBe(false);
  });

  it('is nothing without a player rider', () => {
    expect(raceFacts({ ...base, riders: [] }, 'slice', 1, DT)).toBeUndefined();
  });
});
