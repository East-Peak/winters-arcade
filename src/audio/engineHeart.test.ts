import { describe, expect, it } from 'vitest';
import { createEngine, type Backend } from './engine';

/** A backend that only remembers what the heart channel was asked. */
function fake() {
  const log: string[] = [];
  const noop = () => undefined;
  const backend: Backend = {
    scheduleLoop: noop,
    stopLoop: noop,
    setBpm: noop,
    setLayers: noop,
    setTranspose: noop,
    muteMusic: noop,
    setMusicOff: noop,
    setMuted: noop,
    trigger: (shot) => void log.push(`shot:${shot.name}`),
    nextBar: noop,
    setPaused: (p) => void log.push(`paused:${p}`),
    resume: noop,
    heartbeat: (delay, loudness, period) =>
      void log.push(`beat:${delay.toFixed(3)}:${loudness}:${period}`),
    hush: () => void log.push('hush'),
    dispose: noop,
  };
  return { backend, log };
}

async function started() {
  const { backend, log } = fake();
  const visibility = { hidden: false, cb: () => undefined as void };
  const engine = createEngine({
    loadBackend: async () => backend,
    visibility: {
      hidden: () => visibility.hidden,
      subscribe: (cb) => {
        visibility.cb = cb;
        return () => undefined;
      },
    },
  });
  await engine.start();
  log.length = 0;
  return { engine, log, visibility };
}

describe('the heartbeat channel', () => {
  it('does nothing before the audio has started, and never throws', () => {
    const engine = createEngine({ loadBackend: async () => fake().backend });
    expect(() => {
      engine.heartbeat(0.01, 0.5, 0.4);
      engine.hush();
    }).not.toThrow();
  });

  it('passes a beat to the backend with its delay, loudness and period', async () => {
    const { engine, log } = await started();
    engine.heartbeat(0.04, 0.5, 0.4);
    expect(log).toEqual(['beat:0.040:0.5:0.4']);
  });

  it('is dropped, not queued, while muted: the picture keeps beating without it', async () => {
    const { engine, log } = await started();
    engine.setMuted(true);
    log.length = 0;
    engine.heartbeat(0.04, 0.5, 0.4);
    expect(log).toEqual([]);
    engine.setMuted(false);
    engine.heartbeat(0.04, 0.5, 0.4);
    expect(log).toEqual(['beat:0.040:0.5:0.4']);
  });

  it('is cancelled and refused while the game is paused, and not replayed on resume', async () => {
    const { engine, log } = await started();
    engine.setPaused(true);
    expect(log).toContain('hush');
    log.length = 0;
    engine.heartbeat(0.04, 0.5, 0.4);
    expect(log).toEqual([]);
    engine.setPaused(false);
    expect(log.filter((l) => l.startsWith('beat'))).toEqual([]);
  });

  it('is cancelled when the page is hidden', async () => {
    const { engine, log, visibility } = await started();
    visibility.hidden = true;
    visibility.cb();
    expect(log).toContain('hush');
    log.length = 0;
    engine.heartbeat(0.04, 0.5, 0.4);
    expect(log).toEqual([]);
  });

  it('hush cancels what is scheduled', async () => {
    const { engine, log } = await started();
    engine.hush();
    expect(log).toEqual(['hush']);
  });

  it('survives a backend that throws', async () => {
    const { backend } = fake();
    backend.heartbeat = () => {
      throw new Error('boom');
    };
    const engine = createEngine({ loadBackend: async () => backend });
    await engine.start();
    expect(() => engine.heartbeat(0, 1, 0.4)).not.toThrow();
  });

  it('does not duck the music: a beat is no one-shot', async () => {
    const { engine, log } = await started();
    engine.heartbeat(0.04, 0.5, 0.4);
    expect(log.some((l) => l.startsWith('shot:'))).toBe(false);
  });
});
