import { expect, it } from 'vitest';
import { loadTrack } from '../track';
import { scene } from '../game/testScene';
import { boxedAttacker, pairedEscapeGains } from './boxedAttacker';
const full = loadTrack('slice');
const track = { ...full, samples: full.samples.map((s) => ({ ...s, curvature: 0, grade: 0 })) };
function view(boxedIn = true, offset = 120, d = 1.7) {
  const r = scene([
    { s: 800, d, v: 18, matches: 3 },
    ...[0.1, 0.9, 1.7, 2.5, 3.3].map((d) => ({ s: 803, d, v: 15 })),
  ]);
  const now = {
    ...r,
    refRule: 'gamble' as const,
    boxedIn,
    moto: { ...r.moto, offset, offsetVelocity: 0 },
  };
  return { now, seen: now, track };
}
it('crosses only when boxed and the displayed cue is CLEAR; waits to attack until laterally clear', () => {
  expect(boxedAttacker('boxed').act(view(false)).steer).toBeGreaterThanOrEqual(0);
  expect(boxedAttacker('boxed').act(view(true, 0)).steer).toBeGreaterThanOrEqual(0);
  const bot = boxedAttacker('boxed');
  expect(bot.act(view()).steer).toBeLessThan(0);
  expect(bot.act(view()).action).toBe(false);
  expect(bot.act(view(false, 120, -1)).action).toBe(true);
});
it('legal attacker seeks a real legal gap and uses the same attack once clear', () => {
  const bot = boxedAttacker('legal-attacker');
  expect(bot.act(view()).action).toBe(false);
  const v = view(false);
  v.now.riders = v.now.riders.slice(0, 1);
  expect(bot.act(v).action).toBe(true);
});
it('camper returns on an approaching cue, while escaper returns into a clear gap promptly', () => {
  const escape = boxedAttacker('boxed'),
    camp = boxedAttacker('camper');
  escape.act(view());
  camp.act(view());
  const v = view(false, 120, -1);
  v.now.riders = v.now.riders.map((r, i) => (i ? { ...r, s: 790 } : r));
  expect(escape.act(v).steer).toBeGreaterThan(0);
  expect(camp.act(v).steer).toBeLessThanOrEqual(0);
  expect(
    camp.act({ ...v, now: { ...v.now, moto: { ...v.now.moto, offset: 20, offsetVelocity: -10 } } })
      .steer,
  ).toBeGreaterThan(0);
});
it('pairs at the same clock time, subtracts the starting advantage, and excludes missing follow-up', () => {
  const samples = [
    { t: 1, s: 100, v: 10, place: 8 },
    { t: 14, s: 250, v: 10, place: 3 },
  ];
  const legal = [
    { t: 1, s: 90, v: 10, place: 9 },
    { t: 14, s: 220, v: 10, place: 6 },
  ];
  expect(pairedEscapeGains([{ at: 1, escapedAt: 4, speed: 20 }], samples, legal)).toEqual({
    seconds: [2],
    places: [2],
    excluded: 0,
  });
  expect(pairedEscapeGains([{ at: 1, escapedAt: 4, speed: 20 }], samples, []).excluded).toBe(1);
});
it('counts one sustained box and only records a completed escape-and-return', async () => {
  const { escapeRecorder } = await import('./boxedAttacker');
  const recorder = escapeRecorder();
  for (let i = 0; i < 420; i++) recorder.step({ ...view().now, time: i / 60 });
  expect(recorder.metrics.opportunities).toBe(1);
  recorder.step({ ...view(false, 120, -1).now, time: 7 });
  const ahead = view(false, 120, -1).now;
  const riders = ahead.riders.map((r, i) => (i ? { ...r, s: 790 } : r));
  recorder.step({ ...ahead, riders, time: 8 });
  expect(recorder.metrics.escapes).toHaveLength(0);
  recorder.step({ ...ahead, riders: riders.map((r, i) => (i ? r : { ...r, d: 0.3 })), time: 9 });
  expect(recorder.metrics.escapes).toHaveLength(1);
});
it('returns to an open gap after passing its blockers even with another group further ahead', () => {
  const bot = boxedAttacker('boxed');
  bot.act(view());
  const v = view(false, 120, -1);
  const riders = v.now.riders.map((r, i) => (i ? { ...r, s: 790 } : r));
  const next = { ...riders[1]!, s: 810, d: 2 };
  expect(bot.act({ ...v, now: { ...v.now, riders: [...riders, next] } }).steer).toBeGreaterThan(0);
});
it('does not accumulate separate short unboxed flickers into a new opportunity', async () => {
  const { escapeRecorder } = await import('./boxedAttacker');
  const recorder = escapeRecorder();
  for (let j = 0; j < 5; j++) {
    recorder.step(view().now);
    for (let i = 0; i < 6; i++) recorder.step(view(false).now);
  }
  expect(recorder.metrics.opportunities).toBe(1);
});
