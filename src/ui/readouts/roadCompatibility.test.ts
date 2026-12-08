// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { courseDefinition, lapChoices, loadTrack } from '../../track';
import { finishLine, lapLength } from '../../track/course';
import { lapReadout, startsFinalLap } from '../../game/courseRules';
import { createRace } from '../../game/race';
import { sixRiders } from '../../game/testScene';
import { raceReadout } from '../../game/readout';
import { createRoad } from './road';
import { buildCompiledTrack } from '../../courseDraft/build';
import type { GameCourseData } from '../../courseDraft/adapt';
import type { RoadFile } from '../../courseDraft/types';
import game from '../../../courses-src/pescadero/out/game.json';
import road from '../../../courses-src/pescadero/out/road.json';

// All registered courses, including the Cantelow slice, retain their exact existing options.
it('preserves every shipped lap option and default', () => {
  expect(
    ['winters', 'slice', 'berkeley'].map((id) => {
      const key = id as 'winters' | 'slice' | 'berkeley';
      return [key, lapChoices(key), courseDefinition(key).laps];
    }),
  ).toEqual([
    ['winters', [1, 2, 3], 1],
    ['slice', [1], 1],
    ['berkeley', [1, 2, 3], 2],
  ]);
});

const shipped = (['winters', 'slice', 'berkeley'] as const).flatMap((id) =>
  lapChoices(id).map((laps) => ({ name: `${id}/${laps}`, track: loadTrack(id, laps) })),
);
// Pescadero is compiled but not registered for play. Exercise its real compiler artifacts
// with the existing race settings contract, without inventing a new registered course.
const pescadero = buildCompiledTrack(road as RoadFile, game as GameCourseData, {
  step: 5,
  roadWidth: 7,
  course: {
    id: 'slice',
    labels: courseDefinition('slice').labels,
    start: courseDefinition('slice').start,
    lesson: { freeUntil: 0, quietUntil: 0 },
    laps: 1,
    winds: courseDefinition('slice').winds,
    sectors: game.sectors,
    pieces: game.pieces as GameCourseData['pieces'],
  },
});

describe.each([...shipped, { name: 'pescadero', track: pescadero }])(
  '$name road readouts',
  ({ track }) => {
    it('keeps the old lap text, all other strip text, and no criterium bell', () => {
      const explicitRoad = {
        ...track,
        course: { ...track.course, kind: 'road' as const, shape: 'loop' as const },
      };
      const oldStrip = createRoad(track);
      const explicitStrip = createRoad(explicitRoad);
      const race = createRace(track, sixRiders(track));
      for (const s of [0, lapLength(track.course), finishLine(track.course).at]) {
        const at = { ...race, riders: race.riders.map((r) => ({ ...r, s })) };
        const readout = raceReadout(at, track);
        expect(raceReadout(at, explicitRoad)).toEqual(readout);
        oldStrip.update(readout, 5);
        explicitStrip.update(readout, 5);
        expect(explicitStrip.root.outerHTML).toBe(oldStrip.root.outerHTML);
        const lap = oldStrip.root.querySelector<HTMLElement>('.wr-lap')!;
        expect(lap.hidden).toBe(track.course.laps === 1);
        expect(lap.textContent).toBe(
          track.course.laps === 1 ? '' : `LAP ${readout.lap}/${track.course.laps}`,
        );
        expect(lapReadout(track.course, s)).toBe(lap.textContent);
        expect(startsFinalLap(track.course, s - 1, s + 1, 0)).toBe(false);
        expect(oldStrip.root.querySelector('.wr-strip-head')!.children).toHaveLength(4);
      }
    });
  },
);
