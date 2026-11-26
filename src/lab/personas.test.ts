import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { createRace } from '../game/race';
import { loadSliceTrack } from '../track';
import type { AblationFlags } from './bots';
import { HUMAN_PERSONAS, PERSONAS, makeBot } from './personas';
import { playRace } from './play';

const track = loadSliceTrack();
const seeds = Array.from({ length: 16 }, (_, i) => i);
const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;

describe('the bots', () => {
  it('act only through Control: steer in range, action and push booleans, never ease', () => {
    const race = createRace();
    for (const persona of PERSONAS) {
      const bot = makeBot(persona, 1);
      const c = bot.act({ now: race, seen: race, track });
      expect(Math.abs(c.steer)).toBeLessThanOrEqual(1);
      expect(typeof c.action).toBe('boolean');
      expect(c.ease).toBeUndefined();
    }
  });

  it('keep the reaction time of the human they stand for', () => {
    const ms = (persona: 'first-timer' | 'casual' | 'competent' | 'expert', seed: number) =>
      makeBot(persona, seed).delaySteps * GAME.dt * 1000;
    for (let seed = 0; seed < 20; seed++) {
      expect(ms('first-timer', seed)).toBeGreaterThan(600 - 20);
      expect(ms('first-timer', seed)).toBeLessThan(900 + 20);
      expect(ms('casual', seed)).toBeGreaterThan(280 - 20);
      expect(ms('casual', seed)).toBeLessThan(420 + 20);
      expect(ms('competent', seed)).toBeGreaterThan(200 - 20);
      expect(ms('competent', seed)).toBeLessThan(300 + 20);
      expect(ms('expert', seed)).toBeGreaterThan(120 - 20);
      expect(ms('expert', seed)).toBeLessThan(180 + 20);
    }
  });

  it('sit-in never touches anything; the masher always pushes and presses', () => {
    const race = createRace();
    const sit = makeBot('sit-in', 1);
    const masher = makeBot('masher', 1);
    for (let i = 0; i < 50; i++) {
      expect(sit.act({ now: race, seen: race, track })).toEqual({ steer: 0, action: false });
      const c = masher.act({ now: race, seen: race, track });
      expect(c.action).toBe(true);
      expect(c.push).toBe(true);
    }
  });

  it('differ in skill the way their descriptions say', () => {
    const run = (persona: (typeof HUMAN_PERSONAS)[number]) =>
      seeds.map((seed) => playRace({ seed, persona }));
    const [first, casual, competent, expert] = HUMAN_PERSONAS.map(run) as [
      ReturnType<typeof run>,
      ReturnType<typeof run>,
      ReturnType<typeof run>,
      ReturnType<typeof run>,
    ];
    const time = (rs: typeof first) => mean(rs.map((r) => r.totalTime ?? 200));
    expect(time(first)).toBeGreaterThan(time(casual));
    expect(time(casual)).toBeGreaterThan(time(expert));
    expect(time(competent)).toBeGreaterThan(time(expert));
    // Bottle: a first-timer forgets it, the others (mostly) don't.
    expect(mean(first.map((r) => (r.bottle ? 1 : 0)))).toBeLessThan(0.35);
    expect(mean(competent.map((r) => (r.bottle ? 1 : 0)))).toBeGreaterThan(0.9);
    expect(mean(casual.map((r) => (r.bottle ? 1 : 0)))).toBeGreaterThan(0.2);
    expect(mean(casual.map((r) => (r.bottle ? 1 : 0)))).toBeLessThan(0.85);
    // A first-timer boosts rarely; the competent rider arrives at the sprint with boosts to burn.
    expect(mean(first.map((r) => r.boosts[0] as number))).toBeLessThan(2);
    expect(mean(competent.map((r) => r.boosts[0] as number))).toBeGreaterThan(2);
    // Sensible riders do not give the ref a reason.
    expect(mean(competent.map((r) => r.busts))).toBeLessThan(0.2);
    expect(mean(expert.map((r) => r.busts))).toBeLessThan(0.2);
  });

  it('degenerate riders are as bad as they sound', () => {
    for (const persona of ['shoulder-cutter', 'line-crosser'] as const) {
      const rs = seeds.map((seed) => playRace({ seed, persona }));
      expect(rs.every((r) => r.place >= 5)).toBe(true);
    }
    const sit = seeds.map((seed) => playRace({ seed, persona: 'sit-in' }));
    expect(sit.every((r) => r.place === 6)).toBe(true);
  });
});

describe('ablations are done through the controls', () => {
  const base = seeds.map((seed) => playRace({ seed, persona: 'competent' }));
  const without = (flags: AblationFlags) =>
    seeds.map((seed) => playRace({ seed, persona: 'competent', flags }));

  it('no boosts: not one boost burnt, bottle still taken', () => {
    const rs = without({ noBoost: true });
    expect(rs.every((r) => r.boosts[0] === 0)).toBe(true);
    expect(mean(rs.map((r) => (r.bottle ? 1 : 0)))).toBeGreaterThan(0.9);
  });

  it('no push: never pushes', () => {
    expect(without({ noPush: true }).every((r) => r.pushSec === 0)).toBe(true);
    expect(mean(base.map((r) => r.pushSec))).toBeGreaterThan(3);
  });

  it('no cups: steers round them, takes next to none', () => {
    expect(mean(without({ noCups: true }).map((r) => r.cups[0] as number))).toBeLessThan(0.3);
    expect(mean(base.map((r) => r.cups[0] as number))).toBeGreaterThan(0.8);
  });

  it('no draft: spends far less time in a wake', () => {
    const noDraft = mean(without({ noDraft: true }).map((r) => r.draftSec));
    expect(noDraft).toBeLessThan(mean(base.map((r) => r.draftSec)) * 0.5);
  });
});
