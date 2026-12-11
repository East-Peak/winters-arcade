import { expect, it } from 'vitest';
// @ts-expect-error Node-only browser-check policy, exercised without a browser.
import { keysForLesson, outcome } from '../../scripts/lib/tutorial-driver.mjs';
const snapshot = (id: string, memory = {}) => ({
  state: { id, phase: 'live', memory, initial: { d: 1 }, completed: [], skipped: [] },
  observation: { d: 1, s: 10, legs: 1, speed: 10, boosted: false },
  riders: [
    { s: 10, d: 1 },
    { s: 14, d: 1 },
  ],
  road: { left: -3, right: 3 },
  length: 1000,
});
it('steers both directions, then follows the wheel; drains then recovers with keyboard effort', () => {
  expect(keysForLesson(snapshot('line'))).toContain('ArrowLeft');
  expect(keysForLesson(snapshot('line', { left: 1 }))).toContain('ArrowRight');
  expect(keysForLesson(snapshot('line', { left: 1, right: 1 }))).toEqual([]);
  expect(keysForLesson(snapshot('wind'))).toContain('ArrowUp');
  expect(keysForLesson(snapshot('wind', { drained: 1 }))).toContain('ArrowDown');
  expect(keysForLesson(snapshot('draft'))).toEqual([]);
});
it('collects before burning and only burns the zone match inside the zone', () => {
  expect(keysForLesson(snapshot('matches'))).toContain('ArrowLeft');
  expect(keysForLesson(snapshot('matches'))).not.toContain('Space');
  expect(keysForLesson(snapshot('matches', { earned: 1 }))).toContain('Space');
  expect(keysForLesson(snapshot('boost'))).not.toContain('Space');
  const zone = snapshot('boost');
  zone.observation.boosted = true;
  expect(keysForLesson(zone)).toContain('Space');
});
it('acknowledges only briefing cards and never retries or skips a failed objective', () => {
  for (const phase of ['demo', 'nice', 'done', 'retry']) {
    const s = snapshot('line');
    s.state.phase = phase;
    expect(keysForLesson(s)).toEqual([]);
  }
  const s = snapshot('line');
  s.state.phase = 'card';
  expect(keysForLesson(s)).toEqual(['Enter']);
});
it('accepts only real objective completion and diagnoses retry and skipped outcomes', () => {
  const s = snapshot('line');
  expect(outcome(s, 'line')).toBe(null);
  s.state.phase = 'nice';
  expect(outcome(s, 'line')).toBe('completed');
  s.state.phase = 'retry';
  expect(outcome(s, 'line')).toBe('retry');
  s.state.phase = 'done';
  expect(outcome(s, 'line')).toBe('missing completion');
});

it('measures live speed by simulation time and catches a pinned rider with nonzero reported speed', async () => {
  // @ts-expect-error Shared Node-only browser-check helper.
  const { rideMetrics } = await import('../../scripts/lib/tutorial-driver.mjs');
  const meter = rideMetrics();
  const s = snapshot('line');
  Object.assign(s.observation, { time: 0, s: 0, speed: 10 });
  meter.sample(s);
  Object.assign(s.observation, { time: 2, s: 20, speed: 10 });
  meter.sample(s);
  expect(meter.result().meanKph).toBe(36);
  Object.assign(s.observation, { time: 6, s: 20, speed: 10 });
  meter.sample(s);
  expect(meter.result().stalled).toBe(true);
  s.state.phase = 'card';
  Object.assign(s.observation, { time: 100, s: 20 });
  meter.sample(s);
  expect(meter.result().seconds).toBe(6);
});

it('slow mode dawdles without action, acknowledges same-lesson retries, and never skips', async () => {
  // @ts-expect-error Shared Node-only browser-check helper.
  const { slowKeys } = await import('../../scripts/lib/tutorial-driver.mjs');
  for (const id of ['line', 'wind', 'matches', 'boost']) expect(slowKeys(snapshot(id))).toEqual([]);
  expect(slowKeys(snapshot('draft'))).toEqual(['ArrowUp']);
  const s = snapshot('move-up');
  s.state.phase = 'retry';
  expect(slowKeys(s)).toEqual(['Enter']);
  s.state.phase = 'nice';
  expect(slowKeys(s)).toEqual([]);
});
