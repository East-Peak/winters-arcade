import { describe, expect, it } from 'vitest';
import { calendar, FEATURED_RACE_ID } from './calendar';
import { raceState, raceBanner, placeholderRules, type UnlockRules } from './state';

const winters = calendar.find((r) => r.id === FEATURED_RACE_ID)!;
const berkeley = calendar.find((r) => r.courseId === 'berkeley')!;
const tutorial = calendar.find((r) => r.group === 'tutorial')!;
export const exampleRules: UnlockRules = {
  alwaysOpen: [FEATURED_RACE_ID, 'early-birds'],
  rules: [{ raceId: berkeley.id, requires: { raceId: winters.id, requirement: 'win' } }],
};
describe('race availability', () => {
  it('leaves every shipped course open in the placeholder campaign', () => {
    expect(calendar.filter((r) => raceState(r) === 'locked')).toEqual([]);
    expect(raceState(winters)).toBe('playable');
    expect(raceState(berkeley)).toBe('playable');
    expect(placeholderRules.alwaysOpen).toContain(tutorial.id);
    expect(raceState(tutorial)).toBe('coming');
    expect(raceBanner(tutorial)).toEqual({ key: 'COURSE COMING', hint: null });
    expect(raceBanner(winters)).toEqual({ key: null, hint: null });
  });
  it('requires a win, not merely a finish, and returns structured hints', () => {
    expect(raceState(berkeley, { [winters.id]: 'finish' }, exampleRules)).toBe('locked');
    expect(raceBanner(berkeley, {}, exampleRules)).toEqual({
      key: 'LOCKED',
      hint: { raceId: winters.id, requirement: 'win' },
    });
    expect(raceState(berkeley, { [winters.id]: 'win' }, exampleRules)).toBe('playable');
  });
  it('a win satisfies a finish rule; always-open overrides rules', () => {
    const rules: UnlockRules = {
      alwaysOpen: [winters.id],
      rules: [
        { raceId: berkeley.id, requires: { raceId: winters.id, requirement: 'finish' } },
        { raceId: winters.id, requires: { raceId: berkeley.id, requirement: 'win' } },
      ],
    };
    expect(raceState(berkeley, { [winters.id]: 'win' }, rules)).toBe('playable');
    expect(raceState(winters, {}, rules)).toBe('playable');
    expect(raceState(berkeley, {}, rules)).toBe('locked');
  });
});
