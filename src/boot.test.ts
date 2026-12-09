import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

it('loads the routing entry from the page', () => {
  expect(readFileSync(new URL('../index.html', import.meta.url), 'utf8')).toContain(
    '<script type="module" src="/src/boot.ts"></script>',
  );
});

it.each([
  [false, '', false],
  [false, '?models', false],
  [false, '?probe', false],
  [false, '?models&probe', true],
  [true, '?models', true],
  [true, '', false],
])('routes dev=%s search=%s to models=%s', async (dev, search, models) => {
  const game = vi.fn();
  const sheet = vi.fn();
  vi.doMock('./main', () => {
    game();
    return {};
  });
  vi.doMock('./render/modelSheet', () => ({ startModelSheet: sheet }));
  vi.stubGlobal('location', { search });
  vi.stubEnv('DEV', dev);
  await import('./boot');
  await vi.dynamicImportSettled();
  expect(sheet).toHaveBeenCalledTimes(models ? 1 : 0);
  expect(game).toHaveBeenCalledTimes(models ? 0 : 1);
});
