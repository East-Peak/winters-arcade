import { expect, it } from 'vitest';
import { makeBot } from './personas';
import { deriveSeed } from './rng';
import { createRace } from '../game/race';
import { finishLine, loadTrack } from '../track';
import { sampleAt } from '../track/query';
import type { Race } from '../game/types';

const track = loadTrack('slice');
const base = createRace(track);
const flat = Array.from({ length: 200 }, (_, i) => i * 10).find(
  (s) => Math.abs(sampleAt(track, s).grade) < 0.001,
)!;
const hill = Array.from({ length: 200 }, (_, i) => i * 10).find(
  (s) => sampleAt(track, s).grade > 0.06,
)!;
function view(s: number, attacking = false, legs = 1) {
  const race: Race = {
    ...base,
    effortMode: 'sit-in',
    riders: base.riders.slice(0, 2).map((r, i) => ({
      ...r,
      s: s + i * 8,
      d: 1.8,
      effort: { ...r.effort, legs, attackTimeLeft: i && attacking ? 3 : 0 },
    })),
  };
  return { now: race, seen: race, track };
}
for (const persona of ['expert', 'competent', 'casual'] as const) {
  it(`${persona} uses tempo on the flat, Push to answer a nearby attack, never Brake for rest`, () => {
    expect(makeBot(persona, 1).act(view(flat)).push).toBe(false);
    expect(makeBot(persona, 1).act(view(flat, true)).push).toBe(true);
    expect(makeBot(persona, 1).act(view(flat, true, 0.02)).push).toBe(false);
    expect(makeBot(persona, 1).act(view(flat)).ease).toBeUndefined();
  });
  it(`${persona} pushes climbs (casual keeps its intermittent habit)`, () => {
    expect(
      Array.from({ length: 16 }, (_, seed) => makeBot(persona, seed).act(view(hill)).push).some(
        Boolean,
      ),
    ).toBe(true);
  });
}
it('honors noPush even when an attack is visible', () => {
  expect(makeBot('expert', 1, { noPush: true }).act(view(flat, true)).push).toBe(false);
});

for (const persona of ['expert', 'competent'] as const) {
  it(`${persona} retains its existing sprint threshold instead of abandoning usable legs`, () => {
    expect(makeBot(persona, 1).act(view(finishLine(track.course).at - 100, false, 0.1)).push).toBe(
      true,
    );
  });
}

it('teaches the opt-in casual rider to follow a nearby obvious wheel at tempo', () => {
  const opt = view(500);
  const now = {
    ...opt.now,
    riders: opt.now.riders.map((r, i) => ({ ...r, d: i ? 2.4 : 1.8, v: 15 })),
  };
  const legacy = { ...base, riders: now.riders };
  const straight = {
    ...track,
    samples: track.samples.map((s) => ({ ...s, grade: 0, curvature: 0 })),
  };
  const seed = deriveSeed(1, 'bot', 'casual');
  const a = makeBot('casual', seed).act({ now, seen: now, track: straight });
  const b = makeBot('casual', seed).act({ now: legacy, seen: legacy, track: straight });
  expect(a.steer - b.steer).toBeGreaterThan(0.15);
});
