import { describe, expect, it } from 'vitest';
import { courseDefinition, finishLine, firstOccurrence } from '../track';
import { ROSTER, rosterFor } from './roster';

const slice = courseDefinition('slice');

describe('the roster in course terms', () => {
  it('resolves, on the slice, to the attack points the game has always had', () => {
    expect(rosterFor(slice).map((r) => [r.id, r.attacksAt])).toEqual([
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
    const moved = rosterFor(longer);
    rosterFor(slice).forEach((rider, i) => {
      rider.attacksAt.forEach((at, k) => {
        expect(moved[i]!.attacksAt[k]).toBe(at + 1000);
      });
    });
    expect(firstOccurrence(longer, 'kom').at).toBe(2100);
    expect(finishLine(longer).at).toBe(2985);
  });

  it('keeps one attack mark per attack point', () => {
    for (const plan of ROSTER) expect(plan.attackFrom).toHaveLength(plan.attackBy.length);
  });
});
