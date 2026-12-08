import type { PlayOptions, DropPlace } from './play';
import type { AblationFlags } from './bots';
import type { IncidentKind } from './incidents';

export type ScenarioGroup = 'drop' | 'incident' | 'ablation';

export interface Scenario {
  readonly id: string;
  readonly group: ScenarioGroup;
  readonly label: string;
  /** Always the competent bot: the scenarios ask what happens to a sound rider. */
  readonly persona: 'competent';
  /** Play options for race `seed` — the same seed as the undisturbed competent race it is paired with. */
  options(seed: number): PlayOptions;
}

const DROP_SECONDS = [2, 4, 8] as const;
const DROP_PLACES: readonly {
  readonly key: string;
  readonly at: DropPlace;
  readonly label: string;
}[] = [
  { key: '500', at: { from: 'summit', by: -600 }, label: '500 m' },
  { key: 'summit', at: 'summit', label: 'the summit' },
  { key: 'kite', at: 'kite', label: 'the red kite' },
];

const drops: Scenario[] = DROP_PLACES.flatMap((place) =>
  DROP_SECONDS.map((seconds): Scenario => ({
    id: `drop-${seconds}-${place.key}`,
    group: 'drop',
    label: `dropped ${seconds} s at ${place.label}`,
    persona: 'competent',
    options: (seed) => ({ seed, persona: 'competent', drop: { seconds, at: place.at } }),
  })),
);

const incident = (id: string, kind: IncidentKind, label: string): Scenario => ({
  id,
  group: 'incident',
  label,
  persona: 'competent',
  options: (seed) => ({ seed, persona: 'competent', incident: kind }),
});

const ablation = (id: string, flags: AblationFlags, label: string): Scenario => ({
  id,
  group: 'ablation',
  label,
  persona: 'competent',
  options: (seed) => ({ seed, persona: 'competent', flags }),
});

/** The same bot, but the rule itself is switched off for the whole field (lab-only override). */
const ruleOverride = (
  id: string,
  rules: NonNullable<PlayOptions['rules']>,
  label: string,
): Scenario => ({
  id,
  group: 'ablation',
  label,
  persona: 'competent',
  options: (seed) => ({ seed, persona: 'competent', rules }),
});

export const SCENARIOS: readonly Scenario[] = [
  ...drops,
  incident('bust', 'bust', 'one bust on the descent'),
  incident('bale', 'bale', 'one hay bale hit'),
  ablation('ablate-draft', { noDraft: true }, 'no draft'),
  ablation('ablate-push', { noPush: true }, 'no push'),
  ablation('ablate-boost', { noBoost: true }, 'no boosts'),
  ablation('ablate-cups', { noCups: true }, 'avoiding cups (competent bot only)'),
  ablation('ablate-cut', { noCut: true }, 'no corner-cutting'),
  ruleOverride('ablate-draft-rule', { noDraft: true }, 'no draft (rule off for everyone)'),
];

export function scenarioById(id: string): Scenario {
  const found = SCENARIOS.find((s) => s.id === id);
  if (!found) throw new Error(`unknown scenario "${id}"`);
  return found;
}
