import { describe, expect, it } from 'vitest';
import type { CourseId } from '../course';
import { COURSE_IDS } from '.';
import { allNames, rosterFor } from './sponsors';

describe('the sponsor rosters', () => {
  it('names the Winters presenter, sponsors and partners, spelled exactly', () => {
    const roster = rosterFor('winters');
    expect(roster).not.toBeNull();
    expect(roster!.presenter).toBe('Dolce Vita Cycling');
    expect(roster!.sponsors).toEqual(['RacelineIQ', 'One Wealth Advisors', 'AchievePTC']);
    expect(roster!.partners).toEqual([
      'Pink Puffin Bicycles',
      'Reserve Wheels',
      'Cassette Fit Studio',
      'Clubhouse Velo',
      'Stromm Cycles',
    ]);
  });

  it('gives the Cantelow cut the roster of the full lap it is a piece of', () => {
    expect(rosterFor('slice')).toBe(rosterFor('winters'));
  });

  it('gives a course with no roster none, so it shows no boards', () => {
    expect(rosterFor('nowhere' as CourseId)).toBeNull();
  });

  it('covers every course the game ships', () => {
    for (const id of COURSE_IDS) expect(rosterFor(id)).not.toBeNull();
  });

  it('lists every name once, the presenter first, and no name outside the three tiers', () => {
    const names = allNames(rosterFor('winters')!);
    expect(names[0]).toBe('Dolce Vita Cycling');
    expect(names).toHaveLength(9);
    expect(new Set(names).size).toBe(names.length);
    expect(names.join('|')).not.toMatch(/Velo Promo/);
  });

  it('cannot be edited by whoever asks for it', () => {
    const roster = rosterFor('winters')!;
    expect(Object.isFrozen(roster)).toBe(true);
    expect(Object.isFrozen(roster.sponsors)).toBe(true);
    expect(Object.isFrozen(roster.partners)).toBe(true);
  });
});
