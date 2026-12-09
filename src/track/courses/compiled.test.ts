import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { draftShape } from '../../test/courseShapes';
import { buildCompiledCourse, createCompiledRegistry } from './compiled';
import { courseDefinition, COURSE_IDS, PICKER_ORDER, COURSES_WITH_TARGETS } from '.';
import { WINTERS_COURSE } from './winters';
import { SLICE_COURSE } from './slice';
import { BERKELEY_COURSE } from './berkeley';
import { PESCADERO_COURSE } from './pescadero';

it('keeps the four shipped frozen definitions byte-for-byte', () => {
  const originals = [SLICE_COURSE, WINTERS_COURSE, BERKELEY_COURSE, PESCADERO_COURSE];
  expect(COURSE_IDS.map((id) => courseDefinition(id))).toEqual(originals);
  expect(originals.every(Object.isFrozen)).toBe(true);
  expect(
    originals.map((c) => createHash('sha256').update(JSON.stringify(c)).digest('hex')),
  ).toEqual([
    'ef957ff052d3f75d19950560120fce5ea775bc5112f0ecc1be2204328976a9e9',
    'c52beec2810676ee615965eb63173229edd263ad479724b96d66d5eb15bfa367',
    '05409946feb8de8ed7a5691c1b449c1017a70131e1d2ed282f4f46623f56c4f7',
    '75d5deeed5b072d089ad3b5a80beb34b758a268f9c3c584785634d38f1209504',
  ]);
});

it('does not publish inspection courses', () => {
  expect(COURSE_IDS).toEqual(['slice', 'winters', 'berkeley', 'pescadero']);
  expect(PICKER_ORDER).toEqual(['winters', 'slice', 'berkeley', 'pescadero']);
  expect(COURSES_WITH_TARGETS).toEqual(['slice', 'winters']);
});

describe.each(['criterium', 'out-and-back', 'point-to-point'] as const)('%s', (shape) => {
  it('builds the actual compiler output with provisional settings', () => {
    const { game, road } = draftShape(shape);
    const result = buildCompiledCourse(shape, game, road);
    expect(result.course.id).toBe(shape);
    expect(result.course.laps).toBe(shape === 'criterium' ? 3 : 1);
    expect(result.course.kind).toBe(game.kind);
    expect(result.course.shape).toBe(game.shape);
    expect(Boolean(result.course.loop)).toBe(shape === 'criterium');
    expect(result.build(1).samples.every((s) => Object.values(s).every(Number.isFinite))).toBe(
      true,
    );
    expect(result.course.decisive ?? null).toEqual(game.decisive);
    if (shape === 'criterium') expect(result.course.taper).toBeUndefined();
  });
});

it('honors supplied starts, lessons, winds and circuit laps', () => {
  const { game, road } = draftShape('criterium');
  const input = {
    ...game,
    laps: 10,
    start: { speed: 8, leaderS: 10, rowGap: 2, legs: 1 },
    lesson: { freeUntil: 0, quietUntil: 0 },
    winds: [{ wind: { from: 90, speed: 2 }, weight: 1 }],
  };
  expect(buildCompiledCourse('crit', input, road).course).toMatchObject({
    start: input.start,
    lesson: input.lesson,
    laps: 10,
    winds: input.winds,
  });
});

it('discovers paired fixture files lazily, caches requests and ignores partial output', async () => {
  const { game, road } = draftShape('criterium');
  const loadGame = vi.fn(async () => game);
  const loadRoad = vi.fn(async () => road);
  const registry = createCompiledRegistry(
    { '/fixture/crit/out/game.json': loadGame, '/fixture/partial/out/game.json': loadGame },
    { '/fixture/crit/out/road.json': loadRoad },
  );
  expect(registry.ids).toEqual(['crit']);
  expect(loadGame).not.toHaveBeenCalled();
  expect(await registry.load('missing')).toBeUndefined();
  const [a, b] = await Promise.all([registry.load('crit'), registry.load('crit')]);
  expect(a).toBe(b);
  expect(loadGame).toHaveBeenCalledTimes(1);
  expect(loadRoad).toHaveBeenCalledTimes(1);
});

it('discovers real paired JSON in a fixture folder through lazy Vite globs', async () => {
  const games = import.meta.glob<import('./compiled').CompiledGame>('./fixtures/*/out/game.json', {
    import: 'default',
  });
  const roads = import.meta.glob<import('../../courseDraft/types').RoadFile>(
    './fixtures/*/out/road.json',
    { import: 'default' },
  );
  const registry = createCompiledRegistry(games, roads);
  expect(registry.ids).toEqual(['ready']);
  expect((await registry.load('ready'))?.course.labels.choice.name).toBe('Fixture course');
});

it('rejects malformed compiled output before it can become a world', () => {
  const { game, road } = draftShape('criterium');
  expect(() => buildCompiledCourse('bad', { ...game, pieces: [] }, road)).toThrow(/finish/);
});
