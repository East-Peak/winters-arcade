import { describe, expect, it } from 'vitest';
import type { CourseId } from '../course';
import { COURSE_IDS } from '.';
import { allNames, clubSponsors, rosterFor } from './sponsors';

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
      'Letrigo',
      'Hummingbird Fuels',
      'Redwood Cycle House',
    ]);
  });

  it('has the club colors and the race for the backdrop, and a mark and credit line', () => {
    const brand = rosterFor('winters')!.brand!;
    expect(brand.event).toBe('Winters Road Race');
    expect(brand.credit).toBe('Presented by');
    expect(brand.mark).toBe('mark');
    expect(brand.palette).toEqual({
      deep: '#00210f',
      forest: '#034424',
      green: '#036a3b',
      cream: '#f5f0e6',
      pink: '#ff96d3',
      lemon: '#fbdf12',
    });
  });

  it('names the logo file of every sponsor and partner but RacelineIQ, which publishes none', () => {
    const roster = rosterFor('winters')!;
    const logos = roster.logos!;
    expect(logos['AchievePTC']).toBe('achieve-training-coaching');
    expect(logos['Reserve Wheels']).toBe('reserve');
    expect(logos['Letrigo']).toBe('letrigo');
    expect(Object.keys(logos)).toHaveLength(10);
    expect(logos['RacelineIQ']).toBeUndefined();
    // Only names the roster has.
    const names = new Set(allNames(roster));
    for (const name of Object.keys(logos)) expect(names.has(name)).toBe(true);
    expect(new Set(Object.values(logos)).size).toBe(10);
  });

  it('gives the Cantelow cut the roster of the full lap it is a piece of', () => {
    expect(rosterFor('slice')).toBe(rosterFor('winters'));
  });

  it('gives a course with no roster none, so it shows no boards', () => {
    expect(rosterFor('nowhere' as CourseId)).toBeNull();
  });

  it('gives every shipped course a roster', () => {
    for (const id of COURSE_IDS) expect(rosterFor(id), id).not.toBeNull();
  });

  it("credits Berkeley's race to the club that promotes it, and to nobody else", () => {
    const berkeley = rosterFor('berkeley')!;
    expect(berkeley.presenter).toBe('Berkeley Bicycle Club');
    expect(berkeley.sponsors).toEqual([]);
    expect(berkeley.partners).toEqual([]);
    expect(berkeley.logos).toBeUndefined();
    expect(berkeley.brand).toBeUndefined();
  });

  it("shares no name with the Winters club's roster", () => {
    const winters = new Set(allNames(rosterFor('winters')!));
    for (const name of allNames(rosterFor('berkeley')!)) expect(winters.has(name)).toBe(false);
  });

  it("names Dolce Vita Cycling's own sponsors apart from any course, as the Winters roster", () => {
    expect(clubSponsors()).toBe(rosterFor('winters'));
    expect(clubSponsors().presenter).toBe('Dolce Vita Cycling');
  });

  it('lists every name once, the presenter first, and no name outside the three tiers', () => {
    const names = allNames(rosterFor('winters')!);
    expect(names[0]).toBe('Dolce Vita Cycling');
    expect(names).toHaveLength(12);
    expect(new Set(names).size).toBe(names.length);
    expect(names.join('|')).not.toMatch(/Velo Promo/);
  });

  it('cannot be edited by whoever asks for it', () => {
    const roster = rosterFor('winters')!;
    expect(Object.isFrozen(roster)).toBe(true);
    expect(Object.isFrozen(roster.sponsors)).toBe(true);
    expect(Object.isFrozen(roster.partners)).toBe(true);
    expect(Object.isFrozen(roster.logos)).toBe(true);
    expect(Object.isFrozen(roster.brand?.palette)).toBe(true);
  });
});
