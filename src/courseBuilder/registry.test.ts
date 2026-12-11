import { expect, it } from 'vitest';
import { createRegistry } from './registry';
import { orderStages } from './runner';
const legacy = [
  {
    id: 'geometry',
    inputs: ['route.gpx'],
    outputs: ['game.json'],
    versions: { compiler: '1' },
    dependsOn: [],
  },
];
it('declares all workflow stages with version, mode, files and runnable adapter', () => {
  const stages = createRegistry('cats', 'route.gpx', legacy, { run: async () => {} });
  expect(stages.map((s) => s.id).sort()).toEqual(
    [
      'route',
      'elevation-smooth',
      'geometry-lint',
      'geometry',
      'map-character',
      'aerial-fetch',
      'aerial-width',
      'aerial-read',
      'reference-lap',
      'dressing',
      'width-profile',
      'manifest-stale',
      'review-pack',
    ].sort(),
  );
  expect(() => orderStages(stages)).not.toThrow();
  for (const s of stages) {
    expect(s.version).toBeTruthy();
    expect(s.inputs.length).toBeGreaterThan(0);
    expect(s.outputs.length).toBeGreaterThan(0);
    expect(typeof s.run).toBe('function');
  }
  expect(stages.find((s) => s.id === 'aerial-read')?.mode).toBe('agent-read');
  expect(stages.find((s) => s.id === 'aerial-width')?.outputs).toContain(
    '@work/cache/aerial/summary.png',
  );
  expect(stages.find((s) => s.id === 'aerial-width')?.outputs).toContain(
    '@work/cache/aerial/review.json',
  );
  expect(stages.find((s) => s.id === 'width-profile')?.requirement).toContain('width.json');
});
it('composes map producers without making their own outputs inputs, hashes optional source absence', () => {
  const stages = createRegistry(
    'cats',
    'route.gpx',
    [
      ...legacy,
      {
        id: 'sheet',
        inputs: ['route.gpx'],
        outputs: ['sheet.json'],
        versions: {},
        dependsOn: ['geometry'],
      },
      {
        id: 'look',
        inputs: ['sheet.json', 'game.json'],
        outputs: ['look.json'],
        versions: {},
        dependsOn: ['sheet'],
      },
    ],
    { run: async () => {} },
  );
  const map = stages.find((s) => s.id === 'map-character')!;
  expect(map.inputs).toContain('@sheet-cache');
  expect(map.inputs).not.toContain('sheet.json');
  expect(map.inputs).toContain('game.json');
  expect(map.outputs).toEqual(['look.json', 'sheet.json']);
});
it('wires request routing, optional smoothing and lint without disturbing pinned stages', () => {
  const stages = createRegistry('sample', 'route.gpx', legacy, { run: async () => {} });
  const get = (id: string) => stages.find((s) => s.id === id)!;
  expect(get('route').inputs).toContain('@route-request');
  expect(get('route').inputs).toContain('route.gpx');
  expect(get('elevation-smooth').dependsOn).toEqual(['route']);
  expect(get('geometry').dependsOn).toEqual(['route']);
  expect(get('aerial-fetch').dependsOn).toEqual(['route']);
  expect(get('geometry-lint').dependsOn).toEqual(['geometry']);
  expect(get('review-pack').dependsOn).toContain('geometry-lint');
});
