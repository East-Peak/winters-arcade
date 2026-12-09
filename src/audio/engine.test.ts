import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEngine, type Backend, type EngineDeps } from './engine';
import { expandLoop, HURRY_BPM, targetBpm } from './score';
import { oneShot } from './oneshots';
import { expandLoopB } from './scoreB';
import { expandLoopC } from './scoreC';
import { TUNES } from './tune';

function fakeBackend() {
  const calls: string[] = [];
  const bars: (() => void)[] = [];
  let bpm = 0;
  const b = {
    calls,
    get bpm() {
      return bpm;
    },
    fireBar() {
      bars.splice(0).forEach((cb) => cb());
    },
    pendingBars: () => bars.length,
    shots: [] as ReturnType<typeof oneShot>[],
    layers: [] as unknown[],
    throwOnTrigger: false,
    loop: [] as unknown[],
    scheduleLoop(events) {
      calls.push('scheduleLoop');
      b.loop = [...events];
    },
    stopLoop() {
      calls.push('stopLoop');
      bars.length = 0;
    },
    setBpm(v) {
      bpm = v;
      calls.push(`bpm:${v}`);
    },
    setLayers(l) {
      b.layers.push(l);
      calls.push('layers');
    },
    setTranspose: (s) => void calls.push(`transpose:${s}`),
    muteMusic: (m) => void calls.push(`music:${m ? 'mute' : 'unmute'}`),
    setMusicOff: (m) => void calls.push(`musicOff:${m ? 'on' : 'off'}`),
    setMuted: (m) => void calls.push(`master:${m ? 'mute' : 'unmute'}`),
    trigger(shot) {
      if (b.throwOnTrigger) throw new Error('boom');
      b.shots.push(shot);
      calls.push(`trigger:${shot.name}`);
    },
    heartbeat: () => undefined,
    hush: () => undefined,
    nextBar: (cb) => void bars.push(cb),
    setPaused: (p) => void calls.push(`paused:${p}`),
    resume: () => void calls.push('resume'),
    dispose: () => void calls.push('dispose'),
  } satisfies Backend & Record<string, unknown>;
  return b;
}

afterEach(() => vi.useRealTimers());

function setup(extra: Partial<EngineDeps> = {}) {
  const backend = fakeBackend();
  let t = 0;
  const vis = { hidden: false, cb: () => {}, unsubscribed: false };
  const loads = { n: 0 };
  const engine = createEngine({
    loadBackend: async () => {
      loads.n++;
      return backend;
    },
    now: () => t,
    nudge: () => void backend.calls.push('nudge'),
    visibility: {
      hidden: () => vis.hidden,
      subscribe: (cb) => {
        vis.cb = cb;
        return () => void (vis.unsubscribed = true);
      },
    },
    ...extra,
  });
  return { engine, backend, vis, loads, advance: (s: number) => void (t += s) };
}

async function started(extra: Partial<EngineDeps> = {}) {
  const s = setup(extra);
  await s.engine.start();
  s.backend.calls.length = 0;
  return s;
}

const count = (calls: string[], what: string) => calls.filter((c) => c === what).length;

describe('before start()', () => {
  it('is a silent no-op and never loads the backend', () => {
    const { engine, loads, backend } = setup();
    engine.startMusic();
    engine.setTerrain(5);
    engine.setSection(2);
    engine.event('bust');
    engine.stopMusic();
    engine.setMuted(true);
    expect(engine.muted).toBe(true);
    expect(loads.n).toBe(0);
    expect(backend.calls).toEqual([]);
  });
});

describe('start()', () => {
  it('resolves true, loads once and is safe to call twice (even concurrently)', async () => {
    const { engine, loads } = setup();
    const [a, b] = await Promise.all([engine.start(), engine.start()]);
    expect([a, b]).toEqual([true, true]);
    expect(await engine.start()).toBe(true);
    expect(loads.n).toBe(1);
  });

  it('loads the backend synchronously, inside the caller gesture', () => {
    const { engine, loads } = setup();
    void engine.start();
    expect(loads.n).toBe(1);
  });

  it('resolves false and stays silent if the backend cannot load', async () => {
    const { engine, backend } = setup({
      loadBackend: async () => {
        throw new Error('no audio');
      },
    });
    expect(await engine.start()).toBe(false);
    engine.startMusic();
    engine.event('grab');
    expect(backend.calls.filter((c) => c !== 'nudge')).toEqual([]);
  });

  it('resolves false if the loader throws synchronously', async () => {
    const { engine } = setup({
      loadBackend: () => {
        throw new Error('sync');
      },
    });
    expect(await engine.start()).toBe(false);
  });

  it('can be retried after a failure', async () => {
    let fail = true;
    const backend = fakeBackend();
    const engine = createEngine({
      loadBackend: async () => {
        if (fail) throw new Error('x');
        return backend;
      },
    });
    expect(await engine.start()).toBe(false);
    fail = false;
    expect(await engine.start()).toBe(true);
  });

  it('applies a mute requested before start', async () => {
    const { engine, backend } = setup();
    engine.setMuted(true);
    await engine.start();
    expect(backend.calls).toContain('master:mute');
  });
});

describe('start() robustness', () => {
  const never = () => new Promise<never>(() => {});

  it('gives up after the timeout, then a later tap retries', async () => {
    vi.useFakeTimers();
    let n = 0;
    const engine = createEngine({
      loadBackend: () => {
        n++;
        return never();
      },
      startTimeoutMs: 1500,
    });
    const first = engine.start();
    await vi.advanceTimersByTimeAsync(1499);
    let settled = false;
    void first.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await first).toBe(false);
    void engine.start();
    expect(n).toBe(2);
  });

  it('shares one pending attempt but re-nudges the context on every tap', async () => {
    vi.useFakeTimers();
    const { engine, backend } = setup({ loadBackend: never });
    void engine.start();
    void engine.start();
    expect(count(backend.calls, 'nudge')).toBe(2);
  });

  it('re-nudges after a failure and when already started', async () => {
    const { engine, backend } = setup();
    await engine.start();
    backend.calls.length = 0;
    expect(await engine.start()).toBe(true);
    expect(backend.calls).toContain('resume');
  });

  it('disposes a backend that finally loads after the engine gave up', async () => {
    vi.useFakeTimers();
    const backend = fakeBackend();
    let release: (b: Backend) => void = () => {};
    const engine = createEngine({
      loadBackend: () => new Promise<Backend>((r) => (release = r)),
      startTimeoutMs: 1500,
    });
    const p = engine.start();
    await vi.advanceTimersByTimeAsync(1500);
    expect(await p).toBe(false);
    release(backend);
    await vi.advanceTimersByTimeAsync(0);
    expect(backend.calls).toContain('dispose');
    engine.startMusic();
    expect(backend.calls).not.toContain('scheduleLoop');
  });
});

describe('restart hygiene', () => {
  it('a descent lift queued before a restart never fires into the new run', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.setSection(2);
    engine.stopMusic();
    engine.startMusic();
    backend.calls.length = 0;
    backend.fireBar();
    expect(backend.calls).not.toContain('transpose:2');
  });

  it('after a bust then finish, a new run unmutes before scheduling the loop', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.event('bust');
    engine.event('finish');
    backend.calls.length = 0;
    engine.startMusic();
    expect(backend.calls.indexOf('music:unmute')).toBeGreaterThanOrEqual(0);
    expect(backend.calls.indexOf('music:unmute')).toBeLessThan(
      backend.calls.indexOf('scheduleLoop'),
    );
  });

  it('a resume queued before a restart cannot unmute a later bust', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.event('bust');
    engine.event('released');
    engine.stopMusic();
    engine.startMusic();
    engine.event('bust');
    backend.calls.length = 0;
    backend.fireBar();
    expect(backend.calls).not.toContain('music:unmute');
  });
});

describe('music', () => {
  it('schedules the 16-bar loop at the current terrain tempo', async () => {
    const { engine, backend } = await started();
    engine.setTerrain(-8);
    engine.startMusic();
    expect(backend.bpm).toBe(156);
    expect(backend.loop).toEqual(expandLoop());
    expect(backend.calls.at(-1)).toBe('scheduleLoop');
  });

  it('never stacks loops: stop/start and double start each clear first', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.startMusic();
    engine.stopMusic();
    engine.startMusic();
    const seq = backend.calls.filter((c) => c === 'scheduleLoop' || c === 'stopLoop');
    expect(seq).toEqual([
      'stopLoop',
      'scheduleLoop',
      'stopLoop',
      'scheduleLoop',
      'stopLoop',
      'stopLoop',
      'scheduleLoop',
    ]);
  });

  it('starts from the climb-side key even after a descent', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.setSection(2);
    backend.fireBar();
    engine.stopMusic();
    backend.calls.length = 0;
    engine.startMusic();
    expect(backend.calls).toContain('transpose:0');
    engine.setSection(0);
    expect(backend.pendingBars()).toBe(0);
  });

  it('drops stale bar callbacks after stop', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.setSection(2);
    engine.stopMusic();
    backend.calls.length = 0;
    backend.fireBar();
    expect(backend.calls).toEqual([]);
  });
});

describe('terrain', () => {
  it('eases tempo at 12 BPM per second without jumping', async () => {
    const { engine, backend, advance } = await started();
    engine.startMusic();
    engine.setTerrain(0);
    expect(backend.bpm).toBe(132);
    engine.setTerrain(-8);
    for (let i = 0; i < 30; i++) {
      advance(1 / 30);
      engine.setTerrain(-8);
    }
    expect(backend.bpm).toBeCloseTo(144, 5);
    for (let i = 0; i < 120; i++) {
      advance(1 / 30);
      engine.setTerrain(-8);
    }
    expect(backend.bpm).toBe(156);
  });

  it('does not jump after a long gap between frames', async () => {
    const { engine, backend, advance } = await started();
    engine.startMusic();
    engine.setTerrain(0);
    advance(60);
    engine.setTerrain(-8);
    expect(backend.bpm).toBeLessThan(140);
  });

  it('swaps layers by terrain: no hats on the climb, doubled arp on the descent', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.setTerrain(6);
    expect(backend.layers.at(-1)).toEqual({ hats: false, arpDouble: false });
    engine.setTerrain(-6);
    expect(backend.layers.at(-1)).toEqual({ hats: true, arpDouble: true });
    const n = backend.layers.length;
    engine.setTerrain(-7);
    expect(backend.layers).toHaveLength(n);
  });
});

describe('key lift', () => {
  it('waits for the next bar line, then lifts a whole tone', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.setSection(2);
    expect(backend.calls).not.toContain('transpose:2');
    backend.fireBar();
    expect(backend.calls).toContain('transpose:2');
  });

  it('queues a single bar callback however often the section is repeated', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.setSection(2);
    engine.setSection(2);
    expect(backend.pendingBars()).toBe(1);
  });

  it('voices fanfares in the lifted key', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.event('kom');
    engine.setSection(2);
    backend.fireBar();
    engine.event('kom');
    expect(backend.shots[0]).toEqual(oneShot('kom', 0));
    expect(backend.shots[1]).toEqual(oneShot('kom', 2));
  });
});

describe('events', () => {
  it('bust whistles and hard-cuts the music', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    backend.calls.length = 0;
    engine.event('bust');
    expect(backend.calls).toContain('music:mute');
    expect(backend.calls).toContain('trigger:bust');
    expect(backend.calls).not.toContain('stopLoop');
  });

  it('released resumes only at the next bar line', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.event('bust');
    backend.calls.length = 0;
    engine.event('released');
    expect(backend.calls).not.toContain('music:unmute');
    backend.fireBar();
    expect(backend.calls).toContain('music:unmute');
  });

  it('a second bust before the bar line cancels the pending resume', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.event('bust');
    engine.event('released');
    engine.event('bust');
    backend.calls.length = 0;
    backend.fireBar();
    expect(backend.calls).not.toContain('music:unmute');
  });

  it('released without a bust, or with music stopped, does nothing', async () => {
    const { engine, backend } = await started();
    engine.event('released');
    engine.startMusic();
    engine.event('released');
    engine.stopMusic();
    engine.event('bust');
    engine.event('released');
    backend.calls.length = 0;
    backend.fireBar();
    expect(backend.calls).toEqual([]);
  });

  it('finish plays the fanfare then stops the music', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    backend.calls.length = 0;
    engine.event('finish');
    expect(backend.calls).toEqual(expect.arrayContaining(['trigger:finish', 'stopLoop']));
    expect(backend.calls.indexOf('trigger:finish')).toBeLessThan(backend.calls.indexOf('stopLoop'));
  });

  it('disqualified stops the music once its slide has finished', async () => {
    vi.useFakeTimers();
    const { engine, backend } = await started();
    engine.startMusic();
    backend.calls.length = 0;
    engine.event('disqualified');
    expect(backend.calls).not.toContain('stopLoop');
    await vi.advanceTimersByTimeAsync(oneShot('disqualified', 0).duration * 1000 + 10);
    expect(backend.calls).toContain('stopLoop');
  });

  it('a restart during the disqualified slide keeps the new music', async () => {
    vi.useFakeTimers();
    const { engine, backend } = await started();
    engine.startMusic();
    engine.event('disqualified');
    engine.startMusic();
    backend.calls.length = 0;
    await vi.advanceTimersByTimeAsync(5000);
    expect(backend.calls).not.toContain('stopLoop');
  });

  it('plays the other one-shots without touching the music', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    backend.calls.length = 0;
    for (const n of ['grab', 'attack', 'closeCall', 'sittingIn', 'uiTap'] as const) {
      engine.event(n);
    }
    expect(backend.shots.map((s) => s.name)).toEqual([
      'grab',
      'attack',
      'closeCall',
      'sittingIn',
      'uiTap',
    ]);
    expect(backend.calls.some((c) => c.startsWith('music:') || c === 'stopLoop')).toBe(false);
  });

  it('never throws when the backend does', async () => {
    const { engine, backend } = await started();
    backend.throwOnTrigger = true;
    expect(() => engine.event('grab')).not.toThrow();
  });
});

describe('mute', () => {
  it('suppresses one-shots but keeps state', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.setMuted(true);
    expect(engine.muted).toBe(true);
    expect(backend.calls).toContain('master:mute');
    backend.calls.length = 0;
    engine.event('grab');
    engine.event('bust');
    expect(backend.shots).toHaveLength(0);
    expect(backend.calls).toContain('music:mute');
    engine.setMuted(false);
    engine.event('released');
    backend.fireBar();
    expect(backend.calls).toContain('music:unmute');
    expect(backend.calls).toContain('master:unmute');
  });
});

describe('page lifecycle', () => {
  it('pauses when hidden and resumes the context when visible again', async () => {
    const { engine, backend, vis } = await started();
    engine.startMusic();
    vis.hidden = true;
    vis.cb();
    expect(backend.calls).toContain('paused:true');
    vis.hidden = false;
    backend.calls.length = 0;
    vis.cb();
    expect(backend.calls).toEqual(expect.arrayContaining(['resume', 'paused:false']));
  });

  describe('the game holding the sound (the pause menu)', () => {
    it('pauses the music, and a hidden tab coming back does not wake it', async () => {
      const { engine, backend, vis } = await started();
      engine.startMusic();
      engine.setPaused(true);
      expect(backend.calls).toContain('paused:true');
      vis.hidden = true;
      vis.cb();
      vis.hidden = false;
      backend.calls.length = 0;
      vis.cb();
      expect(backend.calls).not.toContain('paused:false');
      expect(backend.calls).toContain('paused:true');
    });

    it('resumes when the game lets go, if the tab is showing', async () => {
      const { engine, backend } = await started();
      engine.setPaused(true);
      backend.calls.length = 0;
      engine.setPaused(false);
      expect(backend.calls).toEqual(expect.arrayContaining(['resume', 'paused:false']));
    });

    it('stays paused when the game lets go while the tab is still hidden', async () => {
      const { engine, backend, vis } = await started();
      engine.setPaused(true);
      vis.hidden = true;
      backend.calls.length = 0;
      engine.setPaused(false);
      expect(backend.calls).not.toContain('paused:false');
      vis.hidden = false;
      vis.cb();
      expect(backend.calls).toContain('paused:false');
    });

    it('a pause asked for before the backend has loaded still holds once it has', async () => {
      const { engine, backend } = setup();
      engine.setPaused(true);
      await engine.start();
      expect(backend.calls).toContain('paused:true');
    });

    it('says whether the music is held back: by the game, by a hidden page, or neither', async () => {
      const { engine, vis } = await started();
      expect(engine.silenced).toBe(false);
      engine.setPaused(true);
      expect(engine.silenced).toBe(true);
      vis.hidden = true;
      vis.cb();
      vis.hidden = false;
      vis.cb();
      expect(engine.silenced).toBe(true); // the tab came back, the game still holds it
      engine.setPaused(false);
      expect(engine.silenced).toBe(false);
      vis.hidden = true;
      vis.cb();
      expect(engine.silenced).toBe(true);
    });

    it('is a quiet no-op before start() and after dispose()', () => {
      const { engine, backend } = setup();
      engine.setPaused(true);
      engine.setPaused(false);
      expect(backend.calls).toEqual([]);
      engine.dispose();
      engine.setPaused(true);
    });
  });

  it('nudges a suspended context awake on events and startMusic', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    engine.event('uiTap');
    expect(count(backend.calls, 'resume')).toBe(2);
  });

  it('dispose tears down, unsubscribes and silences everything after', async () => {
    const { engine, backend, vis } = await started();
    engine.startMusic();
    engine.dispose();
    expect(backend.calls).toContain('dispose');
    expect(vis.unsubscribed).toBe(true);
    backend.calls.length = 0;
    engine.event('grab');
    engine.startMusic();
    expect(backend.calls).toEqual([]);
    expect(await engine.start()).toBe(false);
  });

  it('disposing while start() is pending cleans up the late backend', async () => {
    const { engine, backend } = setup();
    const p = engine.start();
    engine.dispose();
    expect(await p).toBe(false);
    expect(backend.calls).toContain('dispose');
  });
});

describe('the last kilometre', () => {
  it('hurries the music past any terrain tempo, and a new race starts unhurried', async () => {
    const { engine, backend, advance } = await started();
    engine.startMusic();
    engine.setTerrain(-8);
    engine.setHurry(true);
    for (let i = 0; i < 300; i++) {
      advance(1 / 30);
      engine.setTerrain(-8);
    }
    expect(backend.bpm).toBe(HURRY_BPM);
    expect(HURRY_BPM).toBeGreaterThan(targetBpm(-8) + 20);
    // It holds on any gradient…
    for (let i = 0; i < 60; i++) {
      advance(1 / 30);
      engine.setTerrain(6);
    }
    expect(backend.bpm).toBe(HURRY_BPM);
    // …and is gone at the next start.
    engine.startMusic();
    expect(backend.bpm).toBe(targetBpm(6));
    advance(1);
    engine.setTerrain(6);
    expect(backend.bpm).toBe(targetBpm(6));
  });
});

describe('the music choice (music off keeps every other sound)', () => {
  it('is remembered before start() and handed to the backend the moment it loads', async () => {
    const { engine, backend } = setup();
    engine.setMusicOff(true);
    expect(engine.musicOff).toBe(true);
    expect(backend.calls).toEqual([]);
    await engine.start();
    expect(backend.calls).toContain('musicOff:on');
  });

  it('does not touch the backend at start when the music is left on', async () => {
    const { engine, backend } = setup();
    await engine.start();
    expect(backend.calls.some((c) => c.startsWith('musicOff:'))).toBe(false);
  });

  it('tells the backend each change, and leaves the loop and the master mute alone', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    backend.calls.length = 0;
    engine.setMusicOff(true);
    engine.setMusicOff(false);
    expect(backend.calls).toEqual(['musicOff:on', 'musicOff:off']);
    expect(engine.musicOff).toBe(false);
    expect(engine.muted).toBe(false);
  });

  it('still plays one-shots and the heartbeat with the music off', async () => {
    const { engine, backend } = await started();
    engine.setMusicOff(true);
    engine.event('grab');
    expect(backend.calls).toContain('trigger:grab');
    expect(engine.silenced).toBe(false);
  });

  it('never stops or reschedules the loop: the tune keeps its place and is only unheard', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    backend.calls.length = 0;
    engine.setMusicOff(true);
    engine.setMusicOff(false);
    expect(backend.calls).not.toContain('stopLoop');
    expect(backend.calls).not.toContain('scheduleLoop');
  });
});

describe('tune b', () => {
  it('schedules its own loop at its own tempos, and hurries at its own pace', async () => {
    const { engine, backend, advance } = await started({ tune: TUNES.b });
    engine.startMusic();
    expect(backend.loop).toEqual(expandLoopB());
    expect(backend.bpm).toBe(124);
    engine.setHurry(true);
    for (let i = 0; i < 400; i++) {
      advance(0.1);
      engine.setTerrain(0);
    }
    expect(backend.bpm).toBe(TUNES.b.hurryBpm);
  });

  it('leaves tune a alone when no tune is given', async () => {
    const { engine, backend } = await started();
    engine.startMusic();
    expect(backend.loop).toEqual(expandLoop());
    expect(backend.bpm).toBe(targetBpm(0));
  });
});

describe('tune c', () => {
  it('schedules its own loop at its own flat tempo', async () => {
    const { engine, backend } = await started({ tune: TUNES.c });
    engine.startMusic();
    expect(backend.loop).toEqual(expandLoopC());
    expect(backend.bpm).toBe(150);
  });
});

describe('changing the tune', () => {
  /** An engine whose every load makes a new backend and notes which tune it was asked for. */
  function swapping() {
    const made: { backend: ReturnType<typeof fakeBackend>; tune: string }[] = [];
    const engine = createEngine({
      loadBackend: async (tune) => {
        const backend = fakeBackend();
        made.push({ backend, tune: tune.id });
        return backend;
      },
    });
    return { engine, made };
  }

  it('before the first start loads the backend for the tune asked for, and plays its loop', async () => {
    const { engine, made } = swapping();
    engine.setTune('b');
    await engine.start();
    expect(made.map((m) => m.tune)).toEqual(['b']);
    engine.startMusic();
    expect(made[0]!.backend.loop).toEqual(expandLoopB());
  });

  it('on a live engine waits for the next start: nothing changes under the music that is playing', async () => {
    const { engine, made } = swapping();
    await engine.start();
    engine.startMusic();
    made[0]!.backend.calls.length = 0;
    engine.setTune('c');
    expect(made[0]!.backend.calls).toEqual([]);
    expect(made).toHaveLength(1);
  });

  it('at the next start lets go of the old backend once, loads the new tune, and plays only it', async () => {
    const { engine, made } = swapping();
    await engine.start();
    engine.startMusic();
    engine.setMuted(true);
    engine.setMusicOff(true);
    engine.setTune('c');
    expect(await engine.start()).toBe(true);
    expect(made.map((m) => m.tune)).toEqual(['a', 'c']);
    const [old, fresh] = [made[0]!.backend, made[1]!.backend];
    expect(count(old.calls, 'dispose')).toBe(1);
    expect(old.calls.indexOf('stopLoop')).toBeLessThan(old.calls.indexOf('dispose'));
    // The new backend has the player's sound choices, and no music of the old tune.
    expect(fresh.calls).toEqual(expect.arrayContaining(['master:mute', 'musicOff:on']));
    engine.startMusic();
    expect(fresh.loop).toEqual(expandLoopC());
    expect(count(old.calls, 'scheduleLoop')).toBe(1);
  });

  it('does nothing for the tune it already plays, and loads once for several asks', async () => {
    const { engine, made } = swapping();
    await engine.start();
    engine.setTune('a');
    await engine.start();
    engine.setTune('b');
    engine.setTune('c');
    await engine.start();
    expect(made.map((m) => m.tune)).toEqual(['a', 'c']);
  });

  it('abandons a load that was for the old tune, and the next start loads the right one', async () => {
    const { engine, made } = swapping();
    const first = engine.start();
    engine.setTune('b');
    expect(await first).toBe(false);
    expect(count(made[0]!.backend.calls, 'dispose')).toBe(1);
    expect(await engine.start()).toBe(true);
    expect(made.map((m) => m.tune)).toEqual(['a', 'b']);
  });

  it('begins the replacement load at once, inside the gesture, when start() finds a load for another tune pending', async () => {
    const { engine, made } = swapping();
    const first = engine.start();
    engine.setTune('b');
    const second = engine.start();
    // Synchronously, before any await: still inside the tap.
    expect(made.map((m) => m.tune)).toEqual(['a', 'b']);
    expect(await first).toBe(false);
    expect(await second).toBe(true);
    // The stale load was let go once, and its late completion did not touch the replacement.
    expect(count(made[0]!.backend.calls, 'dispose')).toBe(1);
    expect(count(made[1]!.backend.calls, 'dispose')).toBe(0);
    engine.startMusic();
    expect(made[1]!.backend.loop).toEqual(expandLoopB());
    expect(await engine.start()).toBe(true);
    expect(made).toHaveLength(2);
  });
});

it('applies the title music level on load and restores the race level independently of the switch', async () => {
  const b = { ...fakeBackend(), setMusicLevel: vi.fn() };
  const e = createEngine({ loadBackend: async () => b });
  e.setMusicLevel(-8, 0);
  await e.start();
  e.startMusic();
  expect(b.setMusicLevel).toHaveBeenLastCalledWith(-8, 0);
  expect(e.musicState).toBe('playing');
  e.setMusicLevel(-Infinity, 0.15);
  expect(b.setMusicLevel).toHaveBeenLastCalledWith(-Infinity, 0.15);
  e.setMusicLevel(0, 0);
  expect(b.setMusicLevel).toHaveBeenLastCalledWith(0, 0);
  e.stopMusic();
  expect(e.musicState).toBe('stopped');
});

it('reuses the unlocked backend context for a settled tune swap and reapplies bus settings', async () => {
  const next = Object.assign(fakeBackend(), { setMusicLevel: vi.fn() });
  const first = { ...fakeBackend(), replaceTune: vi.fn(() => next) };
  const loadBackend = vi.fn(async () => first);
  const e = createEngine({ loadBackend });
  await e.start();
  e.startMusic();
  e.setMusicLevel(-8, 0);
  e.setMuted(true);
  e.setMusicOff(true);
  e.setPaused(true);
  e.setTune('b');
  await e.start();
  e.startMusic();
  expect(loadBackend).toHaveBeenCalledOnce();
  expect(first.replaceTune).toHaveBeenCalledWith(TUNES.b);
  expect(next.loop).toEqual(expandLoopB());
  expect(next.setMusicLevel).toHaveBeenCalledWith(-8, 0);
  expect(next.calls).toEqual(expect.arrayContaining(['master:mute', 'musicOff:on', 'paused:true']));
});
