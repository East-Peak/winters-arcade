import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import profile from '../../data/course-profile.json';
import { buildTrack } from '../build';
import {
  anchor,
  finishLine,
  lapLength,
  lapNumber,
  occurrences,
  pieces,
  raceDistance,
  validateCourse,
} from '../course';
import { assertClosedLoop } from '../loop';
import type { CoursePoint } from '../types';
import { courseDefinition, courseRoad, lapChoices, loadTrack, trackConfig } from '.';

const read = (name: string): string =>
  readFileSync(new URL(`../../../courses-src/berkeley-hills/out/${name}`, import.meta.url), 'utf8');
const draft = JSON.parse(read('draft.json')) as {
  finish: { gameM: number; lapLineGameM: number };
  lapGameM: number;
  sectors: unknown[];
  pieces: { id: string }[];
};
const game = JSON.parse(read('game.json')) as { pieces: unknown[]; sectors: unknown[] };

const berkeley = courseDefinition('berkeley');

describe('the Berkeley Hills course', () => {
  it('is a valid circuit, raced over two laps unless asked, built from the compiler output', () => {
    expect(() => validateCourse(berkeley)).not.toThrow();
    expect(berkeley.id).toBe('berkeley');
    expect(berkeley.laps).toBe(2);
    expect(berkeley.loop).toBeDefined();
    expect(berkeley.sectors).toEqual(game.sectors);
    expect(berkeley.pieces).toEqual(game.pieces);
    expect(lapLength(berkeley)).toBe(draft.lapGameM);
  });

  it('offers one, two and three laps', () => {
    expect(lapChoices('berkeley')).toEqual([1, 2, 3]);
  });

  it('puts the finish where the draft says, short of the lap line', () => {
    const line = finishLine(courseDefinition('berkeley', 1));
    expect(line.at).toBe(draft.finish.gameM);
    expect(draft.finish.gameM).toBeLessThan(draft.finish.lapLineGameM);
  });

  it.each([1, 2, 3])('is a race of %i lap(s): whole laps, then the road to the finish', (laps) => {
    const course = courseDefinition('berkeley', laps);
    expect(raceDistance(course)).toBe((laps - 1) * draft.lapGameM + draft.finish.gameM);
    expect(lapNumber(course, raceDistance(course))).toBe(laps);
    expect(() => assertClosedLoop(loadTrack('berkeley', laps))).not.toThrow();
  });

  it('keeps every set piece on the road, its marks in order, and the pieces in road order', () => {
    const length = lapLength(berkeley);
    let last = -1;
    for (const p of berkeley.pieces) {
      const at = anchor({ ...p, occurrence: p.id, lap: 0 } as never);
      expect(at).toBeGreaterThanOrEqual(0);
      expect(at).toBeLessThanOrEqual(length);
      expect(at).toBeGreaterThanOrEqual(last);
      last = at;
    }
    expect(berkeley.pieces.map((p) => p.id)).toEqual(draft.pieces.map((p) => p.id));
  });

  it('stands the finish on the summit of its biggest climb, and the KOM on the one before', () => {
    const [kom] = pieces(berkeley, 'kom');
    const [feed] = pieces(berkeley, 'feed');
    expect(kom!.label).toBe('KOM · MAMA BEAR');
    expect(kom!.at).toBeLessThan(feed!.start);
    expect(feed!.end).toBeLessThan(finishLine(berkeley).at);
    expect(berkeley.decisive).toEqual({ piece: 'finish' });
  });

  it('names the club that puts the race on, and where the real race is', () => {
    expect(berkeley.labels.about).toMatchObject({
      event: 'Berkeley Hills Road Race',
      promoter: 'Berkeley Bicycle Club',
      place: 'Orinda, CA',
      since: 'since 1957',
      link: 'https://berkeleyomnium.com/berkeley-hills-road-race',
      credit: 'Map data © OpenStreetMap contributors',
    });
    expect(berkeley.labels.stage).toContain('Berkeley Hills Road Race');
    expect(berkeley.labels.blurb).toContain('Berkeley Bicycle Club');
  });

  it('keeps the compiler output free of anything it should not say', () => {
    const text = JSON.stringify(berkeley.labels);
    expect(text).not.toMatch(/NCNCA/i);
    expect(text).not.toMatch(/Winters/);
  });

  it('counts its laps in the occurrences: a KOM and a feed each lap, the finish on the last', () => {
    const three = courseDefinition('berkeley', 3);
    expect(occurrences(three, 'kom')).toHaveLength(3);
    expect(occurrences(three, 'feed')).toHaveLength(3);
    expect(occurrences(three, 'finish')).toHaveLength(1);
  });
});

describe('each course rides its own road', () => {
  it('builds Berkeley from its own road file, one lap long', () => {
    const track = loadTrack('berkeley');
    expect(track.length).toBe(draft.lapGameM);
    expect(courseRoad('berkeley')).not.toBe(courseRoad('winters'));
    expect(courseRoad('berkeley')[0]!.lat).toBeCloseTo(37.9, 0);
  });

  it('builds Winters and the slice from the shipped road file, exactly as before', () => {
    for (const id of ['winters', 'slice'] as const) {
      expect(courseRoad(id)).toBe(profile.points);
      const expected = buildTrack(profile.points as readonly CoursePoint[], trackConfig(id));
      expect(loadTrack(id).samples).toEqual(expected.samples);
    }
  });
});
