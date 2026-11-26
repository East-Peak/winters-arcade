import { describe, expect, it } from 'vitest';
import { SCENARIOS, scenarioById } from './scenarios';

describe('the scenario catalogue', () => {
  it('has unique ids and every one runs the competent bot', () => {
    const ids = SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(SCENARIOS.every((s) => s.persona === 'competent')).toBe(true);
  });

  it('covers 3 drop sizes at 3 places, two incidents, five ablations and the draft rule override', () => {
    expect(SCENARIOS.filter((s) => s.group === 'drop')).toHaveLength(9);
    expect(SCENARIOS.filter((s) => s.group === 'incident').map((s) => s.id)).toEqual([
      'bust',
      'bale',
    ]);
    expect(SCENARIOS.filter((s) => s.group === 'ablation').map((s) => s.id)).toEqual([
      'ablate-draft',
      'ablate-push',
      'ablate-boost',
      'ablate-cups',
      'ablate-cut',
      'ablate-draft-rule',
    ]);
  });

  it('builds play options from a scenario and a seed', () => {
    const opts = scenarioById('drop-4-summit').options(12);
    expect(opts).toMatchObject({
      seed: 12,
      persona: 'competent',
      drop: { seconds: 4, at: 'summit' },
    });
    expect(scenarioById('ablate-draft').options(1).flags).toEqual({ noDraft: true });
    expect(scenarioById('bust').options(1).incident).toBe('bust');
    expect(() => scenarioById('nope')).toThrow(/unknown scenario/i);
  });
});
