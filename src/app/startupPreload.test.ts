import { expect, it } from 'vitest';
import { startupPreloadTags } from '../../scripts/lib/startup-preload';

it('preloads the hashed main chunk without executing it or preloading lab/audio chunks', () => {
  expect(
    startupPreloadTags(
      {
        'boot.js': { type: 'chunk', facadeModuleId: '/repo/src/boot.ts', fileName: 'boot.js' },
        'main-123.js': {
          type: 'chunk',
          facadeModuleId: '/repo/src/main.ts',
          fileName: 'assets/main-123.js',
        },
        'tone.js': {
          type: 'chunk',
          facadeModuleId: '/repo/node_modules/tone/index.js',
          fileName: 'tone.js',
        },
      },
      '/game/',
    ),
  ).toEqual([
    {
      tag: 'link',
      attrs: { rel: 'modulepreload', crossorigin: '', href: '/game/assets/main-123.js' },
      injectTo: 'head',
    },
  ]);
});

it('does nothing without a separate main chunk (dev or single-file output)', () => {
  expect(startupPreloadTags(undefined, '/')).toEqual([]);
  expect(startupPreloadTags({}, '/')).toEqual([]);
});

it('supports a relative deployment base', () => {
  expect(
    startupPreloadTags(
      { main: { type: 'chunk', facadeModuleId: '/repo/src/main.ts', fileName: 'assets/main.js' } },
      './',
    )[0]?.attrs?.href,
  ).toBe('./assets/main.js');
});

it('preloads the full static closure once, including cycles, but not dynamic imports or assets', () => {
  const tags = startupPreloadTags(
    {
      main: {
        type: 'chunk',
        facadeModuleId: '/repo/src/main.ts',
        fileName: 'assets/main.js',
        imports: ['assets/a.js', 'assets/b.js'],
        dynamicImports: ['assets/tutorial.js'],
      },
      a: { type: 'chunk', fileName: 'assets/a.js', imports: ['assets/shared.js'] },
      b: { type: 'chunk', fileName: 'assets/b.js', imports: ['assets/shared.js'] },
      shared: { type: 'chunk', fileName: 'assets/shared.js', imports: ['assets/a.js'] },
      tutorial: { type: 'chunk', fileName: 'assets/tutorial.js' },
      css: { type: 'asset', fileName: 'assets/main.css' },
    },
    '/game/',
  );
  expect(tags.map((tag) => tag.attrs?.href)).toEqual([
    '/game/assets/main.js',
    '/game/assets/a.js',
    '/game/assets/shared.js',
    '/game/assets/b.js',
  ]);
  expect(tags.every((tag) => tag.attrs?.rel === 'modulepreload')).toBe(true);
});
