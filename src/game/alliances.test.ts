import { describe, expect, it } from 'vitest';
import { KITS } from '../render/palette';
import { courseDefinition } from '../track/courses';
import { ROSTER, rosterFor } from './roster';

const ally = (id: string): string | undefined => ROSTER.find((r) => r.id === id)?.ally;

describe('alliances (B4)', () => {
  it('are three pairs: the player with the Metronome, the Diesel with the Limpet, the Featherweight with the Rookie', () => {
    expect(ally('you')).toBeDefined();
    expect(ally('you')).toBe(ally('metronome'));
    expect(ally('diesel')).toBeDefined();
    expect(ally('diesel')).toBe(ally('limpet'));
    expect(ally('feather')).toBeDefined();
    expect(ally('feather')).toBe(ally('rookie'));
    const names = new Set(ROSTER.map((r) => r.ally));
    expect(names.size).toBe(3);
  });

  it('go with the roster on the full lap and are not there on the slice', () => {
    expect(rosterFor(courseDefinition('winters'), ROSTER).map((r) => r.ally)).toEqual(
      ROSTER.map((r) => r.ally),
    );
    for (const rider of rosterFor(courseDefinition('slice'), ROSTER)) {
      expect('ally' in rider, rider.id).toBe(false);
    }
  });
});

describe('kit colors', () => {
  const jersey = (i: number): number => (KITS[i] as (typeof KITS)[number]).jersey;
  const trim = (i: number): string => {
    const kit = KITS[i] as (typeof KITS)[number];
    return `${kit.shorts}/${kit.helmet}`;
  };

  it('are one jersey color for each alliance, and a different one for each other alliance', () => {
    ROSTER.forEach((a, i) => {
      ROSTER.forEach((b, j) => {
        if (i === j) return;
        expect(jersey(i) === jersey(j), `${a.id} and ${b.id}`).toBe(a.ally === b.ally);
      });
    });
  });

  it('keep two allies tellable apart by their trim (shorts and helmet), whoever they are', () => {
    ROSTER.forEach((a, i) => {
      ROSTER.forEach((b, j) => {
        if (i >= j || a.ally !== b.ally) return;
        expect(trim(i), `${a.id} and ${b.id}`).not.toBe(trim(j));
        const kit = (n: number) => KITS[n] as (typeof KITS)[number];
        expect(kit(i).helmet === kit(j).helmet && kit(i).shorts === kit(j).shorts).toBe(false);
        // the race panel shows the helmet alone as the trim
        expect(kit(i).helmet, `${a.id} and ${b.id} helmets`).not.toBe(kit(j).helmet);
      });
    });
  });

  it('give nobody else the same trim as their ally’s pair (six riders, six looks)', () => {
    expect(new Set(ROSTER.map((_, i) => trim(i))).size).toBe(ROSTER.length);
  });
});
