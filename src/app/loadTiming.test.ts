import { expect, it } from 'vitest';
import { startupSnapshot } from '../../scripts/lib/load-timing.mjs';

it('reports startup marks and only completed pre-frame requests, including navigation', () => {
  const entries = [
    {
      entryType: 'navigation',
      name: 'https://game/',
      startTime: 0,
      responseEnd: 170,
      transferSize: 500,
    },
    {
      entryType: 'resource',
      name: 'https://game/main.js',
      startTime: 180,
      responseEnd: 500,
      transferSize: 1200,
    },
    {
      entryType: 'resource',
      name: 'https://game/later.js',
      startTime: 600,
      responseEnd: 1100,
      transferSize: 700,
    },
    {
      entryType: 'resource',
      name: 'https://game/pending.js',
      startTime: 700,
      responseEnd: 0,
      transferSize: 0,
    },
    { entryType: 'mark', name: 'startup:renderer-created', startTime: 800 },
    { entryType: 'mark', name: 'unrelated', startTime: 900 },
  ];
  expect(startupSnapshot(entries, 1000)).toEqual({
    firstFrame: 1000,
    milestones: { 'renderer-created': 800 },
    requests: [
      { name: 'https://game/', transferSize: 500, start: 0, end: 170 },
      { name: 'https://game/main.js', transferSize: 1200, start: 180, end: 500 },
    ],
  });
});
