import { FEATURED_RACE_ID, type Race } from './calendar';

export type Requirement = 'finish' | 'win';
export interface UnlockHint {
  readonly raceId: string;
  readonly requirement: Requirement;
}
export interface UnlockRules {
  readonly alwaysOpen: readonly string[];
  /** All requirements for a race must be satisfied. An unlisted race is open. */
  readonly rules: readonly { readonly raceId: string; readonly requires: UnlockHint }[];
}
export type PlayerProgress = Readonly<Partial<Record<string, Requirement>>>;
export type RaceState = 'playable' | 'locked' | 'coming';

export const placeholderRules: UnlockRules = {
  alwaysOpen: [FEATURED_RACE_ID, 'early-birds'],
  rules: [],
};

function unmet(race: Race, progress: PlayerProgress, rules: UnlockRules): UnlockHint | null {
  if (rules.alwaysOpen.includes(race.id)) return null;
  return (
    rules.rules.find((rule) => {
      if (rule.raceId !== race.id) return false;
      const result = Object.hasOwn(progress, rule.requires.raceId)
        ? progress[rule.requires.raceId]
        : undefined;
      return result !== 'win' && !(result === 'finish' && rule.requires.requirement === 'finish');
    })?.requires ?? null
  );
}

export function raceState(
  race: Race,
  progress: PlayerProgress = {},
  rules: UnlockRules = placeholderRules,
): RaceState {
  if (race.id === 'early-birds' && race.group === 'tutorial') return 'playable';
  if (race.courseId === null) return 'coming';
  return unmet(race, progress, rules) ? 'locked' : 'playable';
}

/** The first unmet requirement, in rule order; wording belongs to the caller. */
export function raceBanner(
  race: Race,
  progress: PlayerProgress = {},
  rules: UnlockRules = placeholderRules,
): {
  key: 'LOCKED' | 'COURSE COMING' | null;
  hint: UnlockHint | null;
} {
  const state = raceState(race, progress, rules);
  return {
    key: state === 'coming' ? 'COURSE COMING' : state === 'locked' ? 'LOCKED' : null,
    hint: state === 'locked' ? unmet(race, progress, rules) : null,
  };
}
