/**
 * The audio state machine. It knows nothing about Tone or the Web Audio API:
 * everything audible goes through a small `Backend`, so the logic here is
 * driven by a fake in tests. Every public method is a silent no-op until
 * `start()` has succeeded, and none of them can throw into the game.
 */
import { oneShot, type AudioEventName, type OneShot } from './oneshots';
import {
  easeBpm,
  expandLoop,
  layersFor,
  targetBpm,
  terrainMode,
  transpose,
  type Layers,
  type ScoreEvent,
  type Section,
  type TerrainMode,
} from './score';

export interface Backend {
  /** Start the loop from the top, replacing any loop already scheduled. */
  scheduleLoop(events: readonly ScoreEvent[]): void;
  stopLoop(): void;
  setBpm(bpm: number): void;
  setLayers(layers: Layers): void;
  /** Lift everything the music plays by this many semitones, from the next note on. */
  setTranspose(semitones: number): void;
  /** Instant silence (or return) of all music parts; the loop keeps its place. */
  muteMusic(muted: boolean): void;
  /** Master mute. */
  setMuted(muted: boolean): void;
  trigger(shot: OneShot): void;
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
  loadBackend: () => Promise<Backend>;
  /** Seconds. */
  now?: () => number;
  visibility?: Visibility;
}

export interface AudioEngine {
  start(): Promise<boolean>;
  startMusic(): void;
  stopMusic(): void;
  setTerrain(grade: number): void;
  setSection(section: 'feed' | 'climb' | 'descent'): void;
  event(name: AudioEventName): void;
  setMuted(muted: boolean): void;
  readonly muted: boolean;
  dispose(): void;
}

type MusicState = 'stopped' | 'playing' | 'cut';

/** Longest gap between terrain updates that still counts as continuous time. */
const MAX_DT = 0.25;

export function createEngine(deps: EngineDeps): AudioEngine {
  const now = deps.now ?? (() => performance.now() / 1000);

  let backend: Backend | null = null;
  let starting: Promise<boolean> | null = null;
  let disposed = false;
  let unsubscribe: (() => void) | null = null;

  let muted = false;
  let music: MusicState = 'stopped';
  /** Bumped whenever the loop is (re)started or stopped; stale bar callbacks check it. */
  let loopGen = 0;
  /** Bumped on every bust; a resume queued before it is void. */
  let cutGen = 0;
  let resumeQueued = false;

  let section: Section = 'feed';
  let key = 0;
  let liftQueued = false;

  let grade = 0;
  let mode: TerrainMode = 'flat';
  let bpm = targetBpm(0);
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

  const onVisibility = () =>
    guarded((b) => {
      if (deps.visibility?.hidden()) {
        b.setPaused(true);
      } else {
        b.resume();
        b.setPaused(false);
      }
    });

  const play = (b: Backend, name: AudioEventName) => {
    if (!muted) b.trigger(oneShot(name, key));
  };

  const engine: AudioEngine = {
    get muted() {
      return muted;
    },

    start() {
      if (disposed) return Promise.resolve(false);
      if (backend) return Promise.resolve(true);
      starting ??= (async () => {
        try {
          // loadBackend runs synchronously here, still inside the tap that called start().
          const loaded = await deps.loadBackend();
          if (disposed) {
            try {
              loaded.dispose();
            } catch {
              /* already gone */
            }
            return false;
          }
          backend = loaded;
          guarded((b) => {
            if (muted) b.setMuted(true);
            if (deps.visibility?.hidden()) b.setPaused(true);
          });
          unsubscribe = deps.visibility?.subscribe(onVisibility) ?? null;
          return true;
        } catch {
          return false;
        } finally {
          starting = null;
        }
      })();
      return starting;
    },

    startMusic() {
      guarded((b) => {
        b.resume();
        haltMusic(b);
        section = 'feed';
        key = 0;
        bpm = targetBpm(grade);
        mode = terrainMode(grade);
        music = 'playing';
        sendBpm(b);
        b.setLayers(layersFor(mode));
        b.setTranspose(0);
        b.muteMusic(false);
        b.scheduleLoop(expandLoop());
      });
    },

    stopMusic() {
      guarded((b) => haltMusic(b));
    },

    setTerrain(g) {
      grade = g;
      const t = now();
      const dt = lastTime === null ? 0 : Math.min(Math.max(t - lastTime, 0), MAX_DT);
      lastTime = t;
      guarded((b) => {
        const target = targetBpm(g);
        bpm = music === 'stopped' ? target : easeBpm(bpm, target, dt);
        sendBpm(b);
        const next = terrainMode(g);
        if (next !== mode) {
          mode = next;
          b.setLayers(layersFor(mode));
        }
      });
    },

    setSection(s) {
      section = s;
      guarded((b) => {
        if (music === 'stopped' || liftQueued || transpose(s) === key) return;
        liftQueued = true;
        const gen = loopGen;
        b.nextBar(() =>
          guarded((live) => {
            if (gen !== loopGen) return;
            liftQueued = false;
            key = transpose(section);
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
      });
    },

    setMuted(m) {
      muted = m;
      guarded((b) => b.setMuted(m));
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
