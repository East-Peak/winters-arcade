import { expect, it } from 'vitest';
import { tutorialSnapshot } from './inspection';
import { createSession } from './session';
import { createProgress } from './progress';
import { loadTrack } from '../track';
it('reports the actual session road and detached objective/rider state without advancing or saving', () => {
  const session = createSession(
    'line',
    createProgress({ read: () => null, write: () => undefined }),
  );
  const track = loadTrack('winters');
  const race = session.reset(track, 1);
  const before = JSON.stringify({ race, state: session.state });
  const shot = tutorialSnapshot(session.state, race, track);
  expect(shot.widthProfile).toBe(false);
  expect(shot.lessonIds).toHaveLength(10);
  expect(shot.lessonIds.at(-1)).toBe('graduation');
  expect(shot.observation.s).toBe(race.riders[0]!.s);
  expect(shot.riders).toHaveLength(6);
  shot.state.memory['changed'] = 1;
  shot.riders[0]!.d = 999;
  expect(JSON.stringify({ race, state: session.state })).toBe(before);
});
