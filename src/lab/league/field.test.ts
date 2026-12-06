import { describe, expect, it } from 'vitest';
import { DEFAULT_FIELD } from '../../game/field';
import { rosterFor, ROSTER } from '../../game/roster';
import { courseTrack, playRace } from '../play';
import { fieldOf, lapsOf } from './field';

const track = courseTrack('slice');
const shipped = rosterFor(track.course, ROSTER);

describe('the field at a chosen size', () => {
  it('is the shipped roster when no size, or its own size, is asked for', () => {
    expect(fieldOf(shipped, undefined)).toBe(shipped);
    expect(fieldOf(shipped, shipped.length)).toBe(shipped);
  });

  it('keeps the player and the first riders when it shrinks', () => {
    const four = fieldOf(shipped, 4);
    expect(four.map((r) => r.id)).toEqual(shipped.slice(0, 4).map((r) => r.id));
    // The grid closes up: slots are 0…3, in the order the riders stood.
    expect([...four.map((r) => r.slot)].sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
  });

  it('grows by riding the computer riders again under new ids, at the back of the grid', () => {
    const twelve = fieldOf(shipped, 12);
    expect(twelve).toHaveLength(12);
    expect(new Set(twelve.map((r) => r.id)).size).toBe(12);
    expect(twelve.slice(0, 6)).toEqual(shipped);
    expect(twelve[6]).toMatchObject({ id: `${shipped[1]!.id}-2`, strength: shipped[1]!.strength });
    expect(twelve.filter((r) => r.id.startsWith('you'))).toHaveLength(1);
    expect([...twelve.map((r) => r.slot)].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 12 }, (_, i) => i),
    );
  });

  it('refuses a field with nobody to race', () => {
    expect(() => fieldOf(shipped, 1)).toThrow(/at least 2/);
    expect(() => fieldOf(shipped, 2.5)).toThrow(/whole number/);
  });
});

describe('the course at a chosen number of laps', () => {
  it('is the same track when no count, or its own, is asked for', () => {
    expect(lapsOf(track, undefined)).toBe(track);
    expect(lapsOf(track, track.course.laps)).toBe(track);
  });

  it('says so, loudly, when the course cannot be ridden round again', () => {
    // The slice is a stretch of road, not a loop. The day a course closes this is where it rides.
    expect(() => lapsOf(track, 2)).toThrow(/closed loop/);
  });
});

describe('a lab race with a field size', () => {
  it('classifies every rider of a field of twelve, and of four', () => {
    for (const field of [4, 12]) {
      const r = playRace({ seed: 11, persona: 'honest', field });
      expect(r.ids).toHaveLength(field);
      expect(r.places).toHaveLength(field);
      expect(r.timedOut).toBe(false);
    }
  }, 60_000);

  it('rides the shipped field when no size is given', () => {
    const plain = playRace({ seed: 11, persona: 'honest' });
    expect(playRace({ seed: 11, persona: 'honest', field: DEFAULT_FIELD })).toEqual(plain);
  }, 60_000);
});
