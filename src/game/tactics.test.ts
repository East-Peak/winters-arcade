import { describe, expect, it } from 'vitest';
import { courseDefinition } from '../track/courses';
import { PLAYER_ID, ROSTER, rosterFor } from './roster';

describe('the tactics record', () => {
  const computer = ROSTER.filter((r) => r.id !== PLAYER_ID);

  it('is given to each computer rider and not to the player', () => {
    for (const rider of computer) expect(rider.tactics, rider.id).toBeDefined();
    expect(ROSTER.find((r) => r.id === PLAYER_ID)?.tactics).toBeUndefined();
  });

  it('is plain numbers and flags: it survives JSON unchanged and holds no code', () => {
    for (const { tactics } of computer) {
      expect(JSON.parse(JSON.stringify(tactics))).toEqual(tactics);
      for (const value of Object.values(tactics ?? {})) {
        expect(['number', 'boolean']).toContain(typeof value);
      }
    }
  });

  it('keeps every number in range: willingness 0 to 1, a pull of a few seconds, a Legs floor', () => {
    for (const { id, tactics } of computer) {
      const t = tactics as NonNullable<typeof tactics>;
      expect(t.willing, id).toBeGreaterThanOrEqual(0);
      expect(t.willing, id).toBeLessThanOrEqual(1);
      expect(t.care, id).toBeGreaterThan(1);
      expect(t.pull, id).toBeGreaterThanOrEqual(3);
      expect(t.pull, id).toBeLessThanOrEqual(20);
      expect(t.floor, id).toBeGreaterThan(0.1);
      expect(t.floor, id).toBeLessThan(0.9);
    }
  });

  it('is not all alike: the field has riders who work and riders who sit in', () => {
    const willing = computer.map((r) => r.tactics?.willing ?? 0);
    expect(Math.max(...willing) - Math.min(...willing)).toBeGreaterThan(0.3);
    const limpet = computer.find((r) => r.id === 'limpet')?.tactics;
    expect(limpet?.willing).toBeLessThan(0.3);
  });

  it('goes with the roster on the full lap and is not there on the slice', () => {
    expect(rosterFor(courseDefinition('winters'), ROSTER).map((r) => r.tactics)).toEqual(
      ROSTER.map((r) => r.tactics),
    );
    for (const rider of rosterFor(courseDefinition('slice'), ROSTER)) {
      expect('tactics' in rider, rider.id).toBe(false);
    }
  });
});
