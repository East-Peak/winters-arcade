// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { AudioPort } from '../audioPort';
import { createRace } from '../game/race';
import { probeState } from '../game/probe';
import { GameScene } from '../render/scene';
import { courseRoad, loadTrack, pieces, raceDistance, type CourseId } from '../track';
import { createHud } from '../ui/hud';
import { createReadouts } from '../ui/readouts';
import type { PauseHandlers, ScreenHandlers } from '../ui/screens';
import { createGame, type GameView } from './game';
import { createWorlds } from './worlds';

// jsdom has no WebGL: the renderer is a stand-in that accepts every call. Everything else in
// the scene (the ground, road, scenery, cups, the camera) is real.
vi.mock('three', async (original) => {
  const three = await original<typeof import('three')>();
  class StubRenderer {
    info = { render: { triangles: 0, calls: 0 } };
    setPixelRatio(): void {}
    setSize(): void {}
    render(): void {}
    dispose(): void {}
  }
  return { ...three, WebGLRenderer: StubRenderer };
});

const IDS: readonly CourseId[] = ['winters', 'slice', 'berkeley', 'pescadero'];
const cups = (id: CourseId): number => pieces(loadTrack(id).course, 'cup').length;
/** How many points the gold of a fresh minimap has: a mark of which course a readout was built for. */
const goldPoints = (id: CourseId): number => {
  const readouts = createReadouts({ track: loadTrack(id), loop: courseRoad(id), kits: ['#f00'] });
  return readouts.root.querySelector('.wr-map-slice')!.getAttribute('points')!.split(' ').length;
};

/** The real wiring of main.ts (worlds, scene, game), with the page's outside faked. */
function wire(leaderFree = false) {
  const hud = createHud();
  const painted: unknown[] = [];
  hud.update = ((view: unknown) => painted.push(view)) as typeof hud.update;
  const stage = document.createElement('div');
  document.body.replaceChildren(stage);
  let scene: GameScene | null = null;
  const { world, readoutsPort, reactions } = createWorlds(
    {
      leaderFree,
      kits: ['#f00', '#0f0', '#00f', '#ff0', '#0ff', '#f0f'],
      hud,
      touch: { setAction: () => undefined },
      audio: { setTerrain: () => undefined, setSection: () => undefined },
      now: () => 0,
      scene: () => scene,
    },
    'winters',
  );
  stage.append(world.current.readouts.root);
  scene = new GameScene(document.createElement('canvas'), world.current.track, {
    riderCount: 6,
    bales: { lateral: 4.95, spacing: 3, wall: 4.2 },
    font: 'sans-serif',
  });

  const handlers: { screen?: ScreenHandlers; pause?: PauseHandlers } = {};
  let muted = false;
  const audio: AudioPort = {
    start: () => Promise.resolve(false),
    startMusic: () => undefined,
    stopMusic: () => undefined,
    setTerrain: () => undefined,
    setHurry: () => undefined,
    heartbeat: () => undefined,
    hush: () => undefined,
    setSection: () => undefined,
    event: () => undefined,
    setMuted: (m) => void (muted = m),
    setTune: () => undefined,
    setMusicOff: () => undefined,
    musicOff: false,
    setPaused: () => undefined,
    silenced: false,
    get muted() {
      return muted;
    },
  };
  const view: GameView = {
    title: (h) => void (handlers.screen = h),
    race: () => readoutsPort.reset(),
    pauseMenu: (h) => void (handlers.pause = h),
    racing: () => undefined,
    finished: () => undefined,
    podium: () => undefined,
    results: () => undefined,
  };
  const game = createGame({
    touch: false,
    courses: IDS.map((id) => ({ id, labels: loadTrack(id).course.labels })),
    initialCourse: world.current.courseId,
    activate: (id) => void world.activate(id),
    bests: { record: (_id, seconds) => ({ best: seconds, isNew: true }) },
    newRace: () => createRace(world.current.track),
    advance: (race) => race,
    autopilot: () => ({ steer: 0, action: false }),
    finalTable: () => [],
    reactions,
    audio,
    tracker: { track: () => undefined },
    bubble: {
      canArgue: false,
      argue: () => false,
      yell: () => undefined,
      release: () => undefined,
    },
    presenter: {
      present: () => undefined,
      cancel: () => undefined,
      pause: () => undefined,
      resume: () => undefined,
    },
    now: () => 0,
    input: { flush: () => undefined },
    pausables: [readoutsPort],
    view,
    after: () => () => undefined,
    toggleSound: () => undefined,
    onSoundChange: () => () => undefined,
    music: {
      off: () => false,
      label: () => 'Music',
      cycle: () => undefined,
      tuneFor: (own) => own,
      onChange: () => () => undefined,
    },
  });
  game.showTitle();

  /** What every part of the page says its course is, right now. */
  const identities = (): Record<string, unknown> => {
    const { track, probed, readouts } = world.current;
    const probe = probeState('racing', game.race, track, probed);
    return {
      world: world.current.courseId,
      scene: scene?.courseBuild?.course,
      race: game.race.pickups.length,
      probe: probe.courseId,
      probeLap: probe.course.raceDistance,
      hud: readouts.root.querySelector('.wr-map-slice')!.getAttribute('points')!.split(' ').length,
      page: stage.querySelectorAll('.wr-map').length,
    };
  };
  const expected = (id: CourseId): Record<string, unknown> => ({
    world: id,
    scene: id,
    race: cups(id),
    probe: id,
    probeLap: raceDistance(loadTrack(id).course),
    hud: goldPoints(id),
    page: 1,
  });
  return { world, game, handlers, identities, expected, scene: () => scene };
}

describe('one course in the scene, the HUD, the race and the probe, through the real wiring', () => {
  it('starts as the course remembered', () => {
    const { identities, expected } = wire();
    expect(identities()).toEqual(expected('winters'));
  });

  it('goes full, slice, full, then restarts and quits and reselects', () => {
    const { game, handlers, identities, expected } = wire();
    const pick = (id: CourseId): void => {
      handlers.screen!.onStart(id);
      expect(game.screen).toBe('racing');
      expect(identities(), `after starting ${id}`).toEqual(expected(id));
    };
    pick('winters');
    game.pause();
    handlers.pause!.onQuit();
    expect(identities(), 'back on the title').toEqual(expected('winters'));

    pick('slice');
    game.pause();
    handlers.pause!.onRestart();
    expect(identities(), 'after a restart on the slice').toEqual(expected('slice'));

    game.pause();
    handlers.pause!.onQuit();
    pick('winters');
    expect(identities(), 'full again').toEqual(expected('winters'));

    game.pause();
    handlers.pause!.onRestart();
    expect(identities(), 'after a restart on the full lap').toEqual(expected('winters'));
  });

  it.each(['berkeley', 'pescadero'] as const)(
    'goes to %s and back: its own road under the minimap, its own pieces in the race',
    (id) => {
      const { game, handlers, identities, expected } = wire();
      handlers.screen!.onStart(id);
      expect(game.screen).toBe('racing');
      // This wiring activates a course over one lap (its default is two): the probe rides one.
      expect(identities()).toEqual({
        ...expected(id),
        probeLap: raceDistance(loadTrack(id, 1).course),
      });
      expect(goldPoints(id)).not.toBe(goldPoints('winters'));
      game.pause();
      handlers.pause!.onQuit();
      handlers.screen!.onStart('winters');
      expect(identities()).toEqual(expected('winters'));
    },
  );

  it('tells the scene to load the course it is switched to, and the identity check notices if it did not', () => {
    const { game, handlers, identities, expected, scene } = wire();
    const loaded = vi.spyOn(scene()!, 'loadCourse');
    handlers.screen!.onStart('slice');
    expect(loaded).toHaveBeenCalledTimes(1);
    expect(loaded.mock.calls[0]![0].course.id).toBe('slice');
    expect(identities()).toEqual(expected('slice'));
    // The same wiring with that call taken out: the scene is left on the old course, and the
    // check that compares every part to the course asked for sees it.
    loaded.mockImplementation(() => undefined);
    game.pause();
    handlers.pause!.onQuit();
    handlers.screen!.onStart('winters');
    expect(identities().scene).toBe('slice');
    expect(identities()).not.toEqual(expected('winters'));
  });
});

it('keeps the leader play-test on across course and lap changes', () => {
  const { world } = wire(true);
  expect(world.current.track.course.tactics).toBe(true);
  world.activate('slice', 1);
  expect(world.current.track.course.tactics).toBe(true);
  expect(world.current.track.course).toMatchObject({ leaderTakes: 1 });
  world.activate('winters', 2);
  expect(world.current.track.course).toMatchObject({ leaderTakes: 1, tactics: true, laps: 2 });
});
