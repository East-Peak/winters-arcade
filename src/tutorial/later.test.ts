import { TUTORIAL_COPY } from '../ui/copy';
import { GAME } from '../game/config';
import { autopilot } from '../app/autopilot';
import { expect, it } from 'vitest';
import game from '../../courses-src/early-birds/out/game.json';
import road from '../../courses-src/early-birds/out/road.json';
import { buildCompiledCourse, type CompiledGame } from '../track/courses/compiled';
import type { RoadFile } from '../courseDraft/types';
import { createRace, stepRace } from '../game/race';
import { fieldPlan } from '../game/field';
import { rosterFor } from '../game/roster';
import { beginLesson, advanceLesson, tickLesson, LESSONS, type Observation } from './director';
import { createSession } from './session';
import { createProgress, parseProgress } from './progress';
const track = buildCompiledCourse('early-birds', game as CompiledGame, road as RoadFile).build(3);
const sample = (patch: Partial<Observation> = {}): Observation => ({
  time: 0,
  d: 1,
  steer: 0,
  speed: 10,
  gained: false,
  attack: false,
  boosted: false,
  onWheel: true,
  legs: 1,
  pushing: false,
  easing: false,
  place: 2,
  s: 20,
  corner: 100,
  cornerId: null,
  crashed: false,
  finished: false,
  finishTime: null,
  racing: true,
  ...patch,
});
function start(id: string, initial = sample()) {
  return advanceLesson(LESSONS, beginLesson(LESSONS, id, initial), initial);
}
it('adds corners, sprint, then graduation after moving up', () => {
  expect(LESSONS.slice(-3).map((l) => l.id)).toEqual(['corners', 'sprint', 'graduation']);
});
it('counts two distinct whole corners, not starting inside, repeated samples or lost wheels', () => {
  let s = start('corners', sample({ cornerId: 100 }));
  s = tickLesson(LESSONS, s, sample({ time: 1 }));
  expect(s.progress).toBe(0);
  const step = (time: number, cornerId: number | null, patch: Partial<Observation> = {}) => {
    s = tickLesson(LESSONS, s, sample({ time, cornerId, ...patch }));
  };
  step(2, 200);
  step(3, 200);
  step(4, null);
  expect(s.progress).toBe(0.5);
  step(5, 200);
  step(6, null);
  expect(s.progress).toBe(0.5);
  step(7, 300, { onWheel: false });
  step(8, 300);
  step(9, null);
  expect(s.progress).toBe(0);
  step(10, 400);
  step(11, null);
  step(12, 500, { crashed: true });
  step(13, null);
  expect(s.progress).toBe(0);
  step(14, 600);
  step(15, null);
  step(16, 700);
  step(17, null);
  expect(s.phase).toBe('nice');
});
it('requires an actual top-three sprint finish, allows another lap after a lower finish and retries DQ', () => {
  const s = start('sprint');
  expect(tickLesson(LESSONS, s, sample({ time: 1, place: 1 })).phase).toBe('live');
  expect(
    tickLesson(
      LESSONS,
      s,
      sample({ time: 1, place: 3, finished: true, finishTime: 1, racing: false }),
    ).phase,
  ).toBe('nice');
  expect(
    tickLesson(
      LESSONS,
      s,
      sample({ time: 1, place: 4, finished: true, finishTime: 1, racing: false }),
    ).phase,
  ).toBe('live');
  expect(tickLesson(LESSONS, s, sample({ time: 1, racing: false })).phase).toBe('retry');
});
it('graduation accepts any genuine finish and preserves its classification through NICE', () => {
  const s = start('graduation');
  const finished = tickLesson(
    LESSONS,
    s,
    sample({ time: 120, place: 9, finished: true, finishTime: 119.98, racing: false }),
  );
  expect(finished.phase).toBe('nice');
  expect(finished.memory).toMatchObject({ finishPlace: 9, finishTime: 119.98 });
  expect(tickLesson(LESSONS, finished, sample({ time: 122 }))).toMatchObject({
    phase: 'done',
    memory: finished.memory,
  });
});
it('graduation starts exactly the ordinary twelve-rider three-lap race and uses standard AI', () => {
  const session = createSession(
    'graduation',
    createProgress({ read: () => null, write: () => undefined }),
  );
  const race = session.reset(track, 42);
  const normal = createRace(track, rosterFor(track.course, fieldPlan(12)));
  expect(race).toEqual(normal);
  session.command();
  expect(session.step(race, { steer: 0, action: false })).toBe(race);
  expect(session.step(race, { steer: 0, action: false })).toEqual(
    stepRace(normal, { steer: 0, action: false }, track),
  );
});
it('validates persisted graduation classification and retains legacy saves', () => {
  expect(
    parseProgress(
      '{"version":1,"current":"graduation","completed":[],"skipped":[],"graduation":{"place":8,"time":123.4}}',
    ).graduation,
  ).toEqual({ place: 8, time: 123.4 });
  for (const graduation of [
    { place: 0, time: 1 },
    { place: 13, time: 1 },
    { place: 2, time: -1 },
  ])
    expect(parseProgress(JSON.stringify({ version: 1, graduation })).graduation).toBeUndefined();
  expect(parseProgress('{"version":1,"current":"draft","completed":["line"]}')).toMatchObject({
    current: 'draft',
    completed: ['line'],
  });
});

it.each(['corners', 'sprint', 'graduation'])(
  'completes %s in a controlled real-physics ride',
  (id) => {
    const progress = createProgress({ read: () => null, write: () => undefined });
    const session = createSession(id, progress);
    let race = session.reset(track, 42);
    session.command();
    race = session.step(race, { steer: 0, action: false });
    for (let i = 0; i < 900 / GAME.dt && session.state.phase === 'live'; i++) {
      const player = race.riders[0]!;
      const mentor = race.riders[1]!;
      const gap = mentor.s - player.s;
      race = session.step(race, {
        ...autopilot(track, race, id === 'corners' ? mentor.d : -1.4),
        ease: id === 'corners' && gap < 3.5,
        push: id === 'corners' ? gap > 6 : true,
        action: id !== 'corners' && player.s > track.length * (id === 'graduation' ? 3 : 1) - 150,
      });
    }
    expect(
      session.state.phase,
      JSON.stringify({ state: session.state, riders: race.riders.map((r) => [r.s, r.d, r.v]) }),
    ).toBe('nice');
    if (id === 'sprint') expect(race.phase).toBe('racing');
    if (id === 'graduation') {
      expect(race.phase).toBe('finished');
      expect(progress.get().completed).toContain('graduation');
      expect(progress.get().graduation).toEqual({
        place: session.state.memory.finishPlace,
        time: session.state.memory.finishTime,
      });
      expect(race.riders[0]!.s).toBeGreaterThan(track.length * 2.9);
    }
  },
  20000,
);

it('formats the real finish time without a sixty-second field', () => {
  expect(TUTORIAL_COPY.result(3, 119.999)).toBe('PLACE 3 OF 12 · 2:00.0');
});
