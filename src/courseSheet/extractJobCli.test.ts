import { expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ text: '', close: vi.fn() }));
vi.mock('node:fs', () => ({
  readFileSync: (path: string) =>
    path.endsWith('course.json')
      ? '{"route":{"file":"route.gpx","track":"lap"}}'
      : '<gpx><trk><name>lap</name><trkseg><trkpt lat="1" lon="2"/><trkpt lat="1.01" lon="2"/></trkseg></trk></gpx>',
  writeFileSync: (_path: string, text: string) => {
    state.text = text;
  },
}));
vi.mock('vite', () => ({
  createServer: async (config: { server: { ws?: boolean } }) => {
    expect(config.server.ws).toBe(false);
    return { ssrLoadModule: () => import('./extract'), close: state.close };
  },
}));
it('writes multiple course jobs with route points and shared layer specs', async () => {
  vi.spyOn(process, 'argv', 'get').mockReturnValue([
    'node',
    'course-extract-job.mjs',
    'test-one',
    'test-two',
    '--out',
    'job.json',
  ]);
  // @ts-expect-error The CLI is a JavaScript entry point.
  await import('../../scripts/course-extract-job.mjs');
  const job = JSON.parse(state.text);
  expect(job.courses.map((c: { id: string }) => c.id)).toEqual(['test-one', 'test-two']);
  expect(job.courses[0].route).toEqual([
    [1, 2],
    [1.01, 2],
  ]);
  expect(job.courses[0].layers).toHaveLength(6);
  expect(job.courses[0].lines['100'].length).toBeGreaterThan(job.courses[0].lines['500'].length);
  expect(state.close).toHaveBeenCalled();
  vi.restoreAllMocks();
});
