import { describe, expect, it, vi } from 'vitest';
import { createRace } from '../game/race';
import type { Race, Rider } from '../game/types';
import { firstOccurrence, loadTrack } from '../track';
import { createHudPainter } from './hudPaint';

describe('what the strip is handed on winters', () => {
  const winters = loadTrack('winters');
  const start = createRace(winters);
  const prime = firstOccurrence(winters.course, 'prime');
  const place = (player: number, lead = player, won: Race['primesWon'] = []): Race => ({
    ...start,
    primesWon: won,
    riders: start.riders.map((r, i) =>
      i === 0 ? ({ ...r, s: player } as Rider) : i === 1 ? ({ ...r, s: lead } as Rider) : r,
    ),
  });

  function rig() {
    const readouts = { update: vi.fn(), showClimbCard: vi.fn() };
    const painter = createHudPainter({
      track: winters,
      hud: { update: vi.fn() },
      touch: { setAction: vi.fn() },
      readouts,
      audio: { setTerrain: vi.fn(), setSection: vi.fn() },
      now: () => 0,
    });
    const paint = (race: Race) =>
      painter.paint({ race, screen: 'racing', easing: false, canArgue: false });
    const last = () => readouts.update.mock.calls.at(-1)?.[0];
    return { paint, last };
  }

  it('the pads and the set primes, the same list every frame', () => {
    const { paint, last } = rig();
    paint(place(100));
    const marks = last().marks;
    expect(marks.filter((m: { kind: string }) => m.kind === 'pad')).toHaveLength(3);
    expect(marks.filter((m: { kind: string }) => m.kind === 'prime')).toHaveLength(2);
    paint(place(120));
    expect(last().marks).toBe(marks);
  });

  it('no prime call until the leading rider is 300 m out; then the player’s own distance', () => {
    const { paint, last } = rig();
    paint(place(prime.at - 340, prime.at - 301));
    expect(last().primeCall).toBeNull();
    paint(place(prime.at - 340, prime.at - 300));
    expect(last().primeCall).toEqual({ id: prime.occurrence, metres: 340 });
  });

  it('the call clears when the prime is won, and at the line', () => {
    const { paint, last } = rig();
    paint(place(prime.at - 100, prime.at + 5, [{ occurrence: prime.occurrence, rider: 1 }]));
    expect(last().primeCall).toBeNull();
    paint(place(prime.at + 1, prime.at + 5));
    expect(last().primeCall).toBeNull();
  });

  it('the boosts the player carries, for the pad word', () => {
    const { paint, last } = rig();
    const race = place(100);
    paint(race);
    expect(last().boosts).toBe((race.riders[0] as Rider).effort.matches);
  });
});
