import { expect, it } from 'vitest';
import { draftShape } from '../test/courseShapes';
import { buildCompiledCourse } from '../track/courses/compiled';
import { registerCompiledCourse } from '../track/courses';
import { createRace } from '../game/race';
import { createIncident } from './incidents';
import { dropDistance, playRace } from './play';
import { summarizePersona } from './metrics';
import { fakeRecord } from './testRecords';

const { game, road } = draftShape('criterium');
const compiled = buildCompiledCourse(
  'lab-no-landmarks',
  { ...game, pieces: game.pieces.filter((p) => p.kind === 'finish'), decisive: null },
  road,
);
registerCompiledCourse(compiled);
const track = compiled.build(3);

it('skips missing split landmarks and landmark-relative drops', () => {
  expect(dropDistance('summit', track)).toBeNull();
  expect(dropDistance('kite', track)).toBeNull();
  expect(dropDistance(123, track)).toBe(123);
});
it.each(['bust', 'bale'] as const)('does not invent the terrain for a %s incident', (kind) => {
  const incident = createIncident(kind, track);
  const base = createRace(track);
  const race = { ...base, riders: base.riders.map((r) => ({ ...r, s: track.length * 3 })) };
  expect(incident.steer({ now: race, seen: race, track })).toBeNull();
  expect(incident.patch(race)).toBe(race);
  expect(incident.fired()).toBe(false);
  expect(incident.how()).toBe('none');
});
it('does not classify lead changes into absent landmark zones', () => {
  const summary = summarizePersona([
    fakeRecord(1, { course: compiled.course.id, leadChangeS: [100, 500, 900] }),
  ]);
  expect(summary.leadZones).toEqual({ feed: 0, climb: 0, descent: 0, last400: 0 });
});

it('records a short AI ride without optional splits or a requested absent drop', () => {
  const record = playRace({
    seed: 1,
    course: compiled.course.id,
    persona: 'competent',
    capSeconds: 2,
    drop: { at: 'summit', seconds: 5 },
  });
  expect(record.placeSummit).toBe(0);
  expect(record.placeKite).toBe(0);
});
