import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { courseTrack } from '../lab/play';
import { FIXTURES, WINTERS_FIXTURES } from './fixtures';
import { startingRace } from './run';

const ALL = [...FIXTURES, ...WINTERS_FIXTURES];

/** Two riders in one bump box (closer than the bump length along the road and the bump width across it). */
function overlaps(fixtureId: string): string[] {
  const fixture = ALL.find((f) => f.id === fixtureId)!;
  const { riders } = startingRace(fixture, courseTrack(fixture.course));
  const found: string[] = [];
  for (let i = 0; i < riders.length; i++) {
    for (let j = i + 1; j < riders.length; j++) {
      const a = riders[i]!;
      const b = riders[j]!;
      if (Math.abs(a.s - b.s) < GAME.bump.length && Math.abs(a.d - b.d) < GAME.bump.width) {
        found.push(`riders ${i} (s ${a.s}, d ${a.d}) and ${j} (s ${b.s}, d ${b.d})`);
      }
    }
  }
  return found;
}

describe('a golden starts from a possible state', () => {
  it.each(ALL.map((f) => f.id))('%s: no two riders start inside one bump box', (id) => {
    expect(overlaps(id)).toEqual([]);
  });
});
