import { describe, expect, it } from 'vitest';
import type { Draft } from './compile';
import { pointAt, renderReview } from './review';
import type { RoadFile } from './types';

// A 3.2 km lap, 3 mi long on the organizer's own miles: 1,000 m to the mile.
const road: RoadFile = {
  length_m: 3200,
  step_m: 100,
  points: Array.from({ length: 33 }, (_, i) => ({
    lat: 37 + 0.0005 * Math.sin((i / 32) * 2 * Math.PI),
    lon: -122 + 0.001 * Math.cos((i / 32) * 2 * Math.PI),
    m: i * 100,
    ele: 100 + (i < 16 ? i * 4 : (32 - i) * 4),
  })),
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
  lapRealM: 3200,
  lapGameM: 400,
  sectors: [sector('climb-up', 0, 200, 0, 1600), sector('rest', 200, 400, 1600, 3200)],
  sections: [
    { id: 'climb-up', name: 'The Long Climb', kind: 'climb' },
    { id: 'rest', name: 'Back Home', kind: 'rolling' },
  ],
  climbs: [{ id: 'long', name: 'Long Hill', footM: 200, summitM: 1600 }],
  landmarks: [{ id: 'dam-id', name: 'Pretty Dam', realM: 2000 }],
  metresPerMile: 1000,
  pieces: [
    { kind: 'feed', id: 'feed', start: 40, handUp: 90, end: 140 },
    { kind: 'cup', id: 'cup-1', at: 150, d: 1 },
    { kind: 'kom', id: 'summit', at: 200, label: 'KOM' },
    { kind: 'finish', id: 'finish', at: 380 },
  ],
  finish: { realM: 3000, gameM: 380, lapLineGameM: 400 },
  corners: [],
  anchors: { feed: { realM: 1100, gameM: 140 } },
  skipped: [],
  notes: [],
} as unknown as Draft;
const input = { draft, road, flags: ['A <flag>'] };
const html = renderReview(input);
const mark = (cls: string) =>
  new RegExp(`<g class="mark ${cls}"[^>]*data-real-m="([\\d.]+)"`).exec(html);

describe('pointAt', () => {
  it('interpolates a road point at a real lap metre', () => {
    const a = road.points[1]!;
    const b = road.points[2]!;
    expect(pointAt(road, 150).lat).toBeCloseTo((a.lat + b.lat) / 2, 9);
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

  it('shows human names, never ids', () => {
    expect(html).toContain('Pretty Dam');
    expect(html).toContain('The Long Climb');
    expect(html).not.toContain('dam-id');
    expect(html).not.toContain('>climb-up<');
  });

  it('numbers the sectors on the map and keys them beside it with their kind and miles', () => {
    expect(html.match(/class="badge"/g)).toHaveLength(2);
    expect(html).toMatch(/<li[^>]*>.*The Long Climb.*climb.*mi 0\.0 to 1\.6/s);
  });

  it('has a legend of the kind colors, and says which way the road runs', () => {
    expect(html).toContain('class="legend"');
    expect(html).toMatch(/climb/);
    expect(html).toMatch(/rolling/);
    expect(html).toContain('Ridden clockwise');
    expect(html.match(/class="arrow"/g)!.length).toBeGreaterThanOrEqual(2);
  });

  it('draws a tick every 5 organizer miles', () => {
    // 3.2 miles of road: no 5-mile tick; a longer lap gets them.
    expect(html.match(/class="tick"/g) ?? []).toHaveLength(0);
    const long = { ...draft, lapRealM: 11000, metresPerMile: 1000 } as Draft;
    const page = renderReview({ ...input, draft: long, road: { ...road, length_m: 11000 } });
    expect(page.match(/class="tick"/g)).toHaveLength(2);
    expect(page).toContain('10 mi');
  });

  it('draws the feed marker at the feed zone anchor, not at its hand-up', () => {
    expect(mark('feed')![1]).toBe('1100');
  });

  it('gives markers that sit together one label', () => {
    // The KOM (game 200 is real 1600) and nothing else near: separate. The finish banner is not here.
    expect(html).toContain('>KOM<');
    const same = { ...draft, landmarks: [{ id: 'x', name: 'Banner', realM: 3000 }] } as Draft;
    expect(renderReview({ ...input, draft: same })).toContain('Finish · Banner');
  });

  it('labels the climbs by name on the profile, and marks start, finish and the lap line', () => {
    const profile = /<svg class="profile".*?<\/svg>/s.exec(html)![0];
    expect(profile).toContain('Long Hill');
    expect(profile).toContain('Start');
    expect(profile).toContain('Finish');
    expect(profile).toContain('Lap line');
  });

  it('gives the profile axes with units: miles and real metres along the bottom, metres and feet up the side', () => {
    const profile = /<svg class="profile".*?<\/svg>/s.exec(html)![0];
    expect(profile).toMatch(/>\d+ mi</);
    expect(profile).toMatch(/>[\d,]+ m</);
    expect(profile).toMatch(/\d+ ft/);
  });

  it('marks start, finish and the lap line on the game strips', () => {
    const strips = /<svg class="strips".*?<\/svg>/s.exec(html)![0];
    expect(strips).toContain('Finish');
    expect(strips).toContain('Lap line');
    expect(strips).toContain('Start');
  });

  it('shows the event card with its link, escaped', () => {
    expect(html).toContain('Test &lt;Race&gt;');
    expect(html).toContain('The Club');
    expect(html).toContain('href="https://example.org/race"');
  });

  it('leaves out a date and a link the course does not have, and takes its own credit line', () => {
    const bare = { ...draft, event: { ...draft.event, since: '', link: '' } } as Draft;
    const page = renderReview({ ...input, draft: bare, flags: [], credit: 'Road: shipped file.' });
    expect(page).not.toContain('<a href');
    expect(page).toContain('Put on by The Club, Somewhere, CA.');
    expect(page).toContain('Road: shipped file.');
    expect(page).not.toContain('OpenStreetMap');
  });

  it('shows the flags, escaped', () => {
    expect(html).toContain('A &lt;flag&gt;');
  });

  it('is the same bytes every time', () => {
    expect(renderReview(input)).toBe(html);
  });
});
