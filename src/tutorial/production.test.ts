// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { compiledRegistry } from '../track/courses/catalog';
import { createKeyboardInput } from '../input/keyboard';
import type { Race } from '../game/types';
import { GAME } from '../game/config';
import { createFrameLoop } from '../app/frameLoop';
import { createPanel } from './panel';
import { createSession } from './session';
import { createProgress } from './progress';
import { LESSONS } from './director';
// @ts-expect-error Shared public keyboard driver, also used by the browser check.
import { keysForLesson } from '../../scripts/lib/tutorial-driver.mjs';

it.each([...LESSONS.map((l) => l.id), 'wind-half', 'wind-empty', 'wind-rounded', 'wind-release'])(
  'production keyboard completes %s and reaches the next first card without a stall',
  async (scenario) => {
    const id = scenario.startsWith('wind-') ? 'wind' : scenario;
    let eased = false;
    const track = (await compiledRegistry.load('early-birds'))!.build(1);
    expect(track.widthProfile!.knots.length).toBeGreaterThan(1);
    const session = createSession(id, createProgress({ read: () => null, write: () => undefined }));
    let race = session.reset(track, 1);
    const keyboard = createKeyboardInput(window);
    const held = new Set<string>();
    let count = 0,
      speed = 0,
      mentor = 0,
      stall = 0,
      maxStall = 0,
      recoverySeconds = 0,
      pickups = 0,
      ignitions = 0;
    const panel = createPanel(
      () => session.command(),
      () => undefined,
      () => true,
    );
    document.body.append(panel.root);
    let painted = '';
    const loop = createFrameLoop({
      dt: GAME.dt,
      startAt: 0,
      contextLost: () => false,
      poll: (dt) => keyboard.poll(dt),
      step(input) {
        const before = race;
        const live = session.state.phase === 'live';
        race = session.step(race, { ...input, action: input.actionPressed });
        if (live) {
          count++;
          pickups += Number(race.events.some((e) => e.type === 'pickup' && e.rider === 0));
          ignitions += Number(race.events.some((e) => e.type === 'attack' && e.rider === 0));
          if (id === 'draft' || (id === 'wind' && before.riders[0]!.easing))
            recoverySeconds += GAME.dt;
          speed += before.riders[0]!.v;
          mentor += before.riders[1]!.v;
          stall = race.riders[0]!.s - before.riders[0]!.s < GAME.dt * 0.5 ? stall + GAME.dt : 0;
          maxStall = Math.max(maxStall, stall);
        }
      },
    });
    try {
      for (let tick = 0; tick < 1000 / GAME.dt; tick++) {
        const snapshot = session.inspect(race);
        if (
          session.state.id !== id ||
          session.state.phase === 'done' ||
          session.state.phase === 'retry'
        )
          break;
        const cardKey = `${session.state.id}:${session.state.phase}:${session.state.card}`;
        if (painted !== cardKey) {
          panel.paint(session.state);
          painted = cardKey;
        }
        const planned = keysForLesson(snapshot);
        if (scenario.startsWith('wind-') && snapshot.state.phase === 'live') {
          eased ||= snapshot.observation.legs <= (scenario === 'wind-empty' ? 0.04 : 0.5);
          planned.splice(0, planned.length, eased ? 'ArrowDown' : 'ArrowUp');
          if (eased && scenario === 'wind-rounded' && snapshot.observation.legs >= 0.995)
            planned.length = 0;
          if (eased && scenario === 'wind-release' && snapshot.observation.legs > 0.99)
            planned.length = 0;
        }
        const keys: string[] = planned.map((k: string) => (k === 'Space' ? ' ' : k));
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
        // Keep the simulated 60 Hz timestamp just above floating-point bank boundaries.
        loop.frame((tick + 1) * GAME.dt * 1000 + 0.001);
      }
      console.log(
        JSON.stringify({
          id: scenario,
          phase: session.state.phase,
          next: session.state.id,
          seconds: count * GAME.dt,
          recoverySeconds,
          pickups,
          ignitions,
          playerKph: (speed / count) * 3.6,
          mentorKph: (mentor / count) * 3.6,
          maxStall,
          memory: session.state.memory,
          legs: race.riders[0]!.effort.legs,
        }),
      );
      expect(maxStall).toBeLessThan(3);
      if (id === 'matches') expect(pickups).toBeGreaterThan(0);
      if (id === 'matches' || id === 'boost') expect(ignitions).toBeGreaterThan(0);
      if (id === 'wind' || id === 'draft') expect(recoverySeconds).toBeLessThanOrEqual(10);
      if (['line', 'draft', 'corners'].includes(id))
        expect((speed / count) * 3.6).toBeGreaterThan(42);
      expect(session.state.completed).toContain(id);
      const next = LESSONS[LESSONS.findIndex((l) => l.id === id) + 1];
      expect(session.state).toMatchObject(
        next ? { id: next.id, phase: 'card', card: 0 } : { phase: 'done' },
      );
    } finally {
      panel.dispose();
      panel.root.remove();
      keyboard.dispose();
    }
  },
  30000,
);

it('never parks at a cone face or end cap with forward input held', async () => {
  const { trainingTrack, setupLesson, stepTraining } = await import('./race');
  const { centerLine } = await import('./centerLine');
  const track = trainingTrack((await compiledRegistry.load('early-birds'))!.build(1));
  const line = centerLine(track)!;
  const lesson = LESSONS.find((l) => l.id === 'center-line')!;
  for (const at of [line.from - 2, line.from, line.from + 20, line.to, line.to + 2])
    for (const v of [2, 8, 16])
      for (const steer of [-1, -0.2, 0, 0.2, 1]) {
        const base = setupLesson(track, lesson, 1);
        let race: Race = {
          ...base,
          riders: [
            { ...base.riders[0]!, s: at, d: 0, v },
            ...base.riders.slice(1).map((r, i) => ({ ...r, s: at - 30 - i * 3 })),
          ],
        };
        let stall = 0,
          maxStall = 0;
        for (let tick = 0; tick < 8 / GAME.dt; tick++) {
          const before = race.riders[0]!.s;
          race = stepTraining(race, { steer, action: false, push: true }, track);
          stall = race.riders[0]!.s - before < GAME.dt * 0.5 ? stall + GAME.dt : 0;
          maxStall = Math.max(maxStall, stall);
        }
        expect(maxStall, JSON.stringify({ at, v, steer })).toBeLessThan(3);
      }
});

it('measures the ordinary twelve-rider lap and the activated parking-lot limits', async () => {
  const { createRace, stepRace } = await import('../game/race');
  const { fieldPlan } = await import('../game/field');
  const { rosterFor } = await import('../game/roster');
  const { widthCornerCap } = await import('../game/widthRace');
  const track = (await compiledRegistry.load('early-birds'))!.build(1);
  const session = createSession(
    'graduation',
    createProgress({ read: () => null, write: () => undefined }),
  );
  session.reset(track, 1);
  session.command();
  session.step(createRace(track, rosterFor(track.course, fieldPlan(12))), {
    steer: 0,
    action: false,
  });
  let race = createRace(track, rosterFor(track.course, fieldPlan(12)));
  const keyboard = createKeyboardInput(window);
  const held = new Set<string>();
  let sum = 0,
    mentor = 0,
    n = 0;
  try {
    for (; n < 300 / GAME.dt && race.phase === 'racing'; n++) {
      const keys: string[] = keysForLesson(session.inspect(race)).map((k: string) =>
        k === 'Space' ? ' ' : k,
      );
      for (const key of held)
        if (!keys.includes(key)) {
          window.dispatchEvent(new KeyboardEvent('keyup', { key }));
          held.delete(key);
        }
      for (const key of keys)
        if (!held.has(key)) {
          window.dispatchEvent(new KeyboardEvent('keydown', { key }));
          held.add(key);
        }
      const input = keyboard.poll(GAME.dt);
      sum += race.riders[0]!.v;
      mentor += race.riders[1]!.v;
      race = stepRace(race, { ...input, action: input.actionPressed }, track);
    }
    expect(race.phase).toBe('finished');
    console.log('ordinary', {
      playerKph: (sum / n) * 3.6,
      secondRiderKph: (mentor / n) * 3.6,
      seconds: n * GAME.dt,
    });
    console.log(
      'width limits',
      JSON.stringify(
        [665, 685, 710, 780, 803, 825].map((s) => ({
          s,
          capKph: widthCornerCap(track, s, 1, []) * 3.6,
        })),
      ),
    );
  } finally {
    keyboard.dispose();
  }
});

it.each(LESSONS.map((l) => l.id))(
  'keeps %s moving with Push and held steering, or offers retry',
  async (id) => {
    const track = (await compiledRegistry.load('early-birds'))!.build(1);
    for (const steer of [-1, 0, 1]) {
      const session = createSession(
        id,
        createProgress({ read: () => null, write: () => undefined }),
      );
      let race = session.reset(track, 1);
      let stall = 0;
      for (let tick = 0; tick < 25 / GAME.dt; tick++) {
        const phase = session.state.phase;
        if (phase === 'card') session.command();
        if (phase === 'nice' || phase === 'done' || session.state.id !== id) break;
        if (phase === 'retry') {
          session.command();
          session.step(race, { steer, action: false, push: true });
          expect(session.state).toMatchObject({ phase: 'card', card: 0 });
          break;
        }
        const before = race.riders[0]!.s;
        race = session.step(race, { steer, action: false, push: true });
        if (phase === 'live') {
          stall = race.riders[0]!.s - before < GAME.dt * 0.5 ? stall + GAME.dt : 0;
          expect(stall, `${id} steer=${steer} s=${before}`).toBeLessThan(3);
        }
      }
    }
  },
);
