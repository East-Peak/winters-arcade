import { describe, expect, it } from 'vitest';
import type { Sheet } from './sheet';
import { escapeHtml, renderSheetHtml, safeLink, sourceLink } from './sheetHtml';

const rose = Object.fromEntries(
  [
    'N',
    'NNE',
    'NE',
    'ENE',
    'E',
    'ESE',
    'SE',
    'SSE',
    'S',
    'SSW',
    'SW',
    'WSW',
    'W',
    'WNW',
    'NW',
    'NNW',
  ].map((p) => [p, p === 'SW' ? 0.4 : 0.04]),
);
const windowFixture = {
  hours: [8, 13],
  samples: 100,
  windMph: { mean: 7, p10: 3, p90: 11 },
  gustMph: { mean: 18, p10: 9, p90: 27 },
  roseFrom: rose,
  prevailing: { from: 'SW', deg: 225, share: 0.4 },
};
const wind = { relativeDeg: 90, type: 'crosswind', fromSide: 'right', headwindMph: 0.5 };
const side = { canopyPct: 30, density: 'scattered', landCover: 'Grassland/herbaceous' };

const sheet = {
  schema: 1,
  course: 'test-course',
  name: 'Test <Race>',
  race: { date: '04-17', hours: [8, 13], afternoon: [13, 18], zone: 'America/Los_Angeles' },
  route: { lengthM: 1000, spacingM: 500, points: 3, centroid: { lat: 10, lon: 20 } },
  weather: {
    source: 'Open-Meteo',
    location: { lat: 10, lon: 20 },
    years: [2016, 2025],
    window: '04-17 plus or minus 3 days',
    days: 70,
    windows: { race: windowFixture, afternoon: { ...windowFixture, hours: [13, 18] } },
    meanHighF: 62,
    meanLowF: 45,
    rainyDayShare: 0.29,
    rainDayThresholdMm: 0.25,
  },
  sun: { sunrise: '06:25', atStart: { hour: 8, elevationDeg: 16.8, azimuthDeg: 94 }, method: 'x' },
  trees: { source: 'NLCD', method: 'm' },
  points: [0, 1, 2].map((i) => ({
    i,
    atM: i * 500,
    lat: 10,
    lon: 20 + i / 100,
    headingDeg: 90,
    wind: { race: wind, afternoon: { ...wind, type: 'headwind', fromSide: null } },
    trees: { left: side, right: { ...side, density: 'dense', canopyPct: 80 } },
  })),
  water: [
    {
      name: 'Lake <Example>',
      kind: 'lake',
      nearestM: 120,
      atM: 400,
      side: 'left',
      fromM: 100,
      toM: 900,
      spans: [[100, 900]],
      ids: ['w1'],
    },
  ],
  roads: [
    {
      fromM: 0,
      toM: 1000,
      name: 'Test Road',
      highway: 'secondary',
      surface: null,
      smoothness: null,
      lanes: 2,
      width: null,
      wayIds: [1],
      matched: true,
    },
  ],
  landmarks: {
    candidates: 2,
    top: [
      {
        rank: 1,
        name: 'Test <School>',
        kind: 'school',
        routeM: 300,
        exitM: null,
        distM: 40,
        side: 'left',
        lat: 10,
        lon: 20,
        score: 9.1,
        sources: ['osm:node/1', 'wikidata:Q7'],
        wikidata: 'Q7',
        wikipedia: null,
        photo: {
          page: 'https://commons.wikimedia.org/?curid=11',
          license: 'CC BY 3.0',
        },
      },
    ],
    photos: [],
  },
  aerial: [
    {
      fromM: 0,
      toM: 1000,
      url: 'https://imagery.nationalmap.gov/arcgis/rest/services/x/ImageServer/exportImage?a=1&b=2',
    },
  ],
  credits: [
    {
      source: 'Open-Meteo',
      license: 'CC BY 4.0',
      credit: 'Weather data by Open-Meteo.com',
      url: 'https://open-meteo.com/',
      usedFor: 'wind',
    },
  ],
  byHand: {
    start: null,
    finish: null,
    climbs: [],
    notes: ['gravel at the corner'],
    easterEggs: [],
  },
} as unknown as Sheet;

describe('escaping', () => {
  it('escapes the five characters', () => {
    expect(escapeHtml(`<a href="x">&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;',
    );
  });
});

describe('source links', () => {
  it('points at the OpenStreetMap object, the Wikidata item and the article', () => {
    expect(sourceLink('osm:node/1')).toBe('https://www.openstreetmap.org/node/1');
    expect(sourceLink('osm:way/6#0')).toBe('https://www.openstreetmap.org/way/6');
    expect(sourceLink('wikidata:Q7')).toBe('https://www.wikidata.org/wiki/Q7');
    expect(sourceLink('nonsense')).toBeNull();
  });
});

describe('links that came from outside', () => {
  it('allows https on known hosts only', () => {
    expect(safeLink('https://en.wikipedia.org/wiki/Test')).toBe(
      'https://en.wikipedia.org/wiki/Test',
    );
    expect(safeLink('https://commons.wikimedia.org/?curid=1')).not.toBeNull();
    expect(safeLink('https://www.openstreetmap.org/node/1')).not.toBeNull();
    expect(safeLink('javascript:alert(1)')).toBeNull();
    expect(safeLink('http://en.wikipedia.org/wiki/Test')).toBeNull();
    expect(safeLink('https://evil.example.com/wiki/Test')).toBeNull();
    expect(safeLink('https://en.wikipedia.org.evil.example.com/')).toBeNull();
    expect(safeLink('https://user:pw@en.wikipedia.org/')).toBeNull();
    expect(safeLink('not a url')).toBeNull();
  });
  it('shows a link that is not allowed as plain text, never as an href', () => {
    const bad = {
      ...sheet,
      landmarks: {
        ...(sheet.landmarks as object),
        top: [
          {
            rank: 1,
            name: 'Bad Link',
            kind: 'x',
            routeM: 1,
            exitM: null,
            distM: 1,
            side: 'left',
            lat: 1,
            lon: 1,
            score: 1,
            sources: ['osm:node/1'],
            wikidata: null,
            wikipedia: 'javascript:alert(1)',
            photo: { page: 'https://evil.example.com/x', license: 'CC0' },
          },
        ],
        photos: [],
      },
    } as unknown as Sheet;
    const out = renderSheetHtml(bad);
    expect(out).not.toMatch(/href="javascript/i);
    expect(out).not.toContain('href="https://evil.example.com');
    expect(out).toContain('javascript:alert(1)');
  });
});

describe('the review page', () => {
  const html = renderSheetHtml(sheet);
  it('is one self-contained page with no scripts and no external stylesheets', () => {
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<link\b/i);
    expect(html).not.toMatch(/\bsrc="http/i);
  });
  it('titles the page with the course name, escaped, and falls back to the id', () => {
    expect(html).toContain('<title>Course sheet: Test &lt;Race&gt;</title>');
    expect(html).toContain('<h1>Course sheet: Test &lt;Race&gt;</h1>');
    const plain = renderSheetHtml({ ...sheet, name: null } as unknown as Sheet);
    expect(plain).toContain('<h1>Course sheet: test-course</h1>');
  });
  it('states the headline conditions', () => {
    expect(html).toContain('7 mph');
    expect(html).toContain('SW');
    expect(html).toContain('62');
    expect(html).toContain('29%');
    expect(html).toContain('06:25');
  });
  it('draws a wind rose for each window as inline SVG', () => {
    expect((html.match(/<svg[^>]*class="rose"/g) ?? []).length).toBe(2);
  });
  it('draws the strip chart: three rows of cells per point', () => {
    expect((html.match(/<rect class="cell"/g) ?? []).length).toBe(9);
  });
  it('escapes names in the tables', () => {
    expect(html).toContain('Lake &lt;Example&gt;');
    expect(html).toContain('Test &lt;School&gt;');
    expect(html).not.toContain('<School>');
  });
  it('shows unknown road values as unknown, not as a default', () => {
    expect(html).toContain('unknown');
  });
  it('links the sources, the aerial pictures and the photo reference', () => {
    expect(html).toContain('href="https://www.openstreetmap.org/node/1"');
    expect(html).toContain('href="https://www.wikidata.org/wiki/Q7"');
    expect(html).toContain('exportImage?a=1&amp;b=2"');
    expect(html).toContain('href="https://commons.wikimedia.org/?curid=11">photo (CC BY 3.0)</a>');
    expect(html).not.toMatch(/author|by Example/i);
  });
  it('lists the credits and what a person wrote by hand', () => {
    expect(html).toContain('Weather data by Open-Meteo.com');
    expect(html).toContain('gravel at the corner');
  });
  it('says so when a part is unavailable', () => {
    const broken = { ...sheet, water: { unavailable: 'overpass: down' } } as unknown as Sheet;
    const out = renderSheetHtml(broken);
    expect(out).toContain('unavailable');
    expect(out).toContain('overpass: down');
  });
  describe('the sea', () => {
    const withSea = {
      ...sheet,
      sea: {
        nearestM: 1234,
        atM: 805,
        side: 'left',
        spans: [
          [0, 1609],
          [4828, 6437],
        ],
      },
      points: (sheet as unknown as { points: object[] }).points.map((p, i) => ({
        ...p,
        seaM: [1234, 2500, i === 2 ? null : 4800][i],
      })),
    } as unknown as Sheet;
    const out = renderSheetHtml(withSea);
    it('adds one line to the conditions and one row to the strip', () => {
      expect(out).toContain(
        '<li><b>Sea</b>: 1.2 km at the nearest, on the left, mile 0.0 to 1.0; mile 3.0 to 4.0</li>',
      );
      expect((out.match(/<rect class="cell"/g) ?? []).length).toBe(12);
      expect(out).toContain('>Sea</text>');
    });
    it('leaves both out when the course has no sea', () => {
      for (const none of [null, undefined]) {
        const plain = renderSheetHtml({ ...sheet, sea: none } as unknown as Sheet);
        expect(plain).not.toContain('<b>Sea</b>');
        expect(plain).not.toContain('>Sea</text>');
        expect((plain.match(/<rect class="cell"/g) ?? []).length).toBe(9);
      }
    });
    it('says why when the sea could not be read, escaped', () => {
      const gone = renderSheetHtml({
        ...sheet,
        sea: { unavailable: 'overpass <down>' },
      } as unknown as Sheet);
      expect(gone).toContain('<b>Sea</b>: unavailable: overpass &lt;down&gt;');
      expect(gone).not.toContain('<down>');
      expect((gone.match(/<rect class="cell"/g) ?? []).length).toBe(9);
    });
    it('says so when no stretch is within 3 km', () => {
      const far = renderSheetHtml({
        ...sheet,
        sea: { nearestM: 4100, atM: 0, side: 'right', spans: [] },
      } as unknown as Sheet);
      expect(far).toContain('4.1 km at the nearest, on the right, no stretch within 3 km');
    });
  });
});

it('formats fractional twilight hours as local clock minutes', () => {
  const out = renderSheetHtml({
    ...sheet,
    race: { ...sheet.race, hours: [18.25, 19.75] },
    sun: { ...sheet.sun, atStart: { ...sheet.sun.atStart, hour: 18.25 } },
  } as Sheet);
  expect(out).toContain('18:15 to 19:45');
  expect(out).toContain('at 18:15');
  expect(out).not.toContain('18.25:00');
});
