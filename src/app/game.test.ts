import { describe, expect, it, vi } from 'vitest';
import type { AudioPort } from '../audioPort';
import { createRace, type Result } from '../game/race';
import type { Control, Race, RaceEvent } from '../game/types';
import type { Wind } from '../sim';
import type { Wild } from '../track/wild';
import { lapChoices, loadTrack } from '../track';
import type { CourseId } from '../track/course';
import type { PauseHandlers, ScreenHandlers } from '../ui/screens';
import { createGame, DQ_DELAY_MS, RESULTS_DELAY_MS, type GameDeps, type GameView } from './game';
import { createRaceReactions } from './raceEffects';
import { COPY } from '../ui/copy';
import { createMusicPick } from '../ui/musicPick';
import { createOffChoice } from '../ui/offChoice';
import { courseTune } from '../track';

const memoryStore = () => {
  let value: string | null = null;
  return {
    read: () => value,
    write: (v: string) => void (value = v),
  };
};

const tracks = {
  slice: loadTrack('slice'),
  winters: loadTrack('winters'),
  berkeley: loadTrack('berkeley'),
  pescadero: loadTrack('pescadero'),
};
const track = tracks.slice;
const steady: Control = { steer: 0, action: false };

/** A game on fakes: the log is every outward effect, in order. */
function rig(
  opts: {
    inspection?: boolean;
    onQuit?: () => void;
    canArgue?: boolean;
    empty?: boolean;
    holdAudio?: boolean;
    laps?: number;
    pointToPoint?: CourseId;
    onFeedback?: () => void;
  } = {},
) {
  const log: string[] = [];
  const timers: { fn: () => void; ms: number; live: boolean }[] = [];
  let races = 0;
  /** The wind of every race made, and how many seeds were drawn. */
  const seeds: number[] = [];
  const winds: Wind[] = [];
  const wilds: Wild[] = [];
  let draws = 0;
  /** The course the world is built for now, as `activate` last left it. */
  let course: CourseId = 'slice';
  let script: { events?: RaceEvent[]; phase?: Race['phase']; over?: boolean } = {};
  /** Pending audio.start() calls, when the test wants to settle them itself. */
  const startCalls: ((ok: boolean) => void)[] = [];
  const handlers: { screen?: ScreenHandlers; pause?: PauseHandlers; podiumDone?: () => void } = {};
  let muted = false;
  let musicOff = false;
  const audio: AudioPort = {
    start: vi.fn(() =>
      opts.holdAudio
        ? new Promise<boolean>((resolve) => startCalls.push(resolve))
        : Promise.resolve(true),
    ),
    startMusic: () => void log.push('music:start'),
    stopMusic: () => void log.push('music:stop'),
    setTerrain: () => undefined,
    setHurry: () => undefined,
    heartbeat: () => undefined,
    hush: () => undefined,
    setSection: () => undefined,
    event: (name) => void log.push(`sound:${name}`),
    setMuted: (m) => void (muted = m),
    setTune: (tune) => void log.push(`tune:${tune}`),
    setMusicOff: (off) => void (musicOff = off),
    get musicOff() {
      return musicOff;
    },
    setPaused: (p) => void log.push(`audio:paused:${p}`),
    silenced: false,
    get muted() {
      return muted;
    },
  };
  const view: GameView = {
    title: (h) => {
      handlers.screen = h;
      log.push('view:title');
    },
    race: () => void log.push('view:race'),
    pauseMenu: (h) => {
      handlers.pause = h;
      log.push('view:pauseMenu');
    },
    racing: () => void log.push('view:racing'),
    finished: (dq) => void log.push(`view:finished:${dq}`),
    podium: (_table, _race, onDone) => {
      handlers.podiumDone = onDone;
      log.push('view:podium');
    },
    results: (_table, h, best) => {
      handlers.screen = h;
      log.push(best ? `view:results:best:${best.seconds}` : 'view:results');
    },
  };
  /** The boost press each race step was handed. */
  const passed: boolean[] = [];
  const bodyLog: string[] = [];
  const deps: GameDeps = {
    touch: false,
    ...(opts.onQuit && { onQuit: opts.onQuit }),
    courses: (['winters', 'slice', 'berkeley', 'pescadero'] as const)
      .filter((id) => !opts.inspection || id !== 'slice')
      .map((id) => ({
        id,
        ...(opts.pointToPoint === id && { shape: 'point-to-point' as const }),
        labels: tracks[id].course.labels,
        laps: opts.pointToPoint === id ? [1, 2, 3] : lapChoices(id),
        defaultLaps: tracks[id].course.laps,
      })),
    ...(opts.inspection && {
      inspection: { id: 'slice', labels: track.course.labels, laps: [1, 10], defaultLaps: 10 },
    }),
    initialCourse: 'slice',
    ...(opts.laps !== undefined && { initialLaps: opts.laps }),
    onLaps: (laps) => void log.push(`laps:${laps}`),
    activate: (id, laps = 1) => {
      course = id;
      log.push(laps === 1 ? `activate:${id}` : `activate:${id}:${laps}`);
    },
    bests: {
      record: (id, seconds, laps = 1) => {
        log.push(laps === 1 ? `best:${id}:${seconds}` : `best:${id}x${laps}:${seconds}`);
        return { best: seconds, isNew: true };
      },
    },
    drawSeed: () => ++draws,
    windFor: (id, seed) =>
      id === 'winters' ? { from: seed * 10, speed: seed } : { from: 0, speed: 0 },
    wildFor: (_id, seed) => ({ surprise: 1000 + seed, musette: 'legs' }),
    newRace: (wind, wild, seed) => {
      seeds.push(seed);
      winds.push(wind);
      if (wild) wilds.push(wild);
      races += 1;
      log.push(`race:new:${races}:${course}`);
      const fresh = createRace(tracks[course as keyof typeof tracks]);
      if (!opts.empty) return { ...fresh, time: 0 };
      // A rider with no boosts in hand, for the "No matches left" reminder.
      const [me, ...rest] = fresh.riders;
      if (!me) return fresh;
      return { ...fresh, riders: [{ ...me, effort: { ...me.effort, matches: 0 } }, ...rest] };
    },
    advance: (race, control) => {
      passed.push(control.action);
      const riders = script.over
        ? race.riders.map((r, i) => (i === 0 ? { ...r, d: -2 } : r))
        : race.riders;
      return {
        ...race,
        riders,
        time: race.time + 1 / 60,
        events: script.events ?? [],
        phase: script.phase ?? 'racing',
      };
    },
    autopilot: () => steady,
    finalTable: () =>
      opts.laps === undefined
        ? ([] as Result[])
        : ([{ isPlayer: true, totalTime: 700 }] as unknown as Result[]),
    reactions: createRaceReactions(track),
    audio,
    tracker: { track: (e) => void log.push(`track:${e}`) },
    bubble: {
      canArgue: opts.canArgue ?? false,
      argue: () => true,
      yell: () => undefined,
      release: () => void log.push('bubble:release'),
    },
    presenter: {
      present: (p, at) => void log.push(`popup:${p.text}@${at}`),
      cancel: (reason) => void log.push(`cancel:${reason}`),
      pause: () => void log.push('pause:presenter'),
      resume: () => void log.push('resume:presenter'),
    },
    now: () => 777,
    input: { flush: () => void log.push('input:flush') },
    body: {
      step: (before, after, push) =>
        void bodyLog.push(`body:step:${after.time > before.time}:${push}`),
      reset: () => void bodyLog.push('body:reset'),
    },
    pausables: [
      { pause: () => void log.push('pause:p1'), resume: () => void log.push('resume:p1') },
      { pause: () => void log.push('pause:p2'), resume: () => void log.push('resume:p2') },
    ],
    view,
    ...(opts.onFeedback && { onFeedback: opts.onFeedback }),
    after: (fn, ms) => {
      const t = { fn, ms, live: true };
      timers.push(t);
      return () => void (t.live = false);
    },
    toggleSound: () => audio.setMuted(!audio.muted),
    onSoundChange: () => () => undefined,
    music: createMusicPick(
      createOffChoice(memoryStore(), (off) => audio.setMusicOff(off)),
      memoryStore(),
    ),
    tuneOf: courseTune,
  };
  const game = createGame(deps);
  const fire = (ms: number): void => {
    const t = timers.find((x) => x.live && x.ms === ms);
    if (!t) throw new Error(`no live ${ms} ms timer`);
    t.live = false;
    t.fn();
  };
  return {
    game,
    log,
    handlers,
    audio,
    fire,
    passed: () => passed,
    settleAudio: (ok = true) => startCalls.splice(0).forEach((resolve) => resolve(ok)),
    live: () => timers.filter((t) => t.live).length,
    script: (s: typeof script) => void (script = s),
    bodyLog,
    clear: () => void ((log.length = 0), (bodyLog.length = 0)),
    course: () => course,
    seeds: () => seeds,
    winds: () => winds,
    wilds: () => wilds,
    draws: () => draws,
  };
}

describe('the game on its title screen', () => {
  it('shows the title and runs the demo rider behind it', () => {
    const { game, log } = rig();
    game.showTitle();
    expect(game.screen).toBe('title');
    expect(log).toContain('view:title');
    const before = game.race.time;
    game.step(steady);
    expect(game.race.time).toBeGreaterThan(before);
  });

  it('does not pause on the title', () => {
    const { game } = rig();
    game.showTitle();
    game.pause();
    game.togglePause();
    expect(game.screen).toBe('title');
  });
});

describe('starting a race', () => {
  it('begins a fresh race: tally, input flushed, music stopped, screens cleared', () => {
    const { game, log, clear, handlers } = rig();
    game.showTitle();
    clear();
    handlers.screen?.onStart('slice');
    expect(game.screen).toBe('racing');
    expect(log).toEqual(
      expect.arrayContaining([
        'track:start',
        'input:flush',
        'music:stop',
        'view:race',
        'race:new:2:slice',
      ]),
    );
  });

  it('counts the second race as a replay', () => {
    const { game, log, handlers } = rig();
    game.showTitle();
    handlers.screen?.onStart('slice');
    game.pause();
    handlers.pause?.onRestart();
    expect(log.filter((l) => l.startsWith('track:'))).toEqual(['track:start', 'track:replay']);
  });

  it('wakes the sound, and starts the music once it is up', async () => {
    const { game, audio, log } = rig();
    game.showTitle();
    game.start();
    expect(audio.start).toHaveBeenCalledOnce();
    await Promise.resolve();
    await Promise.resolve();
    expect(log.filter((l) => l === 'music:start')).toHaveLength(1);
    game.wakeAudio();
    expect(audio.start).toHaveBeenCalledOnce();
  });
});

describe('racing', () => {
  it('steps the race and does what its events say', () => {
    const { game, log, script, clear } = rig();
    game.showTitle();
    game.start();
    clear();
    script({ events: [{ type: 'sittingIn' }] });
    const before = game.race.time;
    game.step(steady);
    expect(game.race.time).toBeGreaterThan(before);
    expect(game.shown.time).toBe(before);
    expect(log).toEqual(['sound:sittingIn', 'popup:Sitting in · legs coming back@777']);
  });

  it('while the ref has the player, the boost press argues instead and is not passed on', () => {
    const r = rig({ canArgue: true });
    r.game.showTitle();
    r.game.start();
    r.clear();
    r.game.step({ steer: 0, action: true });
    expect(r.log).toEqual(['sound:uiTap']);
    expect(r.passed()).toEqual([false]);
  });
});

describe('the body layer is told about the player', () => {
  it('gets each racing step with the race before and after it, and the push held', () => {
    const { game, bodyLog, handlers, clear } = rig();
    game.showTitle();
    handlers.screen?.onStart('slice');
    clear();
    game.step({ ...steady, push: true });
    expect(bodyLog).toContain('body:step:true:true');
  });

  it('is not told about the demo behind the title or a paused race', () => {
    const { game, bodyLog, handlers } = rig();
    game.showTitle();
    game.step(steady);
    expect(bodyLog.some((l) => l.startsWith('body:step'))).toBe(false);
    handlers.screen?.onStart('slice');
    game.pause();
    game.step(steady);
    expect(bodyLog.some((l) => l.startsWith('body:step'))).toBe(false);
  });

  it('starts over with every new race and restart', () => {
    const { game, bodyLog, handlers, clear } = rig();
    game.showTitle();
    clear();
    handlers.screen?.onStart('slice');
    expect(bodyLog).toContain('body:reset');
    game.pause();
    clear();
    handlers.pause?.onRestart();
    expect(bodyLog).toContain('body:reset');
  });
});

describe('the end of a race', () => {
  it('a finish waits 900 ms, then the podium, then the results', () => {
    const { game, log, script, fire, handlers } = rig();
    game.showTitle();
    game.start();
    script({ phase: 'finished' });
    game.step(steady);
    expect(game.screen).toBe('finishing');
    expect(log).toEqual(expect.arrayContaining(['track:finish', 'view:finished:false']));
    fire(RESULTS_DELAY_MS);
    expect(game.screen).toBe('podium');
    expect(log).toContain('view:podium');
    handlers.podiumDone?.();
    expect(game.screen).toBe('results');
    expect(log).toContain('view:results');
  });

  it('a disqualification lingers 2.6 s and is tallied as one', () => {
    const { game, log, script, fire } = rig();
    game.showTitle();
    game.start();
    script({ phase: 'disqualified' });
    game.step(steady);
    expect(game.screen).toBe('disqualified');
    expect(log).toEqual(expect.arrayContaining(['track:disqualified', 'view:finished:true']));
    fire(DQ_DELAY_MS);
    expect(game.screen).toBe('podium');
  });

  it('the podium finishing twice shows the results once', () => {
    const { game, log, script, fire, handlers } = rig();
    game.showTitle();
    game.start();
    script({ phase: 'finished' });
    game.step(steady);
    fire(RESULTS_DELAY_MS);
    handlers.podiumDone?.();
    handlers.podiumDone?.();
    expect(log.filter((l) => l === 'view:results')).toHaveLength(1);
  });

  it('cannot be paused once the race is over, and the race is not stepped further', () => {
    const { game, script } = rig();
    game.showTitle();
    game.start();
    script({ phase: 'finished' });
    game.step(steady);
    game.pause();
    expect(game.screen).toBe('finishing');
    const t = game.race.time;
    game.step(steady);
    expect(game.race.time).toBe(t);
  });

  it('Race again from the results starts a new race', () => {
    const { game, script, fire, handlers, log } = rig();
    game.showTitle();
    game.start();
    script({ phase: 'finished' });
    game.step(steady);
    fire(RESULTS_DELAY_MS);
    handlers.podiumDone?.();
    script({});
    handlers.screen?.onReplay();
    expect(game.screen).toBe('racing');
    expect(log.filter((l) => l === 'view:race')).toHaveLength(2);
  });
});

describe('pause', () => {
  const racing = () => {
    const r = rig();
    r.game.showTitle();
    r.game.start();
    r.clear();
    return r;
  };

  it('offers a Music item beside Sound, that follows the music choice and not the sound', () => {
    const { game, handlers, audio } = racing();
    game.pause();
    const music = handlers.pause?.music;
    expect(music?.label()).toBe(COPY.musicCourse);
    expect(music?.off()).toBe(false);
    // The course's own tune, then each other tune, then off.
    music?.toggle();
    expect(music?.label()).toBe(COPY.musicTune.b);
    music?.toggle();
    music?.toggle();
    expect(audio.musicOff).toBe(true);
    expect(audio.muted).toBe(false);
    expect(music?.label()).toBe(COPY.musicOff);
    expect(music?.off()).toBe(true);
    expect(handlers.pause?.sound.label()).toBe('Sound on');
  });

  it('holds everything: the loop and clocks, the music, the picture; and shows the menu', () => {
    const { game, log } = racing();
    game.pause();
    expect(game.screen).toBe('paused');
    expect(log).toEqual(
      expect.arrayContaining(['audio:paused:true', 'pause:p1', 'pause:p2', 'view:pauseMenu']),
    );
    expect(game.shown).toBe(game.race);
  });

  it('does not step the race while paused, whatever it is asked', () => {
    const { game } = racing();
    game.step(steady);
    game.pause();
    const t = game.race.time;
    for (let i = 0; i < 10; i++) game.step({ steer: 1, action: true });
    expect(game.race.time).toBe(t);
  });

  it('Esc or P toggles: pause, then resume', () => {
    const { game } = racing();
    game.togglePause();
    expect(game.screen).toBe('paused');
    game.togglePause();
    expect(game.screen).toBe('racing');
  });

  it('pausing twice (a blur and a hidden tab together) is one pause', () => {
    const { game, log } = racing();
    game.autoPause();
    game.autoPause();
    game.pause();
    expect(log.filter((l) => l === 'view:pauseMenu')).toHaveLength(1);
    expect(log.filter((l) => l === 'audio:paused:true')).toHaveLength(1);
  });

  it('resume: held inputs are flushed, clocks and sound go again, the menu is gone', () => {
    const { game, log, clear } = racing();
    game.pause();
    clear();
    game.resume();
    expect(game.screen).toBe('racing');
    expect(log).toEqual(
      expect.arrayContaining([
        'resume:p1',
        'resume:p2',
        'audio:paused:false',
        'input:flush',
        'view:racing',
      ]),
    );
    expect(game.shown).toBe(game.race);
  });

  it('resume with nothing paused does nothing', () => {
    const { game, log, clear } = racing();
    clear();
    game.resume();
    expect(log).toEqual([]);
  });

  it("the menu's Resume is the same resume", () => {
    const { game, handlers } = racing();
    game.pause();
    handlers.pause?.onResume();
    expect(game.screen).toBe('racing');
  });

  it("the menu's Sound toggles the sound and says how it stands", () => {
    const { game, handlers, audio } = racing();
    game.pause();
    expect(handlers.pause?.sound.label()).toBe('Sound on');
    handlers.pause?.sound.toggle();
    expect(audio.muted).toBe(true);
    expect(handlers.pause?.sound.label()).toBe('Sound off');
    expect(handlers.pause?.sound.off()).toBe(true);
  });

  it('Restart: a new race, everything old cancelled, the hold released', () => {
    const { game, log, handlers, clear } = racing();
    game.step(steady);
    game.pause();
    clear();
    handlers.pause?.onRestart();
    expect(game.screen).toBe('racing');
    expect(game.race.time).toBe(0);
    expect(log).toEqual(
      expect.arrayContaining([
        'resume:p1',
        'resume:p2',
        'audio:paused:false',
        'music:stop',
        'view:race',
        'race:new:3:slice',
        'input:flush',
      ]),
    );
  });

  it('stops the music before the hold is released, so a loop about to end is not woken first', () => {
    for (const leave of ['onRestart', 'onQuit'] as const) {
      const { game, log, handlers, clear } = racing();
      game.pause();
      clear();
      handlers.pause?.[leave]();
      expect(log.indexOf('music:stop'), leave).toBeGreaterThanOrEqual(0);
      expect(log.indexOf('music:stop'), leave).toBeLessThan(log.indexOf('audio:paused:false'));
    }
  });

  it('Quit to title: back to the demo, music stopped, the hold released', () => {
    const { game, log, handlers, clear } = racing();
    game.step(steady);
    game.pause();
    clear();
    handlers.pause?.onQuit();
    expect(game.screen).toBe('title');
    expect(game.race.time).toBe(0);
    expect(log).toEqual(
      expect.arrayContaining([
        'resume:p1',
        'audio:paused:false',
        'music:stop',
        'view:title',
        'race:new:3:slice',
      ]),
    );
    // And the title is a title again: the demo rider runs.
    game.step(steady);
    expect(game.race.time).toBeGreaterThan(0);
  });

  it('after Quit a new race starts clean from the title', () => {
    const { game, handlers } = racing();
    game.pause();
    handlers.pause?.onQuit();
    handlers.screen?.onStart('slice');
    expect(game.screen).toBe('racing');
  });

  it('a sound that finishes starting under the pause menu does not play music until Resume', async () => {
    const r = rig({ holdAudio: true });
    r.game.showTitle();
    r.game.start();
    r.game.pause();
    r.settleAudio();
    await Promise.resolve();
    await Promise.resolve();
    expect(r.log).not.toContain('music:start');
    r.game.resume(); // wakes the sound again, inside the click
    r.settleAudio();
    await Promise.resolve();
    await Promise.resolve();
    expect(r.log.filter((l) => l === 'music:start')).toHaveLength(1);
  });

  it('freezes the picture where it is, not a step behind, whether it was stepped before or not', () => {
    const { game } = racing();
    game.step(steady);
    game.step(steady);
    expect(game.shown).not.toBe(game.race);
    game.pause();
    expect(game.shown).toBe(game.race);
    game.resume();
    expect(game.shown).toBe(game.race);
  });

  it('leaves no timer behind', () => {
    const { game, handlers, live } = racing();
    game.pause();
    handlers.pause?.onQuit();
    expect(live()).toBe(0);
  });
});

describe('how the controller drives the effects and the words', () => {
  it('reminds "No matches left" on a press with nothing to burn (the check runs before the step)', () => {
    const r = rig({ empty: true });
    r.game.showTitle();
    r.game.start();
    r.clear();
    r.game.step({ steer: 0, action: true });
    expect(r.log).toEqual(['popup:No matches left@777']);
  });

  it('does the events of a step before the coaching checks: the pop-ups come in that order', () => {
    const r = rig();
    r.game.showTitle();
    r.game.start();
    // Cross the yellow line (a coaching check) in the same step as sitting in (an event).
    r.game.step(steady); // one clear step first, so crossing is an edge
    r.script({ events: [{ type: 'sittingIn' }], over: true });
    r.clear();
    r.game.step(steady);
    expect(r.log).toEqual([
      'sound:sittingIn',
      'popup:Sitting in · legs coming back@777',
      "popup:Don't cross the center line@777",
    ]);
  });

  it('the title demo starts a new race when its rider finishes, and stays on the title', () => {
    const r = rig();
    r.game.showTitle();
    r.script({ phase: 'finished' });
    r.clear();
    r.game.step(steady);
    expect(r.game.screen).toBe('title');
    expect(r.log).toEqual(['race:new:2:slice']);
    expect(r.game.race.time).toBe(0);
  });

  it('every pop-up goes to the presenter, with the play clock', () => {
    const r = rig();
    r.game.showTitle();
    r.game.start();
    r.script({ events: [{ type: 'feedAhead', occurrence: 'x' }, { type: 'sittingIn' }] });
    r.clear();
    r.game.step(steady);
    expect(r.log.filter((l) => l.startsWith('popup:'))).toEqual([
      'popup:Feed zone · keep right for a bottle@777',
      'popup:Sitting in · legs coming back@777',
    ]);
  });

  it('every clear goes through the presenter, with its reason', () => {
    const r = rig();
    r.game.showTitle();
    r.clear();
    r.game.start();
    expect(r.log.filter((l) => l.startsWith('cancel:'))).toEqual(['cancel:newRace']);
    r.game.pause();
    r.clear();
    r.handlers.pause?.onRestart();
    expect(r.log.filter((l) => l.startsWith('cancel:'))).toEqual(['cancel:restart']);
    r.game.pause();
    r.clear();
    r.handlers.pause?.onQuit();
    expect(r.log.filter((l) => l.startsWith('cancel:'))).toEqual(['cancel:quit']);
  });

  it('a disqualification cancels the presenter, with its reason', () => {
    const r = rig();
    r.game.showTitle();
    r.game.start();
    r.script({ events: [{ type: 'disqualified' }], phase: 'disqualified' });
    r.clear();
    r.game.step(steady);
    expect(r.log).toContain('cancel:dq');
  });

  it('after a disqualification nothing more is presented that step, though its effects still happen', () => {
    const r = rig();
    r.game.showTitle();
    r.game.start();
    r.script({
      events: [
        { type: 'bust', busts: 3 },
        { type: 'disqualified' },
        { type: 'lastKilometre', occurrence: 'x' },
      ],
      phase: 'disqualified',
    });
    r.clear();
    r.game.step(steady);
    const log = r.log.filter((l) => l.startsWith('popup:') || l.startsWith('cancel:'));
    const dq = log.indexOf('cancel:dq');
    expect(dq).toBeGreaterThanOrEqual(0);
    expect(log.slice(dq + 1)).toEqual([]);
  });
});

describe('the world behind the title follows the highlighted course', () => {
  const highlight = (r: ReturnType<typeof rig>, id: CourseId) =>
    r.handlers.screen?.onHighlight?.(id);

  it('is rebuilt to the highlighted course once it has rested 350 ms, not before', () => {
    const r = rig();
    r.game.showTitle();
    r.clear();
    highlight(r, 'berkeley');
    expect(r.log.filter((l) => l.startsWith('activate'))).toEqual([]);
    r.fire(350);
    expect(r.log.filter((l) => l.startsWith('activate'))).toEqual(['activate:berkeley:2']);
    expect(r.game.course).toBe('berkeley');
    // The demo rider behind the title is a new one, on the new course.
    expect(r.log).toContain('race:new:2:berkeley');
  });

  it('builds only the course the highlight rests on, when it moves through a list', () => {
    const r = rig();
    r.game.showTitle();
    r.clear();
    highlight(r, 'winters');
    highlight(r, 'berkeley');
    expect(r.live()).toBe(1);
    r.fire(350);
    expect(r.log.filter((l) => l.startsWith('activate'))).toEqual(['activate:berkeley:2']);
  });

  it('builds nothing for the course it already has, and drops a wait it no longer needs', () => {
    const r = rig();
    r.game.showTitle();
    highlight(r, 'berkeley');
    highlight(r, 'slice');
    expect(r.live()).toBe(0);
  });

  it('builds the right course exactly once when a race is started during the wait', () => {
    const r = rig();
    r.game.showTitle();
    r.clear();
    highlight(r, 'berkeley');
    r.handlers.screen?.onStart('berkeley');
    expect(r.live()).toBe(0);
    expect(r.log.filter((l) => l.startsWith('activate'))).toEqual(['activate:berkeley:2']);
    expect(r.game.course).toBe('berkeley');
  });

  it('builds nothing after the title is left, and nothing for a highlight made then', () => {
    const r = rig();
    r.game.showTitle();
    r.handlers.screen?.onStart('slice');
    r.clear();
    highlight(r, 'berkeley');
    expect(r.live()).toBe(0);
    expect(r.log).toEqual([]);
  });

  it('then starts that course without building it again', () => {
    const r = rig();
    r.game.showTitle();
    highlight(r, 'winters');
    r.fire(350);
    r.clear();
    r.handlers.screen?.onStart('winters');
    expect(r.log.filter((l) => l.startsWith('activate'))).toEqual([]);
  });

  it('asks for the wind of the highlighted course each time', () => {
    const r = rig();
    r.game.showTitle();
    const line = r.handlers.screen!.windLine!;
    expect(line('winters')).not.toBe(line('berkeley'));
  });
});

describe('the music of each course', () => {
  const tunes = (log: string[]) => log.filter((l) => l.startsWith('tune:'));

  it('is the course’s own tune at the start of a race: a for Cantelow, b for Berkeley', () => {
    const r = rig();
    r.game.showTitle();
    r.handlers.screen?.onStart('slice');
    expect(tunes(r.log)).toEqual(['tune:a']);
    r.game.pause();
    r.handlers.pause?.onQuit();
    r.clear();
    r.handlers.screen?.onStart('berkeley');
    expect(tunes(r.log)).toEqual(['tune:b']);
  });

  it('is the player’s pick on every course, told to the engine at once and played from the next start', () => {
    const r = rig();
    r.game.showTitle();
    r.handlers.screen?.onStart('slice');
    r.game.pause();
    r.clear();
    r.handlers.pause?.music.toggle();
    expect(tunes(r.log)).toEqual(['tune:b']);
    r.handlers.pause?.onQuit();
    r.clear();
    r.handlers.screen?.onStart('berkeley');
    expect(tunes(r.log)).toEqual(['tune:b']);
    r.game.pause();
    r.handlers.pause?.music.toggle();
    r.game.resume();
    r.game.pause();
    r.handlers.pause?.onQuit();
    r.clear();
    r.handlers.screen?.onStart('slice');
    // Picked on Berkeley, whose own tune is b: the next after it is a.
    expect(tunes(r.log)).toEqual(['tune:a']);
  });
});

describe('the course picked', () => {
  /** The cups on the road are the course's own: a race made on another course shows it. */
  const cups = (race: Race): number => race.pickups.length;
  const SLICE_CUPS = loadTrack('slice').course.pieces.filter((p) => p.kind === 'cup').length;
  const FULL_CUPS = loadTrack('winters').course.pieces.filter((p) => p.kind === 'cup').length;

  it('starts on the course it was given, and the title offers every course', () => {
    const { game, handlers } = rig();
    game.showTitle();
    expect(game.course).toBe('slice');
    expect(handlers.screen?.selected()).toBe('slice');
    expect(handlers.screen?.courses.map((c) => c.id)).toEqual([
      'winters',
      'slice',
      'berkeley',
      'pescadero',
    ]);
  });

  it('makes the world the picked course before the race is made on it', () => {
    const { game, log, handlers } = rig();
    game.showTitle();
    log.length = 0;
    handlers.screen?.onStart('winters');
    expect(game.course).toBe('winters');
    expect(log.indexOf('activate:winters')).toBeGreaterThanOrEqual(0);
    expect(log.indexOf('activate:winters')).toBeLessThan(log.indexOf('race:new:2:winters'));
    expect(cups(game.race)).toBe(FULL_CUPS);
  });

  it('does not rebuild the world for the course it already has', () => {
    const { game, log, handlers } = rig();
    game.showTitle();
    handlers.screen?.onStart('slice');
    expect(log.filter((l) => l.startsWith('activate'))).toEqual([]);
    expect(cups(game.race)).toBe(SLICE_CUPS);
  });

  it('goes full, then slice, then full again, one course in every race', () => {
    const r = rig();
    r.game.showTitle();
    const ride = (id: 'winters' | 'slice'): void => {
      r.handlers.screen?.onStart(id);
      expect(r.game.course).toBe(id);
      expect(r.course()).toBe(id);
      expect(cups(r.game.race)).toBe(id === 'winters' ? FULL_CUPS : SLICE_CUPS);
      // The title's demo race and every later one are on the same course.
      r.game.pause();
      r.handlers.pause?.onQuit();
      expect(r.game.screen).toBe('title');
      expect(r.game.course).toBe(id);
      expect(cups(r.game.race)).toBe(id === 'winters' ? FULL_CUPS : SLICE_CUPS);
    };
    ride('winters');
    ride('slice');
    ride('winters');
    expect(r.log.filter((l) => l.startsWith('activate'))).toEqual([
      'activate:winters',
      'activate:slice',
      'activate:winters',
    ]);
  });

  it('keeps the course through a restart, and through a replay from the results', () => {
    const r = rig();
    r.game.showTitle();
    r.handlers.screen?.onStart('winters');
    r.game.pause();
    r.handlers.pause?.onRestart();
    expect(r.course()).toBe('winters');
    expect(cups(r.game.race)).toBe(FULL_CUPS);
    r.script({ phase: 'finished' });
    r.game.step(steady);
    r.fire(RESULTS_DELAY_MS);
    r.handlers.podiumDone?.();
    r.script({});
    r.handlers.screen?.onReplay();
    expect(r.game.screen).toBe('racing');
    expect(r.game.course).toBe('winters');
    expect(cups(r.game.race)).toBe(FULL_CUPS);
    expect(r.log.filter((l) => l.startsWith('activate'))).toEqual(['activate:winters']);
  });

  it('quits and picks the other course', () => {
    const r = rig();
    r.game.showTitle();
    r.handlers.screen?.onStart('winters');
    r.game.pause();
    r.handlers.pause?.onQuit();
    r.handlers.screen?.onStart('slice');
    expect(r.game.course).toBe('slice');
    expect(r.course()).toBe('slice');
    expect(cups(r.game.race)).toBe(SLICE_CUPS);
  });
});

describe('the wind of a race', () => {
  it('is drawn once when the title opens, and the title says it for each course', () => {
    const r = rig();
    expect(r.draws()).toBe(1);
    r.game.showTitle();
    const handlers = r.handlers.screen as ScreenHandlers;
    expect(handlers.windLine?.('winters')).toBe('Wind: north, breezy');
    expect(handlers.windLine?.('slice')).toBe('Wind: calm');
  });

  it('is the same for a restart and for a replay, and a new one after quitting to the title', () => {
    const r = rig();
    r.game.showTitle();
    r.game.start('winters');
    expect(r.seeds().at(-1)).toBe(1);
    const first = r.winds().at(-1);
    expect(first).toEqual({ from: 10, speed: 1 });
    r.game.pause();
    (r.handlers.pause as PauseHandlers).onRestart();
    expect(r.winds().at(-1)).toEqual(first);
    r.game.pause();
    (r.handlers.pause as PauseHandlers).onQuit();
    expect(r.draws()).toBe(2);
    r.game.start('winters');
    expect(r.winds().at(-1)).toEqual({ from: 20, speed: 2 });
    expect(r.game.wind).toEqual({ from: 20, speed: 2 });
  });
});

describe('the wild cards of a race', () => {
  it('are drawn with the wind: kept for a restart and a replay, new after the title', () => {
    const r = rig();
    r.game.showTitle();
    r.game.start('winters');
    const first = r.wilds().at(-1);
    expect(first).toEqual({ surprise: 1001, musette: 'legs' });
    r.game.pause();
    (r.handlers.pause as PauseHandlers).onRestart();
    expect(r.wilds().at(-1)).toEqual(first);
    r.game.pause();
    (r.handlers.pause as PauseHandlers).onQuit();
    r.game.start('winters');
    expect(r.wilds().at(-1)).toEqual({ surprise: 1002, musette: 'legs' });
  });
});

describe('the number of laps', () => {
  it('is one unless picked, and the title offers what each course can be raced over', () => {
    const { game, handlers } = rig();
    game.showTitle();
    expect(game.laps).toBe(1);
    expect(handlers.screen?.laps?.()).toBe(1);
    expect(handlers.screen?.courses.map((c) => c.laps)).toEqual([
      [1, 2, 3],
      [1],
      [1, 2, 3],
      [1, 2, 3],
    ]);
  });

  it('gives a course its own default until the player picks: Berkeley and Pescadero over two laps, the rest one', () => {
    const { game, log, handlers } = rig();
    game.showTitle();
    expect(handlers.screen?.lapsChosen?.()).toBe(false);
    expect(handlers.screen?.courses.map((c) => c.defaultLaps)).toEqual([1, 1, 2, 2]);
    handlers.screen?.onStart('berkeley');
    expect(game.laps).toBe(2);
    expect(log).toContain('activate:berkeley:2');
    game.pause();
    handlers.pause?.onQuit();
    handlers.screen?.onStart('winters');
    expect(game.laps).toBe(1);
  });

  it('keeps what the player picked over any course default', () => {
    const { game, handlers } = rig();
    game.showTitle();
    handlers.screen?.onLaps?.(1);
    expect(handlers.screen?.lapsChosen?.()).toBe(true);
    handlers.screen?.onStart('berkeley');
    expect(game.laps).toBe(1);
  });

  it('makes the world the picked course over the picked laps before the race is made', () => {
    const { game, log, handlers } = rig();
    game.showTitle();
    handlers.screen?.onLaps?.(3);
    log.length = 0;
    handlers.screen?.onStart('winters');
    expect(game.laps).toBe(3);
    expect(log.indexOf('activate:winters:3')).toBeGreaterThanOrEqual(0);
    expect(log.indexOf('activate:winters:3')).toBeLessThan(log.indexOf('race:new:2:winters'));
  });

  it('is remembered when picked, and a course that is ridden once is ridden once whatever was picked', () => {
    const { game, log, handlers } = rig();
    game.showTitle();
    handlers.screen?.onLaps?.(2);
    expect(log).toContain('laps:2');
    expect(handlers.screen?.laps?.()).toBe(2);
    handlers.screen?.onStart('slice');
    expect(game.laps).toBe(1);
    expect(log.filter((l) => l.startsWith('activate'))).toEqual([]);
  });

  it('rebuilds the world when only the laps change, and not when nothing does', () => {
    const r = rig();
    r.game.showTitle();
    r.handlers.screen?.onStart('winters');
    r.game.pause();
    r.handlers.pause?.onQuit();
    r.handlers.screen?.onStart('winters');
    r.game.pause();
    r.handlers.pause?.onQuit();
    r.handlers.screen?.onLaps?.(2);
    r.handlers.screen?.onStart('winters');
    expect(r.log.filter((l) => l.startsWith('activate'))).toEqual([
      'activate:winters',
      'activate:winters:2',
    ]);
  });

  it('starts on the laps it was given, and keeps a best time for that many laps', () => {
    const r = rig({ laps: 3 });
    r.game.showTitle();
    expect(r.handlers.screen?.laps?.()).toBe(3);
    // The world it was given is the slice, which is ridden once.
    expect(r.game.laps).toBe(1);
    r.handlers.screen?.onStart('winters');
    expect(r.game.laps).toBe(3);
    r.script({ phase: 'finished' });
    r.game.step(steady);
    r.fire(RESULTS_DELAY_MS);
    r.handlers.podiumDone?.();
    expect(r.log).toContain('best:wintersx3:700');
  });
});

describe('the feedback button and the race seed', () => {
  it('hands the same feedback handler to the title, the pause menu and the results', () => {
    const onFeedback = vi.fn();
    const r = rig({ onFeedback });
    r.game.showTitle();
    r.handlers.screen?.onFeedback?.();
    r.handlers.screen?.onStart('slice');
    r.game.pause();
    r.handlers.pause?.onFeedback?.();
    expect(onFeedback).toHaveBeenCalledTimes(2);
    r.game.resume();
    r.script({ phase: 'finished' });
    r.game.step(steady);
    r.fire(RESULTS_DELAY_MS);
    r.handlers.podiumDone?.();
    r.handlers.screen?.onFeedback?.();
    expect(onFeedback).toHaveBeenCalledTimes(3);
  });

  it('offers no handler when none was given', () => {
    const r = rig();
    r.game.showTitle();
    expect(r.handlers.screen?.onFeedback).toBeUndefined();
    r.game.start();
    r.game.pause();
    expect(r.handlers.pause?.onFeedback).toBeUndefined();
  });

  it('says the seed the race was drawn from, and draws another at the title', () => {
    const r = rig();
    const first = r.game.seed;
    expect(first).toBe(1);
    r.game.start();
    r.game.pause();
    r.handlers.pause?.onQuit();
    expect(r.game.seed).toBe(first + 1);
  });
});

it('ignores remembered laps and direct lap settings for a point-to-point course', () => {
  const { game, handlers, log } = rig({ pointToPoint: 'slice', laps: 3 });
  game.showTitle();
  expect(handlers.screen?.laps?.()).toBe(1);
  handlers.screen?.onLaps?.(2);
  expect(log).not.toContain('laps:2');
  handlers.screen?.onStart('slice');
  expect(game.laps).toBe(1);
});

it('checks lap settings against the highlighted course before the preview timer fires', () => {
  const { game, handlers, log } = rig({ pointToPoint: 'slice' });
  game.showTitle();
  handlers.screen?.onHighlight?.('winters');
  handlers.screen?.onLaps?.(3);
  expect(log).toContain('laps:3');
  handlers.screen?.onHighlight?.('slice');
  handlers.screen?.onLaps?.(2);
  expect(log).not.toContain('laps:2');
});

it('returns from results to the picker, while Quit returns to the landing menu', () => {
  const r = rig();
  r.game.showTitle();
  r.game.start();
  r.script({ phase: 'finished' });
  r.game.step(steady);
  r.fire(RESULTS_DELAY_MS);
  r.handlers.podiumDone?.();
  r.handlers.screen?.onChangeRace?.();
  expect(r.game.screen).toBe('title');
  expect(r.handlers.screen?.titleEntry).toBe('picker');
  r.script({});
  r.game.start();
  r.game.pause();
  r.handlers.pause?.onQuit();
  expect(r.handlers.screen?.titleEntry).toBe('menu');
});

it('rides inspection laps without offering the course on the title', () => {
  const { game, handlers } = rig({ inspection: true });
  expect(game.laps).toBe(10);
  game.showTitle();
  expect(handlers.screen!.courses.some((c) => c.id === 'slice')).toBe(false);
  game.start('slice');
  expect(game.laps).toBe(10);
});

it('inspection replaces both race snapshots so the first frame cannot interpolate from the start', () => {
  const { game } = rig();
  game.start();
  game.inspectRace((race) => ({ ...race, time: 7 }));
  expect(game.race.time).toBe(7);
  expect(game.shown).toBe(game.race);
});

it('quits a training race through the normal pause cleanup before making the title demo', () => {
  const onQuit = vi.fn();
  const r = rig({ onQuit });
  r.game.start();
  r.game.quit();
  expect(r.game.screen).toBe('title');
  expect(onQuit).toHaveBeenCalledTimes(1);
  r.game.quit();
  expect(onQuit).toHaveBeenCalledTimes(1);
});
