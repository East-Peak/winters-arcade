import { describe, expect, it } from 'vitest';
import { fieldRace, studyField } from './fieldStudy';

describe('a race with a bigger field (headless)', () => {
  it.each([12, 20])('is ridden to the line by all %i riders, on the short course', (field) => {
    const race = fieldRace({ course: 'slice', field, seed: 1, persona: 'competent' });
    expect(race.phase).toBe('finished');
    expect(race.table).toHaveLength(field);
    expect(race.table.map((r) => r.place)).toEqual(Array.from({ length: field }, (_, i) => i + 1));
    expect(race.table.every((r) => r.totalTime !== null && Number.isFinite(r.totalTime))).toBe(
      true,
    );
    expect(race.samples.length).toBeGreaterThan(30);
    for (const sample of race.samples) {
      expect(sample.bunch).toBeGreaterThanOrEqual(1);
      expect(sample.bunch).toBeLessThanOrEqual(field);
      expect(sample.groups).toBeGreaterThanOrEqual(1);
    }
  });

  it('is the same race for the same seed', () => {
    const a = fieldRace({ course: 'slice', field: 12, seed: 3, persona: 'casual' });
    const b = fieldRace({ course: 'slice', field: 12, seed: 3, persona: 'casual' });
    expect(a.table).toEqual(b.table);
  });

  it('sums races up: the bunch, the gaps, where the player came', () => {
    const study = studyField({ course: 'slice', field: 12, seeds: [1, 2], persona: 'competent' });
    expect(study.races).toBe(2);
    expect(study.finished).toBe(2);
    expect(study.meanBunch).toBeGreaterThan(1);
    expect(study.meanBunch).toBeLessThanOrEqual(12);
    expect(study.meanPlayerPlace).toBeGreaterThanOrEqual(1);
    expect(study.meanPlayerPlace).toBeLessThanOrEqual(12);
    expect(study.meanSpreadSeconds).toBeGreaterThanOrEqual(0);
  });
});
