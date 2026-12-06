import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { createRace } from '../game/race';
import { shippedRoster } from '../game/field';
import type { RaceEvent } from '../game/types';
import { PERSONAS } from '../lab/personas';
import { TUNING } from '../sim';
import { loadTrack, pieces, courseDefinition } from '../track';
import { applyOverrides, realRoots } from '../lab/overrides';
import { variedRoster } from '../lab/variation';
import { divergences, unexpectedEnds } from './compare';
import { FIXTURES, type Fixture } from './fixtures';
import { CHECKPOINT_EVERY, recordFixture, type EventRecord, type Golden } from './record';
import { runFixture } from './run';
import {
  configFingerprint,
  GOLDEN_VERSION,
  pinProblems,
  readGolden,
  readManifest,
  vitestVersion,
} from './store';

const fixtureById = (id: string): Fixture => FIXTURES.find((f) => f.id === id) as Fixture;
const stored = (id: string): Golden => readGolden(id);
const SHIPPED = shippedRoster(courseDefinition('slice'));

/** Why the goldens cannot be compared here, if they cannot: the Node, the Vitest, the numbers. */
const pinned = (): string[] =>
  pinProblems(readManifest(), {
    node: process.version,
    vitest: vitestVersion(),
    configFingerprint: configFingerprint(),
  });

describe(`golden races ${GOLDEN_VERSION}`, () => {
  it('are recorded for exactly the fixtures there are, at this version and interval', () => {
    const manifest = readManifest();
    expect(manifest.goldenVersion).toBe(GOLDEN_VERSION);
    expect(manifest.course).toBe('slice');
    expect(FIXTURES.every((f) => f.course === manifest.course)).toBe(true);
    expect(manifest.checkpointEvery).toBe(CHECKPOINT_EVERY);
    expect(manifest.fixtures).toEqual(FIXTURES.map((f) => f.id));
  });

  it('are exact only on the pinned Node and Vitest, with the recorded numbers', () => {
    expect(pinned(), 'the goldens cannot be compared here').toEqual([]);
  });

  describe.each(FIXTURES)('$id', (fixture) => {
    it('rides the same race, step for step', () => {
      // Before anything runs: a moved number or another engine is one clear message, not 32 diffs.
      expect(pinned(), 'the goldens cannot be compared here').toEqual([]);
      const golden = stored(fixture.id);
      const fresh = recordFixture(fixture);
      expect(unexpectedEnds(fixture, fresh)).toEqual([]);
      expect(divergences(golden, fresh)).toEqual([]);
    });
  });
});

describe('the net can fail', () => {
  it('reports a divergence when one number moves a hair, and puts it back', () => {
    const fixture = fixtureById('disqualified');
    const dynamics = GAME.dynamics as { power: number };
    const saved = dynamics.power;
    let fresh: Golden;
    try {
      dynamics.power = saved + 1e-9;
      fresh = recordFixture(fixture);
    } finally {
      dynamics.power = saved;
    }
    const [first] = divergences(stored(fixture.id), fresh);
    expect(first).toContain('disqualified: checkpoint');
    expect(first).toMatch(/rider \d \(\w+\)/);
    expect(dynamics.power).toBe(saved);
    expect(divergences(stored(fixture.id), recordFixture(fixture))).toEqual([]);
  });

  it('trips the pin when the lab overrides a number, so a golden run never sees one', () => {
    expect(pinned()).toEqual([]);
    const draft = realRoots().TUNING as { draft: { maxGap: number } };
    const saved = draft.draft.maxGap;
    try {
      applyOverrides(['TUNING.draft.maxGap=11'], realRoots());
      expect(pinned().join('\n')).toContain('GAME, TUNING, AI, ROSTER or the course');
    } finally {
      draft.draft.maxGap = saved;
    }
    expect(pinned()).toEqual([]);
  });
});

describe('the fixtures', () => {
  it('are at least thirty, with unique ids', () => {
    expect(FIXTURES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(FIXTURES.map((f) => f.id)).size).toBe(FIXTURES.length);
  });

  it('put every persona at the front, on a varied field and on the shipped roster', () => {
    for (const persona of PERSONAS) {
      const mine = FIXTURES.filter((f) => 'persona' in f.player && f.player.persona === persona);
      expect(
        mine.some((f) => f.roster === 'default'),
        persona,
      ).toBe(true);
      expect(
        mine.some((f) => f.roster !== 'default'),
        persona,
      ).toBe(true);
    }
  });

  it('are all ridden to the line: no projected finish and no timeout, unless declared', () => {
    for (const fixture of FIXTURES) {
      expect(unexpectedEnds(fixture, stored(fixture.id))).toEqual([]);
    }
    expect(FIXTURES.filter((f) => f.allows)).toEqual([]);
  });

  it('together send every kind of event the game has', () => {
    const types = new Set(FIXTURES.flatMap((f) => stored(f.id).events.map((e) => e.type)));
    const all: RaceEvent['type'][] = [
      'grab',
      'feedAhead',
      'missedBottle',
      'attack',
      'windUp',
      'closeCall',
      'lastKilometre',
      'crash',
      'bust',
      'disqualified',
      'released',
      'kom',
      'pickup',
      'sittingIn',
      'finish',
    ];
    expect([...types].sort()).toEqual([...all].sort());
  });

  describe('collision-chain', () => {
    // Four riders nose to tail at 17 m/s with the front one down at 6: the chain rule of the
    // README ("Contact and braking"), held for the first three seconds, step by step.
    const CHAIN = [1, 2, 3, 0] as const;
    const SECONDS = 3;
    const { length, width } = GAME.bump;
    const { minDenominator, maxDenominator } = TUNING.progress;

    interface Chain {
      inLine: string[];
      backward: string[];
      inconsistent: string[];
      finalSpeeds: number[];
      closing: number;
      worstLoss: number;
    }
    const ridden = (): Chain => {
      const found: Chain = {
        inLine: [],
        backward: [],
        inconsistent: [],
        finalSpeeds: [],
        closing: 0,
        worstLoss: 0,
      };
      runFixture(fixtureById('collision-chain'), {
        onStep: ({ step, before, after }) => {
          if (step > SECONDS / GAME.dt) return;
          if (step === 1) {
            const [front, ...behind] = CHAIN.map((i) => before.riders[i]?.v ?? 0);
            found.closing = Math.max(...behind) - (front ?? 0);
          }
          after.riders.forEach((r, i) => {
            const was = before.riders[i];
            if (!was) return;
            const moved = r.s - was.s;
            if (moved < 0) found.backward.push(`step ${step} rider ${i}`);
            // Speed is the ground covered: within the road's own stretch or squeeze of a step.
            const low = (r.v * GAME.dt) / maxDenominator - 2e-3;
            const high = (r.v * GAME.dt) / minDenominator + 2e-3;
            if (moved < low || moved > high) found.inconsistent.push(`step ${step} rider ${i}`);
            if (i !== 1) found.worstLoss = Math.max(found.worstLoss, was.v - r.v);
          });
          // Each rider held a bump length behind the one ahead of it in the chain, while in its line.
          for (let k = 1; k < CHAIN.length; k++) {
            const ahead = after.riders[CHAIN[k - 1] as number];
            const behind = after.riders[CHAIN[k] as number];
            if (
              ahead &&
              behind &&
              Math.abs(ahead.d - behind.d) < width &&
              ahead.s - behind.s < length - 1e-9
            ) {
              found.inLine.push(
                `step ${step}: ${CHAIN[k]} is ${(ahead.s - behind.s).toFixed(4)} m behind ${CHAIN[k - 1]}`,
              );
            }
          }
          if (step === Math.round(SECONDS / GAME.dt)) {
            found.finalSpeeds.push(...CHAIN.map((i) => after.riders[i]?.v ?? 0));
          }
        },
      });
      return found;
    };
    const chain = ridden();

    it('puts nobody inside the bump length of the wheel ahead in its line, and nobody backward', () => {
      expect(chain.inLine).toEqual([]);
      expect(chain.backward).toEqual([]);
    });

    it('leaves every rider a speed that is the ground it covered', () => {
      expect(chain.inconsistent).toEqual([]);
    });

    it('spreads the slowing: no rider behind the front one loses the whole closing speed in a step', () => {
      // The old rule gave each of the three the whole 11 m/s in the first step.
      expect(chain.closing).toBeGreaterThan(10);
      expect(chain.worstLoss).toBeLessThan(0.6 * chain.closing);
    });

    it('brings the three behind down to the front rider, and not below it', () => {
      const [front, ...behind] = chain.finalSpeeds;
      for (const v of behind) {
        expect(v).toBeGreaterThanOrEqual((front ?? 0) - 0.5);
        expect(v).toBeLessThan((front ?? 0) + 1);
      }
    });
  });

  describe('crashes, busts and a drop', () => {
    const events = (id: string): readonly EventRecord[] => stored(id).events;

    it('bale-crash-player: the player hits the bales', () => {
      expect(events('bale-crash-player').filter((e) => e.type === 'crash')).toEqual([
        expect.objectContaining({ rider: 0 }),
      ]);
    });

    it('bale-crash-ai: an AI rider hits the bales, and the player does not', () => {
      const crashes = events('bale-crash-ai').filter((e) => e.type === 'crash');
      expect(crashes.map((e) => e.rider)).toEqual([3]);
    });

    it('bust: one bust, then released, and the player finishes', () => {
      const golden = stored('bust');
      const kinds = golden.events
        .filter((e) => ['bust', 'released', 'disqualified'].includes(e.type))
        .map((e) => e.type);
      expect(kinds).toEqual(['bust', 'released']);
      expect(golden.terminal.riders[0]?.busts).toBe(1);
      expect(golden.terminal.riders[0]?.finishTime).not.toBeNull();
      expect(golden.results.find((r) => r.isPlayer)?.status).toBe('finished');
    });

    it('disqualified: three busts, then out', () => {
      const golden = stored('disqualified');
      const busts = golden.events.filter((e) => e.type === 'bust').map((e) => e.busts);
      expect(busts).toEqual([1, 2, 3]);
      expect(golden.events.at(-1)?.type).toBe('disqualified');
      expect(golden.terminal.phase).toBe('disqualified');
      expect(golden.results.find((r) => r.isPlayer)?.status).toBe('dq');
    });

    it('kom-and-pickup: the summit and a cup, one rider, one step: the kom comes first', () => {
      const [kom, pickup] = events('kom-and-pickup').filter((e) => e.rider === 2);
      expect(kom).toMatchObject({ type: 'kom' });
      expect(pickup).toMatchObject({ type: 'pickup', step: kom?.step });
    });

    it('grab-and-windup: one rider is handed a bottle and starts winding up in the same step', () => {
      const [grab, windUp] = events('grab-and-windup').filter((e) => e.rider === 1);
      expect(grab).toMatchObject({ type: 'grab', boost: true });
      expect(windUp).toMatchObject({ type: 'windUp', step: grab?.step });
    });

    it('grab-at-carry-limit: a bottle that brings no boost', () => {
      const grabs = events('grab-at-carry-limit').filter((e) => e.type === 'grab' && e.rider === 2);
      expect(grabs).toEqual([expect.objectContaining({ boost: false })]);
    });

    it('bottle-or-cup: the bottle-taker goes for the first cup in reach, not the bottle lane', () => {
      const cups = events('bottle-or-cup').filter((e) => e.type === 'pickup' && e.rider === 1);
      expect(cups[0]).toMatchObject({ index: 0 });
    });

    it('dropped-at-summit: the player is put back on the road mid-race', () => {
      let jump = 0;
      let lastS = 0;
      runFixture(fixtureById('dropped-at-summit'), {
        onStep: ({ before, after }) => {
          const s = before.riders[0]?.s ?? 0;
          jump = Math.max(jump, lastS - s);
          lastS = after.riders[0]?.s ?? 0;
        },
      });
      expect(jump).toBeGreaterThan(20);
    });
  });
});

describe('the order rules', () => {
  it('seat the riders in roster order, the player first', () => {
    expect(createRace(loadTrack('slice')).riders.map((r) => r.profile.id)).toEqual(
      SHIPPED.map((r) => r.id),
    );
    expect(createRace(loadTrack('slice')).riders.map((r) => r.isPlayer)).toEqual(
      SHIPPED.map((_, i) => i === 0),
    );
    for (const fixture of FIXTURES) {
      const roster =
        fixture.roster === 'default'
          ? SHIPPED
          : variedRoster(fixture.roster.varied, courseDefinition('slice'));
      expect(stored(fixture.id).ids, fixture.id).toEqual(roster.map((r) => r.id));
    }
  });

  it("keep the pick-ups in the course's cup order", () => {
    expect(createRace(loadTrack('slice')).pickups.map((p) => [p.s, p.d])).toEqual(
      pieces(courseDefinition('slice'), 'cup').map((p) => [p.at, p.d]),
    );
    for (const fixture of FIXTURES) {
      const { pickups } = stored(fixture.id).terminal;
      // A fixture may lay some out elsewhere, but by index: the order is the array's.
      const expected = pieces(courseDefinition('slice'), 'cup').map((p, index) => {
        const moved = fixture.pickups?.find((m) => m.index === index);
        return [moved?.s ?? p.at, moved?.d ?? p.d];
      });
      expect(
        pickups.map((p) => [p.s, p.d]),
        fixture.id,
      ).toEqual(expected);
    }
  });

  /*
   * Inside one step, `advance` emits: (1) per rider in roster order, grab, then attack or windUp,
   * then crash; (2) the player's: closeCall or bust, disqualified, released, lastKilometre,
   * feedAhead, missedBottle, sittingIn; (3) kom; (4) finish, in roster order; (5) per pick-up
   * in pick-up order, pickup then the taker's windUp. The sort keys below are that rule.
   */
  const MOVE = { grab: 0, attack: 1, windUp: 1, crash: 2 } as const;
  const JUDGED = {
    closeCall: 0,
    bust: 0,
    disqualified: 1,
    released: 2,
    lastKilometre: 3,
    feedAhead: 4,
    missedBottle: 5,
    sittingIn: 6,
  } as const;

  /** Where an event falls in its step, as a sort key. */
  function position(e: EventRecord, previous: EventRecord | undefined): number[] {
    if (e.type in MOVE && !(e.type === 'windUp' && previous?.type === 'pickup')) {
      return [1, e.rider ?? 0, MOVE[e.type as keyof typeof MOVE]];
    }
    if (e.type in JUDGED) return [2, JUDGED[e.type as keyof typeof JUDGED]];
    if (e.type === 'kom') return [3];
    if (e.type === 'finish') return [4, e.rider ?? 0];
    if (e.type === 'pickup') return [5, e.index ?? 0, 0];
    return [5, previous?.index ?? 0, 1]; // the taker's windUp, straight after their pickup
  }

  const before = (a: number[], b: number[]): boolean => {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if ((a[i] as number) !== (b[i] as number)) return (a[i] as number) < (b[i] as number);
    }
    return true;
  };

  it('emit events in that order, in every golden', () => {
    let mixedSteps = 0;
    for (const fixture of FIXTURES) {
      const { events } = stored(fixture.id);
      events.forEach((e, i) => {
        const previous = events[i - 1];
        if (!previous || previous.step !== e.step) return;
        const a = position(previous, events[i - 2]?.step === e.step ? events[i - 2] : undefined);
        const b = position(e, previous);
        if (a[0] !== b[0]) mixedSteps++;
        expect(before(a, b), `${fixture.id} step ${e.step}: ${previous.type} then ${e.type}`).toBe(
          true,
        );
      });
    }
    // The rule is tested where it bites: steps that carry events from more than one phase.
    expect(mixedSteps).toBeGreaterThan(0);
  });
});
