import { expect, it } from 'vitest';
import game from '../../courses-src/early-birds/out/game.json';
import road from '../../courses-src/early-birds/out/road.json';
import { buildCompiledCourse, type CompiledGame } from '../track/courses/compiled';
import type { RoadFile } from '../courseDraft/types';
import { GAME } from '../game/config';
import { autopilot } from '../app/autopilot';
import { LESSONS } from './director';
import { createSession } from './session';
import { createProgress } from './progress';
import { trainingTrack } from './race';
import { centerLine, sweepLine } from './centerLine';
const source = buildCompiledCourse('early-birds', game as CompiledGame, road as RoadFile).build(1);
const control = { steer: 0, action: false };
it('inserts center line after boost and before move up, for ten lessons', () => {
  expect(LESSONS).toHaveLength(10);
  expect(LESSONS.slice(4, 7).map((l) => l.id)).toEqual(['boost', 'center-line', 'move-up']);
});
it('marks one deterministic straight only on the tutorial overlay', () => {
  const original = JSON.stringify(source);
  expect(centerLine(source)).toBeNull();
  const line = centerLine(trainingTrack(source))!;
  expect(line.to - line.from).toBe(40);
  expect(centerLine(trainingTrack(source))).toEqual(line);
  expect(
    source.samples
      .filter((p) => p.s >= line.from && p.s <= line.to)
      .every((p) => Math.abs(p.curvature) < 0.002),
  ).toBe(true);
  expect(JSON.stringify(source)).toBe(original);
});
it.each([
  [15, 1, 16, -1], // swept side crossing
  [0, 0, 40, 0], // crosses both ends in one step
  [9, 0.1, 11, 0.1], // nose entry
  [15, -1, 16, 1], // either side is solid
  [15, 1, 16, 0.6], // touching is a warning too
])('blocks a swept cone-line hit (%s,%s) to (%s,%s)', (s, d, nextS, nextD) => {
  const next = sweepLine({ from: 10, to: 30 }, { s, d }, { s: nextS, d: nextD });
  expect(next.hit).toBe(true);
  expect(next.s >= 10 && next.s <= 30 && Math.abs(next.d) < 0.6).toBe(false);
});
it.each([
  [0, 1, 5, -1],
  [31, 1, 40, -1],
  [11, 1, 29, 1],
])('allows movement outside the stretch or along its right side', (s, d, nextS, nextD) => {
  expect(sweepLine({ from: 10, to: 30 }, { s, d }, { s: nextS, d: nextD })).toEqual({
    s: nextS,
    d: nextD,
    hit: false,
  });
});
it('freezes, demonstrates with locked player controls, freezes explanation, then completes a real ride', () => {
  const session = createSession(
    'center-line',
    createProgress({ read: () => null, write: () => undefined }),
  );
  let race = session.reset(source, 42);
  expect(session.step(race, control)).toBe(race);
  session.command();
  race = session.step(race, control);
  expect(session.state.phase).toBe('demo');
  const start = race.riders[0]!;
  for (let i = 0; i < 20 / GAME.dt && session.state.phase === 'demo'; i++) {
    race = session.step(race, { steer: -1, action: true, push: true });
    if (session.state.phase === 'demo') {
      const player = race.riders[0]!;
      expect(player.s).toBeGreaterThan(start.s);
      expect(player.effort.matches).toBe(start.effort.matches);
      expect(player.pushing).toBe(false);
      expect(race.riders[1]!.s - player.s).toBeGreaterThanOrEqual(8);
      expect(race.riders[1]!.s - player.s).toBeLessThanOrEqual(15);
    }
  }
  expect(session.state).toMatchObject({ phase: 'card', card: 1 });
  expect(session.step(race, control)).toBe(race);
  session.command();
  race = session.step(race, control);
  expect(session.state.phase).toBe('live');
  for (let i = 0; i < 30 / GAME.dt && session.state.phase === 'live'; i++)
    race = session.step(race, autopilot(source, race, 1));
  expect(session.state.phase).toBe('nice');
});
it('warns on player contact without penalty; every rider is stopped by the stretch', () => {
  const session = createSession(
    'center-line',
    createProgress({ read: () => null, write: () => undefined }),
  );
  let race = session.reset(source, 42);
  session.command();
  race = session.step(race, control);
  for (let i = 0; i < 20 / GAME.dt && session.state.phase === 'demo'; i++)
    race = session.step(race, control);
  session.command();
  race = session.step(race, control);
  const line = centerLine(trainingTrack(source))!;
  race = {
    ...race,
    riders: race.riders.map((r, i) => ({
      ...r,
      s: line.from + 10 + i * 3,
      d: 0.601,
      profile: { ...r.profile, lane: -1 },
    })),
  };
  const penalties = race.riders.map((r) => r.penalty);
  for (let i = 0; i < 30; i++) race = session.step(race, { steer: -1, action: false });
  expect(session.state.memory.warning).toBeGreaterThan(0);
  expect(race.riders.every((r) => r.d >= 0.6)).toBe(true);
  expect(race.riders.some((r) => 'hit' in r)).toBe(false);
  expect(race.riders.map((r) => r.penalty)).toEqual(penalties);
  expect(race.moto.watching).toBe(true);
  expect(Math.abs(race.moto.s - race.riders[0]!.s)).toBeLessThan(5);
});
it('keeps the physical end cones solid before the rider center reaches the first cone', () => {
  const line = { from: 10, to: 30 };
  expect(sweepLine(line, { s: 9, d: 0 }, { s: 9.9, d: 0 }).hit).toBe(true);
  expect(sweepLine(line, { s: 31, d: 0 }, { s: 30.1, d: 0 }).hit).toBe(true);
});
it('leaves the cup and boost teaching areas clear of the solid line', () => {
  const track = trainingTrack(source);
  const pad = track.course.pieces.find((p) => p.kind === 'pad');
  if (pad?.kind !== 'pad') throw Error('Missing pad');
  expect(centerLine(track)!.from).toBeGreaterThan(pad.to + 10);
});
it.each([
  { d: -1, offRoad: false },
  { d: 10, offRoad: true },
])('does not credit a ride around the wrong side or off the road: %j', async (patch) => {
  const { beginLesson, tickLesson } = await import('./director');
  const { setupLesson, observe } = await import('./race');
  const track = trainingTrack(source),
    line = centerLine(track)!;
  const race = setupLesson(
    track,
    LESSONS.find((l) => l.id === 'center-line')!,
    42,
  );
  const initial = observe(race, track);
  const state = { ...beginLesson(LESSONS, 'center-line', initial), phase: 'live' as const };
  const observation = (s: number, d: number, offRoad: boolean, time: number) =>
    observe(
      { ...race, time, riders: [{ ...race.riders[0]!, s, d, offRoad }, ...race.riders.slice(1)] },
      track,
    );
  const ridden = tickLesson(LESSONS, state, observation(line.from + 20, patch.d, patch.offRoad, 1));
  expect(tickLesson(LESSONS, ridden, observation(line.to + 2, 1, false, 2)).phase).toBe('retry');
});
