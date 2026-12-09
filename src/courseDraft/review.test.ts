import { describe, expect, it } from 'vitest';
import type { Draft } from './compile';
import { CHAR_W, type Box } from './mapview';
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

  it('keeps every direction arrow clear of every label and marker dot', () => {
    const html = renderReview({ draft, road, flags: [] });
    const box = (points: string): Box => {
      const xy = points.split(' ').map((p) => p.split(',').map(Number) as [number, number]);
      const xs = xy.map((p) => p[0]);
      const ys = xy.map((p) => p[1]);
      return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    };
    const arrows = [...html.matchAll(/<polygon class="arrow" points="([^"]+)"/g)].map((m) =>
      box(m[1]!),
    );
    const labels = [
      ...html.matchAll(
        /<text class="label" x="([\d.]+)" y="([\d.]+)" text-anchor="(\w+)">([^<]*)</g,
      ),
    ].map((m) => {
      const w = m[4]!.length * CHAR_W;
      const x = Number(m[1]);
      const x0 = m[3] === 'end' ? x - w : x;
      return { x0, y0: Number(m[2]) - 10, x1: x0 + w, y1: Number(m[2]) + 2 };
    });
    const dots = [
      ...html.matchAll(/<g class="mark [^"]*"[^>]*><circle cx="([\d.]+)" cy="([\d.]+)"/g),
    ].map((m) => ({
      x0: Number(m[1]) - 4.5,
      y0: Number(m[2]) - 4.5,
      x1: Number(m[1]) + 4.5,
      y1: Number(m[2]) + 4.5,
    }));
    expect(arrows.length).toBeGreaterThanOrEqual(2);
    expect(labels.length).toBeGreaterThan(0);
    const hit = (a: Box, b: Box): boolean =>
      a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    for (const a of arrows) for (const o of [...labels, ...dots]) expect(hit(a, o)).toBe(false);
  });

  it('keeps every label off the route line', () => {
    const html = renderReview({ draft, road, flags: [] });
    const map = html.slice(html.indexOf('<svg class="map"'), html.indexOf('</svg>'));
    const route = [...map.matchAll(/<polyline points="([^"]+)"/g)].flatMap((m) => {
      const xy = m[1]!.split(' ').map((p) => p.split(',').map(Number) as [number, number]);
      return xy.slice(1).flatMap((b, i) => {
        const a = xy[i]!;
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
        return Array.from({ length: n + 1 }, (_, k) => ({
          x: a[0] + ((b[0] - a[0]) * k) / n,
          y: a[1] + ((b[1] - a[1]) * k) / n,
        }));
      });
    });
    const labels = [
      ...map.matchAll(
        /<text class="label" x="([\d.]+)" y="([\d.]+)" text-anchor="(\w+)">([^<]*)</g,
      ),
    ];
    expect(labels.length).toBeGreaterThan(0);
    for (const m of labels) {
      const w = m[4]!.length * CHAR_W;
      const x0 = m[3] === 'end' ? Number(m[1]) - w : Number(m[1]);
      const box = { x0, y0: Number(m[2]) - 10, x1: x0 + w, y1: Number(m[2]) + 2 };
      const onRoute = route.some(
        (p) => p.x >= box.x0 && p.x <= box.x1 && p.y >= box.y0 && p.y <= box.y1,
      );
      expect(onRoute, m[4]).toBe(false);
    }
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

it('shows the optional dedication as escaped text', () => {
  const page = renderReview({
    ...input,
    draft: { ...draft, event: { ...draft.event, dedication: 'Honor <community> & friends' } },
  });
  expect(page).toContain('<p>Honor &lt;community&gt; &amp; friends</p>');
});
