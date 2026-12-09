import { describe, expect, it } from 'vitest';
import game from '../../../courses-src/pescadero/out/game.json';
import road from '../../../courses-src/pescadero/out/road.json';
import draft from '../../../courses-src/pescadero/out/draft.json';
import { finishLine, lapLength, occurrences, raceDistance, validateCourse } from '../course';
import { assertClosedLoop } from '../loop';
import {
  COURSE_IDS,
  COURSES_WITH_TARGETS,
  PICKER_ORDER,
  courseDefinition,
  courseRoad,
  courseTune,
  lapChoices,
  loadTrack,
  pickerEvent,
} from '.';
import { rosterFor } from './sponsors';

describe('Pescadero', () => {
  it('registers a selectable circuit without changing the default balance courses', () => {
    expect(COURSE_IDS).toContain('pescadero');
    expect(PICKER_ORDER).toEqual(['winters', 'slice', 'berkeley', 'pescadero']);
    expect(COURSES_WITH_TARGETS).toEqual(['slice', 'winters']);
    expect(pickerEvent('pescadero')).toEqual({ id: 'pescadero', name: 'PESCADERO' });
    expect(lapChoices('pescadero')).toEqual([1, 2, 3]);
    expect(courseTune('pescadero')).toBe('b');
  });
  it('uses the compiler road, sectors, pieces and finish without edits', () => {
    const course = courseDefinition('pescadero');
    expect(() => validateCourse(course)).not.toThrow();
    expect(course.laps).toBe(2);
    expect(courseRoad('pescadero')).toEqual(road.points);
    expect(course.sectors).toEqual(game.sectors);
    expect(course.pieces).toEqual(game.pieces);
    expect(course.water).toEqual(game.water);
    expect(course.decisive).toEqual(game.decisive);
    expect(lapLength(course)).toBe(draft.lapGameM);
    expect(Object.isFrozen(course)).toBe(true);
  });
  it.each([1, 2, 3])('closes its road and ends on the summit after %i climbs', (laps) => {
    const track = loadTrack('pescadero', laps);
    expect(() => assertClosedLoop(track)).not.toThrow();
    expect(raceDistance(track.course)).toBe((laps - 1) * draft.lapGameM + draft.finish.gameM);
    expect(finishLine(track.course).at).toBe(raceDistance(track.course));
    expect(occurrences(track.course, 'kom')).toHaveLength(laps);
    expect(occurrences(track.course, 'finish')).toHaveLength(1);
  });
  it('credits the source event and club, reserving title prose for the owner', () => {
    const { labels } = courseDefinition('pescadero');
    expect(labels.about).toEqual(game.about);
    expect(labels.blurb).toBe('Come for the eye bleeding climb, stay for the garlic bread.');
    expect(rosterFor('pescadero')).toMatchObject({
      presenter: game.about.promoter,
      event: game.about.event,
      sponsors: [],
      partners: [],
    });
  });
});
