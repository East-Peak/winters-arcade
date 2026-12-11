import { afterEach, expect, it, vi } from 'vitest';
import { startupMark } from './startupTiming';

afterEach(() => vi.unstubAllGlobals());
it('records named startup milestones on the navigation clock', () => {
  const mark = vi.fn();
  vi.stubGlobal('performance', { mark });
  startupMark('script-start');
  expect(mark).toHaveBeenCalledWith('startup:script-start');
});
it('never prevents startup when timing is unavailable or throws', () => {
  vi.stubGlobal('performance', undefined);
  expect(() => startupMark('script-start')).not.toThrow();
  vi.stubGlobal('performance', {
    mark: () => {
      throw new Error('unavailable');
    },
  });
  expect(() => startupMark('script-start')).not.toThrow();
});
