import { AI } from '../game/ai';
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
import { setupLesson, observe, stepTraining, trainingTrack, MENTOR_KIT } from './race';
const original = buildCompiledCourse('early-birds', game as CompiledGame, road as RoadFile).build(
  1,
);
const track = trainingTrack(original);
it('uses a local track overlay and six real riders, without altering the source', () => {
  const before = JSON.stringify(original);
  for (const lesson of LESSONS.filter((l) => l.id !== 'graduation')) {
    const race = setupLesson(track, lesson, 42);
    expect(race.riders).toHaveLength(6);
    expect(race.riders[1]!.profile.name).toBe('Mentor');
    expect(race.riders[0]!.effort.legs).toBe(lesson.setup.legs);
    expect(race.riders[0]!.s).toBeGreaterThanOrEqual(0);
    expect(observe(race, track).place).toBe(
      lesson.id === 'wind' ? 1 : lesson.id === 'move-up' ? 6 : 2,
    );
  }
  expect(JSON.stringify(original)).toBe(before);
  expect(track.course.tactics).toBe(false);
  expect(MENTOR_KIT.jersey).not.toBe(MENTOR_KIT.shorts);
});
it('is deterministic; paced mentor keeps the wheel lesson possible with real draft physics', () => {
  const ride = () => {
    let r = setupLesson(track, LESSONS[0]!, 42);
    let sheltered = 0;
    let maxSpeed = 0;
    for (let i = 0; i < 12 / GAME.dt; i++) {
      r = stepTraining(r, autopilot(track, r, r.riders[1]!.d), track);
      if (observe(r, track).onWheel) sheltered += GAME.dt;
      maxSpeed = Math.max(maxSpeed, ...r.riders.slice(1).map((r) => r.v));
    }
    return { r, sheltered, maxSpeed };
  };
  const a = ride();
  expect(a).toEqual(ride());
  expect(a.sheltered).toBeGreaterThan(10);
  expect(a.maxSpeed).toBeLessThanOrEqual(16.01);
  expect(Math.abs(a.r.riders[1]!.s - a.r.riders[0]!.s)).toBeLessThan(10);
});
it('observes real shelter, rather than rewarding proximity off-road or alongside', () => {
  const r = setupLesson(track, LESSONS[0]!, 1);
  const player = r.riders[0]!;
  const change = (d: number, offRoad = false) => ({
    ...r,
    riders: [{ ...player, d, offRoad }, ...r.riders.slice(1)],
  });
  expect(observe(change(r.riders[1]!.d), track).onWheel).toBe(true);
  expect(observe(change(3.4), track).onWheel).toBe(false);
  expect(observe(change(r.riders[1]!.d, true), track).onWheel).toBe(false);
});

it.each(['line', 'draft', 'wind', 'matches', 'boost', 'move-up'])(
  'a real controlled ride can complete %s',
  (id) => {
    const session = createSession(id, createProgress({ read: () => null, write: () => undefined }));
    let r = session.reset(original, 42);
    while (session.state.phase === 'card') {
      session.command();
      r = session.step(r, { steer: 0, action: false });
    }
    for (let i = 0; i < 90 / GAME.dt && session.state.phase === 'live'; i++) {
      const mentor = r.riders[1]!;
      const memory = session.state.memory;
      const lane =
        id === 'matches'
          ? -1.4
          : id === 'line' && memory.left !== 1
            ? mentor.d - 0.6
            : id === 'line' && memory.right !== 1
              ? mentor.d + 0.6
              : id === 'move-up'
                ? -1.4
                : mentor.d;
      const control = autopilot(track, r, lane);
      r = session.step(r, {
        ...control,
        action:
          id === 'matches'
            ? memory.earned === 1 && memory.burned !== 1
            : id === 'boost' && memory.burned !== 1,
        push: (id === 'wind' && memory.drained !== 1) || id === 'move-up',
        ease: id === 'wind' && memory.drained === 1,
      });
    }
    expect(
      session.state.phase,
      JSON.stringify({
        state: session.state,
        positions: r.riders.map((p) => [p.s, p.d, p.v, p.effort.legs]),
      }),
    ).toBe('nice');
  },
);

it('adds the same deterministic teaching cup and pad only to the local overlay', () => {
  const overlay = trainingTrack(original);
  expect(overlay).toEqual(trainingTrack(overlay));
  expect(overlay.course.pieces.some((p) => p.id === 'tutorial-cup')).toBe(true);
  expect(overlay.course.pieces.some((p) => p.id === 'tutorial-pad')).toBe(true);
  expect(original.course.pieces.some((p) => p.id.startsWith('tutorial-'))).toBe(false);
});

it.each(LESSONS.filter((l) => l.id !== 'graduation'))(
  'pack waits for a stopped player in $id',
  (lesson) => {
    let race = setupLesson(track, lesson, 42);
    const start = race.riders[0]!.s;
    const stoppingDistance = Math.max(...race.riders.map((r) => r.v ** 2 / (2 * AI.brakeDecel)));
    const initialLead = Math.max(...race.riders.map((r) => r.s - start));
    for (let i = 0; i < 20 / GAME.dt; i++) {
      race = { ...race, riders: [{ ...race.riders[0]!, s: start, v: 0 }, ...race.riders.slice(1)] };
      race = stepTraining(race, { steer: 0, action: false }, track);
    }
    expect(race.riders[0]!.s - start).toBeLessThan(0.01);
    expect(Math.max(...race.riders.map((r) => r.s - start))).toBeLessThanOrEqual(
      Math.max(15, initialLead + stoppingDistance + 0.2),
    );
  },
);

it('gives the training pack distinct jerseys, preserving player and unique white Mentor', async () => {
  const { trainingKits } = await import('./kits');
  const { KITS } = await import('../render/palette');
  const kits = trainingKits(KITS);
  expect(kits[0]).toEqual(KITS[0]);
  expect(kits[1]).toEqual(MENTOR_KIT);
  expect(new Set(kits.map((k) => k.jersey)).size).toBe(kits.length);
  expect(KITS[1]).not.toEqual(MENTOR_KIT);
});

it('keeps pack jerseys distinct from every selectable player jersey', async () => {
  const { trainingKits } = await import('./kits');
  const { KITS } = await import('../render/palette');
  const { RACER_ROWS } = await import('../render/playerAppearance');
  const { colorDistance } = await import('../render/kits');
  for (const choice of RACER_ROWS.find((row) => row.key === 'jersey')!.options) {
    const player = { ...KITS[0]!, jersey: choice.value as number };
    const kits = trainingKits(KITS, player);
    expect(kits[0]).toEqual(player);
    for (const kit of kits.slice(2)) {
      expect(Number.isFinite(kit.jersey)).toBe(true);
      expect(colorDistance(kit.jersey, player.jersey)).toBeGreaterThan(25);
    }
  }
});
