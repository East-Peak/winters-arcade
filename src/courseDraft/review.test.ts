import { describe, expect, it } from 'vitest';
import type { Draft } from './compile';
import { renderReview, pointAt } from './review';
import type { RoadFile } from './types';

const road: RoadFile = {
  length_m: 300,
  step_m: 100,
  points: [
    { lat: 37.0, lon: -122.0, m: 0, ele: 10 },
    { lat: 37.001, lon: -122.0, m: 100, ele: 20 },
    { lat: 37.001, lon: -121.999, m: 200, ele: 15 },
    { lat: 37.0, lon: -121.999, m: 300, ele: 12 },
  ],
};
const sector = (name: string, g0: number, g1: number, r0: number, r1: number) => ({
  name,
  gameStart: g0,
  gameEnd: g1,
  realStartM: r0,
  realEndM: r1,
  turnScale: 1,
  maxCurvature: 0.02,
  gradeScale: 1.5,
  maxGrade: 0.06,
  musicLift: 0,
});
const draft = {
  generator: 'course-draft/1',
  inputs: { routeSha256: 'r', courseSha256: 'c' },
  id: 'test',
  event: {
    name: 'Test <Race>',
    promoter: 'The Club',
    place: 'Somewhere, CA',
    since: 'since 1957',
    link: 'https://example.org/race',
  },
  direction: 'clockwise',
  lapRealM: 300,
  lapGameM: 40,
  sectors: [sector('climb-up', 0, 20, 0, 100), sector('rest', 20, 40, 100, 300)],
  pieces: [
    { kind: 'feed', id: 'feed', start: 0, handUp: 5, end: 10 },
    { kind: 'cup', id: 'cup-1', at: 15, d: 1 },
    { kind: 'kom', id: 'summit', at: 20, label: 'KOM' },
    { kind: 'finish', id: 'finish', at: 38 },
  ],
  finish: { realM: 285, gameM: 38, lapLineGameM: 40 },
  corners: [],
  anchors: {},
} as unknown as Draft;
const html = renderReview({
  draft,
  road,
  kinds: { 'climb-up': 'climb', rest: 'rolling' },
  flags: ['A <flag>'],
});

describe('pointAt', () => {
  it('interpolates a road point at a real lap metre', () => {
    expect(pointAt(road, 150)).toMatchObject({ lat: 37.001, lon: -121.9995 });
  });
});

describe('renderReview', () => {
  it('is one self-contained page: no script, no stylesheet link, no image to fetch', () => {
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).not.toMatch(/<script|<link|@import|<img|src=|url\(/i);
  });

  it('carries the OpenStreetMap credit line', () => {
    expect(html).toContain('Map data © OpenStreetMap contributors');
  });

  it('draws the route as a line, the profile, and a strip block for each sector', () => {
    expect(html.match(/class="route"/g)).toHaveLength(1);
    expect(html.match(/class="profile"/g)).toHaveLength(1);
    expect(html.match(/class="sector"/g)).toHaveLength(2);
  });

  it('marks each piece on the piece strip', () => {
    expect(html.match(/class="piece /g)).toHaveLength(4);
  });

  it('shows the event card with its link, escaped', () => {
    expect(html).toContain('Test &lt;Race&gt;');
    expect(html).toContain('The Club');
    expect(html).toContain('href="https://example.org/race"');
  });

  it('leaves out a date and a link the course does not have, and takes its own credit line', () => {
    const bare = { ...draft, event: { ...draft.event, since: '', link: '' } } as Draft;
    const page = renderReview({
      draft: bare,
      road,
      kinds: {},
      flags: [],
      credit: 'Road: shipped file.',
    });
    expect(page).not.toContain('<a href');
    expect(page).toContain('Put on by The Club, Somewhere, CA.');
    expect(page).toContain('Road: shipped file.');
    expect(page).not.toContain('OpenStreetMap');
  });

  it('shows the flags, escaped', () => {
    expect(html).toContain('A &lt;flag&gt;');
  });

  it('is the same bytes every time', () => {
    expect(
      renderReview({
        draft,
        road,
        kinds: { 'climb-up': 'climb', rest: 'rolling' },
        flags: ['A <flag>'],
      }),
    ).toBe(html);
  });
});
