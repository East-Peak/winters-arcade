import { expect, it } from 'vitest';
import { loadTrack } from '../track';
import { createSession } from './session';
import { createProgress } from './progress';
import { LESSONS } from './director';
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
  session.command();
  r = session.step(r, { steer: 0, action: false });
  expect(session.state.phase).toBe('live');
  expect(r.time).toBe(0);
  r = session.step(r, { steer: 0, action: false });
  expect(r.time).toBeCloseTo(GAME.dt);
  session.command();
  r = session.step(r, { steer: 0, action: false });
  expect(session.state.id).toBe('wind');
  expect(session.state.phase).toBe('card');
  expect(progress.get()).toMatchObject({ current: 'wind', skipped: ['line'], completed: [] });
  expect(session.reset(track, 42)).toEqual(r);
});
it('consumes at most one command per step and does not claim skipped lessons complete', () => {
  const session = createSession('line', store());
  let r = session.reset(loadTrack('slice'), 1);
  for (let i = 0; i < LESSONS.length; i++) {
    do {
      session.command();
      session.command();
      r = session.step(r, { steer: 0, action: false });
    } while (session.state.phase === 'card');
    expect(['live', 'demo']).toContain(session.state.phase);
    session.command('skip');
    r = session.step(r, { steer: 0, action: false });
  }
  expect(session.state.phase).toBe('done');
  expect(session.state.completed).toEqual([]);
  expect(session.state.skipped).toHaveLength(LESSONS.length);
});

it('freezes every briefing and resumes the exact race only after the last acknowledgement', () => {
  const session = createSession('line', store());
  const race = session.reset(loadTrack('slice'), 42);
  for (let card = 0; card < 2; card++) {
    expect(session.state.phase).toBe('card');
    expect(session.state.card).toBe(card);
    for (let tick = 0; tick < 120; tick++)
      expect(session.step(race, { steer: 1, action: true, push: true })).toBe(race);
    session.command();
    expect(session.step(race, { steer: 1, action: true })).toBe(race);
  }
  expect(session.state.phase).toBe('live');
  const next = session.step(race, { steer: 0, action: false });
  expect(next.time).toBeCloseTo(GAME.dt);
});
it('skip works from a briefing and restart returns to its first card with the same seed', () => {
  const progress = store();
  const session = createSession('line', progress);
  const track = loadTrack('slice');
  let race = session.reset(track, 42);
  session.command('skip');
  race = session.step(race, { steer: 0, action: false });
  expect(session.state.id).toBe('wind');
  expect(session.state.card).toBe(0);
  expect(progress.get().skipped).toContain('line');
  const initial = race;
  session.command();
  race = session.step(race, { steer: 0, action: false });
  expect(session.state.card).toBe(1);
  expect(race).toBe(initial);
  expect(session.reset(track, 42)).toEqual(initial);
  expect(session.state.card).toBe(0);
});

it('a retry shows the first briefing again, before any acknowledgement or sim step', () => {
  const session = createSession('draft', store());
  let race = session.reset(loadTrack('slice'), 42);
  while (session.state.phase === 'card') {
    session.command();
    race = session.step(race, { steer: 0, action: false });
  }
  race = session.step(
    {
      ...race,
      riders: [
        { ...race.riders[0]!, effort: { ...race.riders[0]!.effort, legs: 1 } },
        ...race.riders.slice(1),
      ],
    },
    { steer: 0, action: false, ease: true },
  );
  expect(session.state.phase).toBe('retry');
  session.command();
  race = session.step(race, { steer: 0, action: false });
  expect(session.state.phase).toBe('card');
  expect(session.state.card).toBe(0);
  expect(race.time).toBe(0);
});

it.each(['line', 'wind', 'center-line'])(
  'inspects %s cards without advancing the race or saving progress',
  (id) => {
    const writes: string[] = [];
    const progress = createProgress({ read: () => null, write: (value) => writes.push(value) });
    const session = createSession(id, progress);
    const race = session.reset(loadTrack('slice'), 1);
    const saved = writes.length;
    session.inspectCard(1);
    expect(session.state).toMatchObject({ id, phase: 'card', card: 1 });
    expect(session.step(race, { steer: 0, action: false })).toBe(race);
    session.inspectCard(100);
    expect(session.state.card).toBe(1);
    session.inspectCard(-1);
    expect(session.state.card).toBe(0);
    expect(writes).toHaveLength(saved);
  },
);
