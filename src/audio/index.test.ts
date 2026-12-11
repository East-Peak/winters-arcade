import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createAudioEngine } from './index';

describe('createAudioEngine', () => {
  it('stays silent and resolves false where there is no Web Audio (node)', async () => {
    const engine = createAudioEngine();
    expect(engine.muted).toBe(false);
    engine.startMusic();
    engine.event('grab');
    expect(await engine.start()).toBe(false);
    engine.setTerrain(4);
    engine.setSection(2);
    engine.stopMusic();
    engine.dispose();
  });

  it('stays silent for tune b too', async () => {
    const engine = createAudioEngine('b');
    engine.startMusic();
    expect(await engine.start()).toBe(false);
    engine.dispose();
  });

  it('stays silent for tune c too', async () => {
    const engine = createAudioEngine('c');
    engine.startMusic();
    expect(await engine.start()).toBe(false);
    engine.dispose();
  });

  it('never imports tone statically, so it stays out of the initial chunk', () => {
    const files = readdirSync(__dirname).filter(
      (f) => f.endsWith('.ts') && !f.endsWith('.test.ts'),
    );
    for (const f of files) {
      const src = readFileSync(`${__dirname}/${f}`, 'utf8');
      expect(src, f).not.toMatch(
        /^(?:import|export)(?!\s+type)[^;]*?from\s+['"]tone['"]|^import\s+['"]tone['"]/m,
      );
    }
    expect(readFileSync(`${__dirname}/contextLoader.ts`, 'utf8')).toContain("import('tone')");
  });
});
