import { expect, it } from 'vitest';
import { loadTrack } from '../track';
import { createSession } from './session';
import { createProgress } from './progress';
import { GAME } from '../game/config';
const store = () => createProgress({ read: () => null, write: () => undefined });
it('holds the card, runs only after start, persists skips, and restarts the current lesson', () => {
  const progress = store();
  const session = createSession('line', progress);
  const track = loadTrack('slice');
  let r = session.reset(track, 42);
  expect(session.state.phase).toBe('card');
  expect(session.step(r, { steer: 1, action: true })).toBe(r);
  session.command();
  r = session.step(r, { steer: 0, action: false });
  expect(session.state.phase).toBe('live');
  expect(r.time).toBe(0);
  r = session.step(r, { steer: 0, action: false });
  expect(r.time).toBeCloseTo(GAME.dt);
  session.command();
  r = session.step(r, { steer: 0, action: false });
  expect(session.state.id).toBe('draft');
  expect(session.state.phase).toBe('card');
  expect(progress.get()).toMatchObject({ current: 'draft', skipped: ['line'], completed: [] });
  expect(session.reset(track, 42)).toEqual(r);
});
it('consumes at most one command per step and does not claim skipped lessons complete', () => {
  const session = createSession('line', store());
  let r = session.reset(loadTrack('slice'), 1);
  for (let i = 0; i < 4; i++) {
    session.command();
    session.command();
    r = session.step(r, { steer: 0, action: false });
    expect(session.state.phase).toBe('live');
    session.command();
    r = session.step(r, { steer: 0, action: false });
  }
  expect(session.state.phase).toBe('done');
  expect(session.state.completed).toEqual([]);
  expect(session.state.skipped).toHaveLength(4);
});
