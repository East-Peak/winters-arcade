import { describe, expect, it } from 'vitest';
import { courseDefinition, finishLine, firstOccurrence, loadTrack } from '../track';
import { createRace } from './race';
import { markAt, ROSTER, rosterFor } from './roster';

const slice = courseDefinition('slice');

describe('the roster in course terms', () => {
  it('resolves, on the slice, to the attack points the game has always had', () => {
    expect(rosterFor(slice, ROSTER).map((r) => [r.id, r.attacksAt])).toEqual([
      ['you', []],
      ['diesel', [1850]],
      ['feather', [640, 1010, 1855]],
      ['metronome', [830, 1845]],
      ['limpet', [1060, 1820, 1850, 1875]],
      ['rookie', [420, 700, 1860]],
    ]);
  });

  it('places every attack against the KOM or the line, so it moves with them', () => {
    const longer = {
      ...slice,
      pieces: slice.pieces.map((p) =>
        p.kind === 'kom' || p.kind === 'finish' ? { ...p, at: p.at + 1000 } : p,
      ),
    };
    const moved = rosterFor(longer, ROSTER);
    rosterFor(slice, ROSTER).forEach((rider, i) => {
      rider.attacksAt.forEach((at, k) => {
        expect(moved[i]!.attacksAt[k]).toBe(at + 1000);
      });
    });
    expect(firstOccurrence(longer, 'kom').at).toBe(2100);
    expect(finishLine(longer).at).toBe(2985);
  });

  it('places a climb attack against the earliest KOM by position, whatever order they are listed in', () => {
    const koms = slice.pieces.filter((p) => p.kind === 'kom');
    const late = { ...koms[0]!, id: 'later', at: 1700 };
    const listedBackwards = {
      ...slice,
      pieces: [late, ...slice.pieces],
    };
    expect(rosterFor(listedBackwards, ROSTER).map((r) => r.attacksAt)).toEqual(
      rosterFor(slice, ROSTER).map((r) => r.attacksAt),
    );
  });

  it('on a course with no KOM drops the climb attacks, keeps the sprint, and builds a race', () => {
    const flat = { ...slice, pieces: slice.pieces.filter((p) => p.kind !== 'kom') };
    const riders = rosterFor(flat, ROSTER);
    expect(riders.map((r) => [r.id, r.attacksAt])).toEqual([
      ['you', []],
      ['diesel', [1850]],
      ['feather', [1855]],
      ['metronome', [1845]],
      ['limpet', [1820, 1850, 1875]],
      ['rookie', [1860]],
    ]);
    expect(() => createRace({ ...loadTrack('slice'), course: flat })).not.toThrow();
  });

  it('keeps one attack mark per attack point', () => {
    for (const plan of ROSTER) expect(plan.attackFrom).toHaveLength(plan.attackBy.length);
  });
});

describe('the roster on a race of several laps', () => {
  const one = courseDefinition('winters');
  const three = courseDefinition('winters', 3);

  it('places every scripted attack on the last lap: the climb that decides the race is the last one', () => {
    expect(markAt(one, 'kom')).toBe(3400);
    expect(markAt(three, 'kom')).toBe(2 * 6000 + 3400);
    expect(markAt(three, 'line')).toBe(2 * 6000 + 5540);
    const single = rosterFor(one, ROSTER);
    rosterFor(three, ROSTER).forEach((rider, i) => {
      expect(rider.attacksAt).toEqual(single[i]!.attacksAt.map((at) => at + 12000));
    });
  });
});
