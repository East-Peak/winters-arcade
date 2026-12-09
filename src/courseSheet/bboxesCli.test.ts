import { expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ close: vi.fn() }));
vi.mock('node:fs', () => ({
  readdirSync: () => ['z-course', 'not-compiled', 'a-course'],
  existsSync: (p: string) => !p.includes('not-compiled'),
  readFileSync: (p: string) =>
    p.endsWith('course.json')
      ? '{"route":{"file":"route.gpx"}}'
      : '<gpx><trk><trkpt lat="38" lon="-122"/><trkpt lat="38.01" lon="-122"/></trk></gpx>',
}));
vi.mock('vite', () => ({
  createServer: async () => ({
    close: state.close,
    ssrLoadModule: (p: string) =>
      p.endsWith('extract.ts') ? import('./extract') : import('./localMap'),
  }),
}));
it('prints only sorted compiled course boxes without writing files', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  // @ts-expect-error The CLI is a JavaScript entry point.
  await import('../../scripts/courses-bboxes.mjs');
  expect(log.mock.calls).toHaveLength(2);
  expect(log.mock.calls[0]![0]).toMatch(/^a-course -\d+\.\d+,\d+\.\d+,-\d+\.\d+,\d+\.\d+$/);
  expect(log.mock.calls[1]![0]).toMatch(/^z-course /);
  expect(state.close).toHaveBeenCalled();
  vi.restoreAllMocks();
});
