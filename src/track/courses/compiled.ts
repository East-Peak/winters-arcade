import type { GameCourseData } from '../../courseDraft/adapt';
import { buildCompiledTrack } from '../../courseDraft/build';
import type { RoadFile } from '../../courseDraft/types';
import { freezeCourse, validateCourse, type CourseDefinition } from '../course';
import type { Track } from '../types';

/** Optional race settings may be supplied by future compiler output; otherwise inspection is provisional. */
export type CompiledGame = GameCourseData &
  Partial<Pick<CourseDefinition, 'start' | 'lesson' | 'laps' | 'winds' | 'taper'>>;

export interface CompiledCourse {
  readonly course: CourseDefinition & Pick<CompiledGame, 'kind' | 'shape'>;
  readonly road: RoadFile;
  readonly outlineShape: 'loop' | 'out-and-back' | 'point-to-point';
  build(laps: number): Track;
}

/** One adapter for every draft, including precise criterium and separated out-and-back geometry. */
export function buildCompiledCourse(
  id: string,
  game: CompiledGame,
  road: RoadFile,
): CompiledCourse {
  const loop =
    game.shape !== 'point-to-point' &&
    game.shape !== 'out-and-back' &&
    game.outlineClosed !== false;
  const length = game.sectors.at(-1)?.gameEnd ?? 0;
  const feed = game.pieces.find((p) => p.kind === 'feed');
  const finish = game.pieces.find((p) => p.kind === 'finish');
  const taper =
    game.taper ??
    (feed && finish && feed.end < finish.at
      ? {
          fullUntil: { piece: feed.id, mark: 'end' as const },
          zeroAt: { piece: finish.id },
        }
      : undefined);
  const course = freezeCourse({
    id,
    ...(game.kind && { kind: game.kind }),
    ...(game.shape && { shape: game.shape }),
    labels: {
      stage: game.stage,
      blurb: game.blurb,
      choice: { name: game.about.event, length: 'Inspection' },
      card: game.card,
      about: game.about,
    },
    start: game.start ?? { speed: 12, leaderS: Math.min(26, length / 4), rowGap: 3.4, legs: 1 },
    lesson: game.lesson ?? {
      freeUntil: Math.min(300, length / 4),
      quietUntil: Math.min(300, length / 4),
    },
    laps: loop ? (game.laps ?? (game.kind === 'criterium' ? 3 : 1)) : 1,
    ...(loop && { loop: {} }),
    ...(taper && { taper }),
    winds: game.winds ?? [{ wind: { from: 0, speed: 0 }, weight: 1 }],
    tactics: true,
    ...(game.decisive && { decisive: game.decisive }),
    sectors: game.sectors,
    pieces: game.pieces,
    water: game.water,
  });
  validateCourse(course);
  const build = (laps: number) =>
    buildCompiledTrack(road, game, {
      step: 5,
      roadWidth: 7,
      course: laps === course.laps ? course : freezeCourse({ ...course, laps }),
    });
  // Reject bad geometry before admitting a draft to the synchronous game registry.
  build(course.laps);
  return {
    course,
    road,
    outlineShape: game.shape ?? (game.outlineClosed === false ? 'point-to-point' : 'loop'),
    build,
  };
}

type Loaders<T> = Record<string, () => Promise<T>>;

/** Discovery uses paths alone. Neither listing nor an unknown id reads any course data. */
export function createCompiledRegistry(games: Loaders<CompiledGame>, roads: Loaders<RoadFile>) {
  const pairs = new Map<
    string,
    { game: () => Promise<CompiledGame>; road: () => Promise<RoadFile> }
  >();
  for (const [path, game] of Object.entries(games)) {
    const match = /\/([^/]+)\/out\/game\.json$/.exec(path);
    const road = roads[path.replace(/game\.json$/, 'road.json')];
    if (match && road) pairs.set(match[1]!, { game, road });
  }
  const pending = new Map<string, Promise<CompiledCourse>>();
  return {
    ids: [...pairs.keys()].sort(),
    load(id: string): Promise<CompiledCourse | undefined> {
      const pair = pairs.get(id);
      if (!pair) return Promise.resolve(undefined);
      let promise = pending.get(id);
      if (!promise) {
        promise = Promise.all([pair.game(), pair.road()]).then(([game, road]) =>
          buildCompiledCourse(id, game, road),
        );
        pending.set(id, promise);
        void promise.catch(() => pending.delete(id));
      }
      return promise;
    },
  };
}
