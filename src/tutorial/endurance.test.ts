// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { compiledRegistry } from '../track/courses/catalog';
import { GAME } from '../game/config';
import { createSession } from './session';
import { createProgress, tutorialEntry } from './progress';
import { LESSONS } from './director';
import { createKeyboardInput } from '../input/keyboard';
import { createFrameLoop } from '../app/frameLoop';
import { createPanel } from './panel';
// @ts-expect-error Shared public keyboard policy, also exercised by the browser check.
import { slowKeys } from '../../scripts/lib/tutorial-driver.mjs';

const coast = { steer: 0, action: false };
it.each([60, 120, 180])(
  'keeps unfinished lessons riding for %s seconds across extra laps',
  async (seconds) => {
    const track = (await compiledRegistry.load('early-birds'))!.build(1);
    for (const id of ['line', 'wind', 'matches', 'boost']) {
      let saved: string | null = null;
      const store = {
        read: () => saved,
        write: (value: string) => {
          saved = value;
        },
      };
      const session = createSession(id, createProgress(store));
      let race = session.reset(track, 1);
      while (session.state.phase === 'card') {
        session.command();
        race = session.step(race, coast);
      }
      const start = race.riders[0]!.s;
      for (let tick = 0; tick < seconds / GAME.dt; tick++) race = session.step(race, coast);
      expect(session.state, id).toMatchObject({ id, phase: 'live' });
      expect(race.phase, id).toBe('racing');
      expect(
        race.riders.every((r) => r.finishTime === null),
        id,
      ).toBe(true);
      expect(race.riders[0]!.s - start, id).toBeGreaterThan(seconds === 60 ? 500 : track.length);
      expect(race.time).toBeCloseTo(seconds);
      const resumed = createProgress(store);
      expect(tutorialEntry(new URLSearchParams('tutorial'), resumed.get())).toBe(id);
      expect(session.reset(track, 1).time).toBe(0);
      expect(session.state).toMatchObject({ id, phase: 'card' });
    }
  },
  30000,
);

it.each(LESSONS.map((l) => l.id))(
  'production keyboard dawdles from %s for 180 seconds and resumes at 60/120/180 seconds',
  async (id) => {
    const track = (await compiledRegistry.load('early-birds'))!.build(1);
    let saved: string | null = null;
    const store = {
      read: () => saved,
      write: (value: string) => {
        saved = value;
      },
    };
    const session = createSession(id, createProgress(store));
    let race = session.reset(track, 1);
    const keyboard = createKeyboardInput(window);
    const held = new Set<string>();
    const panel = createPanel(
      () => session.command(),
      () => undefined,
      () => true,
    );
    document.body.append(panel.root);
    let seconds = 0;
    let furthest = LESSONS.findIndex((l) => l.id === id);
    const checkpoints = new Set<number>();
    const loop = createFrameLoop({
      dt: GAME.dt,
      startAt: 0,
      contextLost: () => false,
      poll: (dt) => keyboard.poll(dt),
      step(input) {
        const before = race.time;
        race = session.step(race, { ...input, action: input.actionPressed });
        seconds += Math.max(0, race.time - before);
      },
    });
    try {
      for (let tick = 0; tick < 200 / GAME.dt && seconds < 180; tick++) {
        panel.paint(session.state);
        const keys: string[] = slowKeys(session.inspect(race));
        for (const key of held)
          if (!keys.includes(key) || key === 'Enter') {
            window.dispatchEvent(new KeyboardEvent('keyup', { key }));
            held.delete(key);
          }
        for (const key of keys)
          if (!held.has(key)) {
            window.dispatchEvent(new KeyboardEvent('keydown', { key }));
            held.add(key);
          }
        loop.frame((tick + 1) * GAME.dt * 1000 + 0.001);
        const ordinal = LESSONS.findIndex((l) => l.id === session.state.id);
        expect(ordinal).toBeGreaterThanOrEqual(furthest);
        furthest = ordinal;
        expect(session.state.skipped).toEqual([]);
        for (const at of [60, 120, 180])
          if (seconds + 1e-8 >= at && !checkpoints.has(at)) {
            checkpoints.add(at);
            const progress = createProgress(store);
            const restored = createSession(
              tutorialEntry(new URLSearchParams('tutorial'), progress.get())!,
              progress,
            );
            restored.reset(track, 1);
            expect(restored.state).toMatchObject({ id: session.state.id, phase: 'card' });
          }
      }
      expect([...checkpoints]).toEqual([60, 120, 180]);
      const current = session.state.id;
      session.reset(track, 1);
      expect(session.state).toMatchObject({ id: current, phase: 'card', card: 0 });
    } finally {
      panel.dispose();
      panel.root.remove();
      keyboard.dispose();
    }
  },
  30000,
);

it.each(['matches', 'boost'])(
  '%s needs a new action after acknowledgement, even with carried attack state',
  async (id) => {
    const track = (await compiledRegistry.load('early-birds'))!.build(1);
    const session = createSession(id, createProgress({ read: () => null, write: () => undefined }));
    let race = session.reset(track, 1);
    race = {
      ...race,
      events: [
        { type: 'attack', rider: 0 },
        { type: 'pickup', rider: 0, index: 0, occurrence: 'tutorial-cup#0' },
      ],
      riders: race.riders.map((r) => ({ ...r, effort: { ...r.effort, attackTimeLeft: 5 } })),
    };
    while (session.state.phase === 'card') {
      session.command();
      race = session.step(race, { ...coast, action: true });
    }
    for (let tick = 0; tick < 10 / GAME.dt; tick++) race = session.step(race, coast);
    expect(session.state).toMatchObject({ id, phase: 'live' });
    expect(session.state.memory.burned).toBe(0);
  },
);

it('a missed sprint podium rolls into another lap instead of ending practice', async () => {
  const track = (await compiledRegistry.load('early-birds'))!.build(1);
  const session = createSession(
    'sprint',
    createProgress({ read: () => null, write: () => undefined }),
  );
  let race = session.reset(track, 1);
  session.command();
  race = session.step(race, coast);
  for (let lap = 1; lap <= 3; lap++) {
    race = {
      ...race,
      riders: race.riders.map((r, i) => ({
        ...r,
        s: track.length * lap - 0.01 + i * 3,
        v: 12,
        finishTime: i ? race.time : null,
      })),
    };
    race = session.step(race, coast);
    expect(session.state).toMatchObject({ id: 'sprint', phase: 'live' });
    expect(race.phase).toBe('racing');
    expect(race.riders.every((r) => r.finishTime === null)).toBe(true);
  }
});

it('a disqualified sprint finish retries the same lesson and clears the penalty on restart', async () => {
  const track = (await compiledRegistry.load('early-birds'))!.build(1);
  const session = createSession(
    'sprint',
    createProgress({ read: () => null, write: () => undefined }),
  );
  let race = session.reset(track, 1);
  session.command();
  race = session.step(race, coast);
  race = {
    ...race,
    riders: race.riders.map((r, i) => ({
      ...r,
      s: track.length - 0.01 - i * 3,
      penalty: { ...r.penalty, disqualified: i === 0 },
    })),
  };
  race = session.step(race, coast);
  expect(session.state).toMatchObject({ id: 'sprint', phase: 'retry' });
  session.command();
  race = session.step(race, coast);
  expect(session.state).toMatchObject({ id: 'sprint', phase: 'card' });
  expect(race.riders[0]!.penalty.disqualified).toBe(false);
});
