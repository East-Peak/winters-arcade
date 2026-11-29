import { describe, expect, it } from 'vitest';
import { loadTrack } from '../../track';
import { stepRace } from '../race';
import { scene } from '../testScene';
import type { Brain, Race } from '../types';
import { aiControl, INTENTS, newBrain, think, type Intent, type IntentTable } from '.';

/*
 * A rider holds an intent, and the intent can keep a memory. Both live in the race, so the sim
 * stays pure. Adding an intent is one module (an `Intent`) plus one entry in the INTENTS table:
 * this file does exactly that with an intent that exists only here.
 */

const track = loadTrack('slice');
const still = { steer: 0, action: false };
const ME = 1;

/** Hugs the near rail for a few steps, counting them in its memory, then goes back to riding. */
const HUG_STEPS = 5;
const hugRail: Intent = {
  think(view, memory) {
    const steps = (memory.steps ?? 0) + 1;
    const control = { steer: -1, action: false };
    if (steps >= HUG_STEPS) return { control, intent: 'ride', memory: {} };
    return { control, memory: { steps } };
  },
};

const field = (): Race =>
  scene([
    { s: 0, d: 1.8 },
    { s: 100, d: 2.4, v: 15, profile: { lane: 2.4, drafts: false, takesBottle: false } },
    { s: 200, d: 1.2, v: 15 },
  ]);

const withBrain = (race: Race, brain: Brain): Race => ({
  ...race,
  riders: race.riders.map((r, i) => (i === ME ? { ...r, brain } : r)),
});

describe('the intent table', () => {
  // A table of this test's own: the real one is frozen and never touched.
  const table: IntentTable = { ...INTENTS, 'hug-rail': hugRail };

  it('runs a new intent with no change to the brain: one module, one table entry', () => {
    const race = withBrain(field(), { intent: 'hug-rail', memory: {} });
    const control = aiControl(ME, race, track, table);
    expect(control.steer).toBe(-1);
    // The same rider, riding as before, steers differently (it is at its own lane).
    expect(aiControl(ME, field(), track).steer).not.toBe(-1);
  });

  it('carries memory in the race, step to step, until the intent hands back to riding', () => {
    let race = withBrain(field(), { intent: 'hug-rail', memory: {} });
    const seen: (number | undefined)[] = [];
    const intents: string[] = [];
    for (let i = 0; i < HUG_STEPS + 2; i++) {
      race = stepRace(race, still, track, table);
      seen.push(race.riders[ME]?.brain.memory.steps);
      intents.push(race.riders[ME]?.brain.intent ?? '');
    }
    expect(seen).toEqual([1, 2, 3, 4, undefined, undefined, undefined]);
    expect(intents).toEqual([
      'hug-rail',
      'hug-rail',
      'hug-rail',
      'hug-rail',
      'ride',
      'ride',
      'ride',
    ]);
    // It moved the rider: the rail pulled it toward it (the lane it would have held is 2.4).
    expect(race.riders[ME]?.d).toBeLessThan(2.4);
  });

  it('is pure: the same race and the same control give the same next race', () => {
    const race = withBrain(field(), { intent: 'hug-rail', memory: { steps: 2 } });
    expect(stepRace(race, still, track, table)).toEqual(stepRace(race, still, track, table));
    expect(race.riders[ME]?.brain.memory).toEqual({ steps: 2 });
  });

  it("leaves every other rider's brain alone", () => {
    const race = stepRace(
      withBrain(field(), { intent: 'hug-rail', memory: {} }),
      still,
      track,
      table,
    );
    expect(race.riders[2]?.brain).toEqual(newBrain());
    expect(race.riders[0]?.brain).toEqual(newBrain());
  });

  it('fails loudly on an intent the table does not have', () => {
    const lost = withBrain(field(), { intent: 'no-such-intent', memory: {} });
    expect(() => aiControl(ME, lost, track, table)).toThrow(/no-such-intent/);
    const bad: IntentTable = {
      ...INTENTS,
      'bad-hand-off': { think: () => ({ control: still, intent: 'nowhere' }) },
    };
    const race = withBrain(field(), { intent: 'bad-hand-off', memory: {} });
    expect(() => think(ME, race, track, bad)).toThrow(/nowhere/);
  });

  it('gives a new intent the braking channel too: it is not part of riding', () => {
    // The intent hugs the rail and asks for no ceiling; a slower wheel sits ahead in its line.
    const sit = (intent: string): Race => {
      const race = scene([
        { s: 0, d: 1.8 },
        {
          s: 100,
          d: 0.9,
          v: 20,
          profile: { drafts: true, takesBottle: false, attacksAt: [], lane: 0.9 },
        },
        { s: 120, d: 0.9, v: 6, profile: { drafts: false } },
      ]);
      return withBrain({ ...race, time: 5 }, { intent, memory: {} });
    };
    const steady: IntentTable = {
      ...INTENTS,
      steady: { think: () => ({ control: { steer: 0, action: false } }) },
    };
    expect(aiControl(ME, sit('steady'), track, steady).cap).toBeDefined();
    const own: IntentTable = {
      ...INTENTS,
      own: { think: () => ({ control: { steer: 0, action: false, cap: 15 } }) },
    };
    expect(aiControl(ME, sit('own'), track, own).cap).toBe(15);
  });
});

describe('riding, with memory present but unused', () => {
  it('ships riding, chasing, bridging and blocking, and every rider starts riding with an empty memory', () => {
    expect(Object.keys(INTENTS)).toEqual(['ride', 'chase', 'bridge', 'block']);
    expect(field().riders.map((r) => r.brain)).toEqual(field().riders.map(() => newBrain()));
  });

  it('keeps the very same brain through a step, so riding allocates nothing for it', () => {
    const race = field();
    const next = stepRace(race, still, track);
    next.riders.forEach((r, i) => expect(r.brain).toBe(race.riders[i]?.brain));
  });

  it('gives the same control whatever the memory holds', () => {
    const plain = aiControl(ME, field(), track);
    const loaded = aiControl(
      ME,
      withBrain(field(), { intent: 'ride', memory: { junk: 42 } }),
      track,
    );
    expect(loaded).toEqual(plain);
  });
});
