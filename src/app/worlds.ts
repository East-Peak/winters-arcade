import { courseOutlineShape } from '../track/courses';
/**
 * The course-bound half of the page's wiring: the world (track, readouts, HUD painter, reactions,
 * probe course) built for a course, how it is swapped on a switch (the readouts take the old ones'
 * place on the page, and the scene is told to load the new course), and the ports the stage, the
 * pause menu and the game hold, which always reach the live world. `main.ts` and the tests wire
 * the same thing.
 */
import { leaderFreeTrack } from '../game/leaderFree';
import { probeCourse } from '../game/probe';
import type { GameScene } from '../render/scene';
import { courseRoad, loadTrack, type CourseId, type Track } from '../track';
import type { Hud } from '../ui/hud';
import { createReadouts, type Readouts } from '../ui/readouts';
import { createCourseSwitch, type CourseBound, type CourseSwitch } from './courseWorld';
import { padTest } from './bodyController';
import { createHudPainter, type HudPainter, type HudPaintDeps } from './hudPaint';
import { createRaceReactions, type RaceReactions } from './raceEffects';

/** Everything bound to a course, built together and replaced together. */
export interface World extends CourseBound {
  readonly track: Track;
  readonly readouts: Readouts;
  readonly painter: HudPainter;
  readonly reactions: RaceReactions;
  readonly probed: ReturnType<typeof probeCourse>;
  /** Is a place on one of this course's launch pads? */
  readonly padAt: (s: number) => boolean;
}

export interface WorldDeps {
  transformTrack?: (track: Track) => Track;
  leaderFree?: boolean;
  /** CSS colours by kit, for the readouts. */
  kits: readonly string[];
  /** CSS trim colours by kit, drawn under the jersey color on the readouts' dots. */
  trims?: readonly string[];
  hud: Hud;
  touch: HudPaintDeps['touch'];
  audio: HudPaintDeps['audio'];
  now(): number;
  /** The scene, once it exists (it is made after the banner font is ready). */
  scene(): Pick<GameScene, 'loadCourse'> | null;
}

export interface Worlds {
  readonly world: CourseSwitch<World>;
  readonly readoutsPort: Pick<Readouts, 'setVisible' | 'reset' | 'pause' | 'resume'>;
  readonly reactions: RaceReactions;
}

export function createWorlds(deps: WorldDeps, initial: CourseId, initialLaps = 1): Worlds {
  const build = (courseId: CourseId, laps: number): World => {
    const source = leaderFreeTrack(loadTrack(courseId, laps), deps.leaderFree);
    const track = deps.transformTrack?.(source) ?? source;
    const readouts = createReadouts({
      track,
      loop: courseRoad(courseId),
      outlineShape: courseOutlineShape(courseId),
      kits: deps.kits,
      ...(deps.trims && { trims: deps.trims }),
    });
    readouts.setVisible(false);
    return {
      courseId,
      laps,
      track,
      readouts,
      painter: createHudPainter({
        track,
        hud: deps.hud,
        touch: deps.touch,
        readouts,
        audio: deps.audio,
        now: deps.now,
      }),
      reactions: createRaceReactions(track),
      probed: probeCourse(track),
      padAt: padTest(track),
    };
  };
  const world = createCourseSwitch<World>(
    {
      build,
      mount(next, previous) {
        if (!previous) return;
        // The new readouts take the old one's place on the page, shown or hidden as it was.
        next.readouts.setVisible(!previous.readouts.root.hidden);
        previous.readouts.root.replaceWith(next.readouts.root);
        deps.scene()?.loadCourse(next.track);
      },
      dispose: (old) => old.readouts.dispose(),
    },
    initial,
    initialLaps,
  );
  return {
    world,
    readoutsPort: {
      setVisible: (visible) => world.current.readouts.setVisible(visible),
      reset: () => world.current.readouts.reset(),
      pause: () => world.current.readouts.pause(),
      resume: () => world.current.readouts.resume(),
    },
    reactions: {
      react: (event, race) => world.current.reactions.react(event, race),
      coach: (race) => world.current.reactions.coach(race),
      coachPress: (race, pressed) => world.current.reactions.coachPress(race, pressed),
      reset: () => world.current.reactions.reset(),
    },
  };
}
