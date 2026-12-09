/**
 * The audio state machine. It knows nothing about Tone or the Web Audio API:
 * everything audible goes through a small `Backend`, so the logic here is
 * driven by a fake in tests. Every public method is a silent no-op until
 * `start()` has succeeded, and none of them can throw into the game.
 */
import { oneShot, type AudioEventName, type OneShot } from './oneshots';
import { TUNES, type Tune, type TuneId } from './tune';
import {
  easeBpm,
  layersFor,
  terrainMode,
  type Layers,
  type ScoreEvent,
  type TerrainMode,
} from './score';

export interface Backend {
  /** Replace synth nodes while retaining the gesture-unlocked AudioContext. */
  replaceTune?(tune: Tune): Backend;
  setMusicLevel?(db: number, seconds: number): void;
  /** Start the loop from the top, replacing any loop already scheduled. */
  scheduleLoop(events: readonly ScoreEvent[]): void;
  stopLoop(): void;
  setBpm(bpm: number): void;
  setLayers(layers: Layers): void;
  /** Lift everything the music plays by this many semitones, from the next note on. */
  setTranspose(semitones: number): void;
  /** Instant silence (or return) of all music parts; the loop keeps its place. */
  muteMusic(muted: boolean): void;
  /**
   * The player's own choice: the tune off, every other sound kept. Its own bus, apart from
   * the bust cut, so neither undoes the other; the loop keeps its place.
   */
  setMusicOff(off: boolean): void;
  /** Master mute. */
  setMuted(muted: boolean): void;
  trigger(shot: OneShot): void;
  /** Book one heartbeat on the heart's own bus: `delay` seconds from now. */
  heartbeat(delay: number, loudness: number, period: number): void;
  /** Cancel every heartbeat still booked and close the heart's bus until the next one. */
  hush(): void;
  /** Run `cb` just before the next bar line of the running loop. */
  nextBar(cb: () => void): void;
  setPaused(paused: boolean): void;
  /** Wake a suspended or interrupted AudioContext. Cheap when already running. */
  resume(): void;
  dispose(): void;
}

export interface Visibility {
  hidden(): boolean;
  subscribe(cb: () => void): () => void;
}

export interface EngineDeps {
  /** Called synchronously from `start()`, i.e. still inside the user gesture. */
  loadBackend: (tune: Tune) => Promise<Backend>;
  /** Re-wake the context while a load is pending or failed; called on every start(), in the gesture. */
  nudge?: () => void;
  /** Give up on a load that never settles (a stuck resume) after this long. Default 1500. */
  startTimeoutMs?: number;
  /** Which tune: its loop and tempos. Default tune a. */
  tune?: Tune;
  /** Seconds. */
  now?: () => number;
  visibility?: Visibility;
}

export interface AudioEngine {
  setMusicLevel(db: number, seconds: number): void;
  readonly musicState: MusicState;
  start(): Promise<boolean>;
  startMusic(): void;
  stopMusic(): void;
  setTerrain(grade: number): void;
  /** The last kilometre: push the tempo to its hurry-up pace until the next start. */
  setHurry(on: boolean): void;
  setSection(lift: number): void;
  event(name: AudioEventName): void;
  /** One heartbeat `delay` seconds from now (see `AudioPort.heartbeat`). */
  heartbeat(delay: number, loudness: number, period: number): void;
  /** Cancel every heartbeat still booked. */
  hush(): void;
  setMuted(muted: boolean): void;
  /** The tune the next race plays (see `start`): the music already playing is left as it is. */
  setTune(id: TuneId): void;
  /** The player turns the music off (or back on); effects, heartbeat and callouts play on. */
  setMusicOff(off: boolean): void;
  /**
   * The game is held (the pause menu). This outranks the page: a hidden tab coming back
   * does not wake the music while the game says it is paused.
   */
  setPaused(paused: boolean): void;
  /** Is the music held back right now (the game's pause, or a hidden page)? For the probe. */
  readonly silenced: boolean;
  readonly muted: boolean;
  readonly musicOff: boolean;
  dispose(): void;
}

type MusicState = 'stopped' | 'playing' | 'cut';

/** Longest gap between terrain updates that still counts as continuous time. */
const MAX_DT = 0.25;

export function createEngine(deps: EngineDeps): AudioEngine {
  const now = deps.now ?? (() => performance.now() / 1000);
  /** The tune the loaded backend has (or the next load will have), and the one asked for since. */
  let tune = deps.tune ?? TUNES.a;
  let wanted = tune;

  let backend: Backend | null = null;
  let starting: Promise<boolean> | null = null;
  let disposed = false;
  let unsubscribe: (() => void) | null = null;

  let level = 0;
  let muted = false;
  let musicOff = false;
  /** The game's own pause; the page being hidden is a second, separate reason to be quiet. */
  let held = false;
  let silenced = false;
  let music: MusicState = 'stopped';
  /** Bumped whenever the loop is (re)started or stopped; stale bar callbacks check it. */
  let loopGen = 0;
  /** Bumped on every bust; a resume queued before it is void. */
  let cutGen = 0;
  let resumeQueued = false;

  let lift = 0;
  let key = 0;
  let liftQueued = false;

  let grade = 0;
  let hurry = false;
  let mode: TerrainMode = 'flat';
  let bpm = tune.targetBpm(0);
  let sentBpm = NaN;
  let lastTime: number | null = null;

  /** Run `fn` against the live backend; audio must never break the game. */
  const guarded = (fn: (b: Backend) => void): void => {
    if (disposed || !backend) return;
    try {
      fn(backend);
    } catch {
      /* swallow: a broken sound must not break the race */
    }
  };

  const sendBpm = (b: Backend) => {
    if (bpm === sentBpm) return;
    sentBpm = bpm;
    b.setBpm(bpm);
  };

  const haltMusic = (b: Backend) => {
    loopGen++;
    liftQueued = false;
    resumeQueued = false;
    music = 'stopped';
    b.stopLoop();
  };

  /** Quiet while the game is held or the page is hidden; awake only when neither is so. */
  const syncPaused = () => {
    silenced = held || (deps.visibility?.hidden() ?? false);
    guarded((b) => {
      if (silenced) {
        // Notes already booked on the heart's synth would sound under the pause: cancel them.
        b.hush();
        b.setPaused(true);
      } else {
        b.resume();
        b.setPaused(false);
      }
    });
  };

  const play = (b: Backend, name: AudioEventName) => {
    if (!muted) b.trigger(oneShot(name, key));
  };

  let attemptGen = 0;
  let attemptTune: Tune = tune;
  let cancelAttempt: (() => void) | null = null;

  /** One bounded try at loading the backend; a stuck load resolves false and frees the next tap to retry. */
  const attempt = (): Promise<boolean> =>
    new Promise((resolve) => {
      let settled = false;
      // A later attempt (another tune asked for) replaces this one: only the live one may clear `starting`.
      const gen = ++attemptGen;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (gen === attemptGen) starting = null;
        resolve(ok);
      };
      cancelAttempt = () => finish(false);
      attemptTune = tune;
      const timer = setTimeout(() => finish(false), deps.startTimeoutMs ?? 1500);
      const abandon = (late: Backend) => {
        try {
          late.dispose();
        } catch {
          /* already gone */
        }
      };
      let loading: Promise<Backend>;
      const loadingTune = tune;
      try {
        // Runs synchronously here, still inside the tap that called start().
        loading = deps.loadBackend(loadingTune);
      } catch {
        finish(false);
        return;
      }
      loading.then(
        (loaded) => {
          if (settled || disposed || backend || gen !== attemptGen) return abandon(loaded);
          // Another tune was asked for while this one loaded: it is the wrong one; the next tap loads the right.
          if (loadingTune !== wanted) {
            abandon(loaded);
            return finish(false);
          }
          backend = loaded;
          guarded((b) => {
            b.setMusicLevel?.(level, 0);
            if (muted) b.setMuted(true);
            if (musicOff) b.setMusicOff(true);
            if (held || deps.visibility?.hidden()) b.setPaused(true);
          });
          unsubscribe = deps.visibility?.subscribe(syncPaused) ?? null;
          finish(true);
        },
        () => finish(false),
      );
    });

  /** Lets go of the backend of the old tune, whole: its music stopped, its context closed. The next load is the new tune's. */
  const retire = (old: Backend): void => {
    haltMusic(old);
    unsubscribe?.();
    unsubscribe = null;
    backend = null;
    starting = null;
    loopGen++;
    music = 'stopped';
    tune = wanted;
    bpm = tune.targetBpm(grade);
    sentBpm = NaN;
    try {
      old.dispose();
    } catch {
      /* already gone */
    }
  };

  const engine: AudioEngine = {
    get musicState() {
      return music;
    },
    setMusicLevel(db, seconds) {
      level = db;
      guarded((b) => b.setMusicLevel?.(db, seconds));
    },
    get muted() {
      return muted;
    },
    get musicOff() {
      return musicOff;
    },
    get silenced() {
      return silenced;
    },

    start() {
      if (disposed) return Promise.resolve(false);
      // Every tap re-wakes the context inside the gesture, whatever state the attempt is in.
      try {
        if (backend) backend.resume();
        else deps.nudge?.();
      } catch {
        /* best effort */
      }
      if (backend && wanted !== tune) {
        if (backend.replaceTune) {
          try {
            haltMusic(backend);
            backend = backend.replaceTune(wanted);
            tune = wanted;
            bpm = tune.targetBpm(grade);
            sentBpm = NaN;
            backend.setMusicLevel?.(level, 0);
            backend.setMuted(muted);
            backend.setMusicOff(musicOff);
            backend.setPaused(held || (deps.visibility?.hidden() ?? false));
          } catch {
            retire(backend);
          }
        } else retire(backend);
      }
      if (backend) return Promise.resolve(true);
      // A load still pending for another tune is the wrong one: let it go (its late result is
      // abandoned) and begin the right one now, inside this gesture.
      if (starting && attemptTune !== wanted) {
        cancelAttempt?.();
        starting = null;
      }
      if (!starting) tune = wanted;
      starting ??= attempt();
      return starting;
    },

    startMusic() {
      guarded((b) => {
        b.resume();
        haltMusic(b);
        lift = 0;
        key = 0;
        hurry = false;
        bpm = tune.targetBpm(grade);
        mode = terrainMode(grade);
        music = 'playing';
        sendBpm(b);
        b.setLayers(layersFor(mode));
        b.setTranspose(0);
        b.muteMusic(false);
        b.scheduleLoop(tune.expandLoop());
      });
    },

    stopMusic() {
      guarded((b) => haltMusic(b));
    },

    setHurry(on) {
      hurry = on;
    },

    setTerrain(g) {
      grade = g;
      const t = now();
      const dt = lastTime === null ? 0 : Math.min(Math.max(t - lastTime, 0), MAX_DT);
      lastTime = t;
      guarded((b) => {
        const target = hurry ? tune.hurryBpm : tune.targetBpm(g);
        bpm = music === 'stopped' ? target : easeBpm(bpm, target, dt);
        sendBpm(b);
        const next = terrainMode(g);
        if (next !== mode) {
          mode = next;
          b.setLayers(layersFor(mode));
        }
      });
    },

    setSection(semitones) {
      lift = semitones;
      guarded((b) => {
        if (music === 'stopped' || liftQueued || semitones === key) return;
        liftQueued = true;
        const gen = loopGen;
        b.nextBar(() =>
          guarded((live) => {
            if (gen !== loopGen) return;
            liftQueued = false;
            key = lift;
            live.setTranspose(key);
          }),
        );
      });
    },

    event(name) {
      guarded((b) => {
        b.resume();
        if (name === 'released') {
          if (music !== 'cut' || resumeQueued) return;
          resumeQueued = true;
          const gen = loopGen;
          const cut = cutGen;
          b.nextBar(() =>
            guarded((live) => {
              if (gen !== loopGen || cut !== cutGen || music !== 'cut') return;
              resumeQueued = false;
              music = 'playing';
              live.muteMusic(false);
            }),
          );
          return;
        }
        if (name === 'bust') {
          cutGen++;
          resumeQueued = false;
          if (music === 'playing') {
            music = 'cut';
            b.muteMusic(true);
          }
        }
        play(b, name);
        if (name === 'finish') haltMusic(b);
        if (name === 'disqualified') {
          // The slide plays over the music, then the music stops.
          const gen = loopGen;
          setTimeout(
            () => guarded((live) => gen === loopGen && haltMusic(live)),
            oneShot(name, key).duration * 1000,
          );
        }
      });
    },

    heartbeat(delay, loudness, period) {
      // Not a one-shot: dropped (never queued) while muted or held, and no ducking.
      if (muted || silenced) return;
      guarded((b) => b.heartbeat(delay, loudness, period));
    },

    hush() {
      guarded((b) => b.hush());
    },

    setMuted(m) {
      muted = m;
      guarded((b) => b.setMuted(m));
    },

    setTune(id) {
      // On a live engine this waits for the next start(): the music playing is not touched.
      wanted = TUNES[id];
    },

    setMusicOff(off) {
      musicOff = off;
      guarded((b) => b.setMusicOff(off));
    },

    setPaused(paused) {
      held = paused;
      syncPaused();
    },

    dispose() {
      if (disposed) return;
      const b = backend;
      disposed = true;
      loopGen++;
      backend = null;
      music = 'stopped';
      try {
        unsubscribe?.();
        b?.dispose();
      } catch {
        /* nothing left to clean */
      }
      unsubscribe = null;
    },
  };
  return engine;
}
