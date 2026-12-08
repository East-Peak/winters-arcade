import { DEFAULT_FIELD } from '../game/field';
import { SLICE_MARKS } from '../test/sliceMarks';
import { describe, expect, it } from 'vitest';
import { TUNING } from '../sim';
import { courseTrack, dropDistance, playRace } from './play';

describe('drop places', () => {
  const track = courseTrack('slice');
  it('are landmarks and offsets from them, resolved on the course', () => {
    expect(dropDistance('summit', track)).toBe(SLICE_MARKS.summit);
    expect(dropDistance('kite', track)).toBe(SLICE_MARKS.kite);
    expect(dropDistance({ from: 'summit', by: -600 }, track)).toBe(500);
    expect(dropDistance(1234, track)).toBe(1234);
  });
});

describe('a race that is not ridden to the line says so', () => {
  it('is ridden to the line on the slice, nothing projected, nothing timed out', () => {
    const r = playRace({ seed: 1, persona: 'competent' });
    expect(r.timedOut).toBe(false);
    expect(r.projected).toEqual([]);
  });

  it('flags the time cap, and every finish it left unridden', () => {
    const r = playRace({ seed: 1, persona: 'competent', capSeconds: 20 });
    expect(r.timedOut).toBe(true);
    expect([...r.projected].sort()).toEqual([...r.ids].sort());
  });
});

describe('playRace', () => {
  it('is deterministic: the same seed gives the identical record', () => {
    const a = playRace({ seed: 3, persona: 'competent' });
    const b = playRace({ seed: 3, persona: 'competent' });
    expect(a).toEqual(b);
    expect(playRace({ seed: 4, persona: 'competent' })).not.toEqual(a);
  });

  it('classifies every rider of the shipped field with penalties counted, winner first', () => {
    const r = playRace({ seed: 1, persona: 'competent' });
    expect(r.places).toHaveLength(DEFAULT_FIELD);
    expect(r.places.map((p) => p.place)).toEqual(
      Array.from({ length: DEFAULT_FIELD }, (_, i) => i + 1),
    );
    const times = r.places.map((p) => p.totalTime ?? Infinity);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(r.winnerId).toBe(r.places[0]!.id);
    expect(r.place).toBe(r.places.find((p) => p.id === 'you')!.place);
    expect(r.margin13).toBeCloseTo(times[2]! - times[0]!, 9);
  });

  it('sit-in gives no input and finishes well off the pace', () => {
    const r = playRace({ seed: 2, persona: 'sit-in' });
    expect(r.status).toBe('finished');
    expect(r.place).toBeGreaterThanOrEqual(5);
    expect(r.boosts[0]).toBe(0);
    expect(r.busts).toBe(0);
  });

  it('tallies the whole race: boosts, cups, lead changes, time in each state', () => {
    const r = playRace({ seed: 5, persona: 'competent' });
    expect(r.boosts).toHaveLength(DEFAULT_FIELD);
    expect(r.cups).toHaveLength(DEFAULT_FIELD);
    expect(r.leadChanges).toBeGreaterThanOrEqual(0);
    const seconds = r.secBunch + r.secSolo + r.secOff;
    expect(seconds).toBeGreaterThan(60);
    expect(seconds).toBeLessThan(140);
  });

  it('records are plain data: no timestamps, no NaN', () => {
    expect(JSON.stringify(playRace({ seed: 1, persona: 'casual' }))).not.toMatch(/Date|NaN/);
  });
});

describe('dropping the player', () => {
  it('sets them the stated seconds behind the tail of their group at the stated place', () => {
    const r = playRace({ seed: 7, persona: 'competent', drop: { seconds: 4, at: 'summit' } });
    expect(r.drop).toBeDefined();
    expect(r.drop!.from).toBeGreaterThanOrEqual(SLICE_MARKS.summit);
    expect(r.drop!.from).toBeLessThan(SLICE_MARKS.summit + 3);
    expect(r.drop!.playerS).toBeLessThan(r.drop!.from);
    expect(r.drop!.gapSeconds).toBeCloseTo(4, 3);
  });

  it('measures the gap against the group they were dropped from, and says how big it was', () => {
    const r = playRace({ seed: 7, persona: 'competent', drop: { seconds: 2, at: 'kite' } });
    expect(r.drop!.bunchGap).not.toBeNull();
    expect(r.drop!.backWithin).toBe(r.drop!.bunchGap! <= 1.5);
    expect(r.drop!.groupSize).toBeGreaterThanOrEqual(1);
    expect(['own', 'ahead', 'behind']).toContain(r.drop!.refKind);
    expect(r.drop!.refSize).toBeGreaterThanOrEqual(1);
  });

  it('says whether the dropped rider recovered to the rear of the original group', () => {
    const r = playRace({ seed: 7, persona: 'competent', drop: { seconds: 2, at: 'kite' } });
    expect(typeof r.drop!.recovered).toBe('boolean');
    expect(typeof r.drop!.refThin).toBe('boolean');
    // A reference of fewer than two valid finishers is never "recovered".
    if (r.drop!.refThin) expect(r.drop!.recovered).toBe(false);
    if (r.drop!.recovered) expect(r.drop!.bunchGap).not.toBeNull();
  });

  it('puts the red kite 400 m before the line', () => {
    const r = playRace({ seed: 7, persona: 'competent', drop: { seconds: 2, at: 'kite' } });
    expect(r.drop!.from).toBeGreaterThanOrEqual(SLICE_MARKS.kite);
  });

  it('does not change a race that is not dropped: a drop that never triggers is the same race', () => {
    const base = playRace({ seed: 9, persona: 'competent' });
    const never = playRace({ seed: 9, persona: 'competent', drop: { seconds: 8, at: 99_999 } });
    expect({ ...never, drop: undefined }).toEqual({ ...base, drop: undefined });
    expect(never.drop).toBeUndefined();
  });

  it('costs time on average (one seed can come out ahead: the catch-up help tows a dropped rider)', () => {
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const total = (drop?: { seconds: number; at: number }): number =>
      seeds.reduce(
        (sum, seed) =>
          sum +
          (playRace({ seed, persona: 'competent', ...(drop ? { drop } : {}) }).totalTime ?? 0),
        0,
      );
    expect(total({ seconds: 8, at: 500 })).toBeGreaterThan(total());
  });
});

describe('incidents', () => {
  it('a bust is caused by riding over the line in front of the ref: exactly one', () => {
    const rs = [1, 2, 3, 4, 5, 6].map((seed) =>
      playRace({ seed, persona: 'competent', incident: 'bust' }),
    );
    for (const r of rs) {
      expect(r.busts).toBe(1);
      expect(r.incident!.how).toBe('ref');
    }
  });

  it('a hay bale hit happens once', () => {
    const rs = [1, 2, 3, 4].map((seed) =>
      playRace({ seed, persona: 'competent', incident: 'bale' }),
    );
    for (const r of rs) expect(r.bales).toBeGreaterThanOrEqual(1);
  });

  it('costs time against the same seed without it', () => {
    const base = playRace({ seed: 2, persona: 'competent' });
    const bust = playRace({ seed: 2, persona: 'competent', incident: 'bust' });
    expect(bust.totalTime!).toBeGreaterThan(base.totalTime! + 1.5);
  });
});

describe('lab-only rule overrides', () => {
  it('no draft for anyone: nobody gets a wake, and the setting is put back afterwards', () => {
    const before = TUNING.draft.maxLateral;
    const r = playRace({ seed: 3, persona: 'competent', rules: { noDraft: true } });
    expect(r.draftSec).toBe(0);
    expect(TUNING.draft.maxLateral).toBe(before);
    const base = playRace({ seed: 3, persona: 'competent' });
    expect(base.draftSec).toBeGreaterThan(5);
    // The rule is gone for the field too, so the race really is different.
    expect(r.places.map((p) => p.totalTime)).not.toEqual(base.places.map((p) => p.totalTime));
  });
});

describe('diagnostics', () => {
  it('records Legs and place at the landmarks, boosting time and where the lead changes', () => {
    const r = playRace({ seed: 5, persona: 'competent' });
    expect(r.legsSummit).toBeGreaterThan(0);
    expect(r.legsSummit).toBeLessThanOrEqual(1);
    expect(r.legsLine).toBeGreaterThanOrEqual(0);
    expect(r.placeSummit).toBeGreaterThanOrEqual(1);
    expect(r.placeKite).toBeLessThanOrEqual(6);
    expect(r.boostSec).toBeGreaterThan(3);
    expect(r.leadChangeS).toHaveLength(r.leadChanges);
  });

  it('takes the bottle without a press: steering to the soigneurs side is enough', () => {
    const r = playRace({ seed: 5, persona: 'competent' });
    expect(r.bottle).toBe(true);
  });
});

describe('racing with tactics off', () => {
  it('rides the full lap as it was before tactics: no move, no jobs, no alliances, no tactics', () => {
    let seen = 0;
    playRace({
      seed: 3,
      persona: 'competent',
      course: 'winters',
      tactics: false,
      capSeconds: 40,
      onStep: (_b, a) => {
        seen++;
        expect(a.allocation.tick).toBe(-1);
        expect(a.move.tick).toBe(0);
        for (const r of a.riders) {
          expect(r.profile.tactics).toBeUndefined();
          expect(r.profile.ally).toBeUndefined();
        }
      },
    });
    expect(seen).toBeGreaterThan(100);
  });

  it('is the default to have them on', () => {
    let tick = -1;
    playRace({
      seed: 3,
      persona: 'competent',
      course: 'winters',
      capSeconds: 5,
      onStep: (_b, a) => {
        tick = a.allocation.tick;
      },
    });
    expect(tick).toBeGreaterThanOrEqual(0);
  });
});

describe('racing with a table of intents of its own', () => {
  it('rides the riders on it: a field that is told to hold still never moves sideways', () => {
    const still = { think: () => ({ control: { steer: 0, action: false } }) };
    const lanes = (intents?: Record<string, typeof still>): number => {
      let spread = 0;
      let last: number | null = null;
      playRace({
        seed: 4,
        persona: 'competent',
        course: 'slice',
        capSeconds: 20,
        ...(intents && { intents: { ride: still, ...intents } as never }),
        onStep: (_b, a) => {
          const d = a.riders[2]?.d ?? 0;
          if (last !== null) spread += Math.abs(d - last);
          last = d;
        },
      });
      return spread;
    };
    expect(lanes()).toBeGreaterThan(lanes({}) + 0.01);
  });
});
