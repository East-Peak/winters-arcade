import { describe, expect, it } from 'vitest';
import { INTENTS } from '../game/brain';
import { armIntents, formation, rideArm, summarizeWorth, type WorthRow } from './blockWorth';
import type { Role } from '../game/allocation';
import { think } from '../game/brain';
import { scene } from '../game/testScene';
import { loadTrack } from '../track';
import { studyWinds } from './moveStudy';

const wind = studyWinds()[0] as ReturnType<typeof studyWinds>[number];

describe('the arms of the block measurement', () => {
  it('ride: the ally simply rides; block: the game’s own; the two controls change one part each', () => {
    expect(armIntents('ride').block).not.toBe(INTENTS.block);
    expect(armIntents('block')).toBe(INTENTS);
    expect(armIntents('position').block).not.toBe(INTENTS.block);
    expect(armIntents('ease').block).not.toBe(INTENTS.block);
    for (const arm of ['ride', 'block', 'position', 'ease'] as const) {
      expect(Object.keys(armIntents(arm)).sort()).toEqual(Object.keys(INTENTS).sort());
    }
  });
});

describe('the ride arm really rides (Astra review, finding 7)', () => {
  const track = loadTrack('winters');
  const spots = [900, 1200, 1000, 1000, 1030, 960].map((s, i) => ({
    s,
    d: [1.8, 1.3, 1.2, 2.4, 1.8, 1.9][i] as number,
    v: 20,
  }));
  const base = scene(spots, [], track);
  const roles = (role: 'block' | 'ride') => ({
    ...base,
    move: {
      tick: 5,
      move: { riders: ['diesel'], since: 2, gap: 4, trend: 0, streak: {} },
      ended: null,
    },
    allocation: {
      tick: 5,
      roles: ['ride', 'ride', 'ride', 'ride', role, 'ride'] as Role[],
      since: [0, 0, 0, 0, 0, 0],
      rest: [0, 0, 0, 0, 0, 0],
      passed: [0, 0, 0, 0, 0, 0],
      sitUp: -1,
      bunchS: 1000,
      members: [false, true, false, false, false, false],
    },
  });

  it('a rider sent to block, in the ride arm, ends the step riding: its brain says ride, as the helpers read it', () => {
    const decision = think(4, roles('block'), track, armIntents('ride'));
    expect(decision.brain.intent).toBe('ride');
  });

  it('and steers as the same rider riding with no job at all would', () => {
    const blocked = think(4, roles('block'), track, armIntents('ride')).control;
    const plain = think(4, roles('ride'), track, armIntents('ride')).control;
    expect(blocked).toEqual(plain);
  });
});

describe('the margin', () => {
  const row = (seed: number, gaps: Partial<WorthRow['gaps']>): WorthRow => ({
    seed,
    place: 'taper',
    wind: 'calm',
    gaps: { ride: 10, block: 10, position: 10, ease: 10, ...gaps },
    blockSeconds: { ride: 0, block: 5, position: 5, ease: 5 },
  });

  it('is the mean over pairs of the move’s gap with the block, less its gap with the ally riding', () => {
    const s = summarizeWorth([row(1, { block: 12 }), row(2, { block: 11 }), row(3, { block: 10 })]);
    expect(s.pairs).toBe(3);
    expect(s.margin.block).toBeCloseTo(1, 9);
    expect(s.margin.position).toBe(0);
    expect(s.better.block).toBe(2);
  });

  it('gives each control its own margin, and the standard error of the block’s', () => {
    const s = summarizeWorth([
      row(1, { block: 12, position: 10.5, ease: 11 }),
      row(2, { block: 10, position: 9.5, ease: 10 }),
    ]);
    expect(s.margin.position).toBeCloseTo(0, 9);
    expect(s.margin.ease).toBeCloseTo(0.5, 9);
    expect(s.standardError).toBeCloseTo(1, 9);
  });

  it('is zero for no pairs, not a division', () => {
    const s = summarizeWorth([]);
    expect(s.pairs).toBe(0);
    expect(s.margin.block).toBe(0);
  });
});

describe('one pair, from one state', () => {
  it('records the race at the step the move forms, with the lab rider in it, and rides each arm from it', () => {
    const state = formation(2, 'taper', wind);
    expect(state, 'a move forms in this race').not.toBeNull();
    const { race } = state!;
    expect(race.move.move?.riders).toContain('you');
    const a = rideArm(state!, 'block', 10);
    expect(rideArm(state!, 'block', 10)).toEqual(a);
    expect(Number.isFinite(a.gap)).toBe(true);
    // the state itself is untouched by riding from it
    expect(state!.race.move.move?.riders).toContain('you');
  }, 120000);
});
