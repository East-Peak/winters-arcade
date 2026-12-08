import { describe, expect, it } from 'vitest';
import { locateOnRoute, makePlane, makeRoute } from './geo';
import {
  densityWord,
  gridPixel,
  mrlcUrl,
  nlcdClassFromRgb,
  planStretches,
  rasterValues,
  sampleSites,
  treeCacheIdentity,
  summarizeSide,
  SITES_PER_SIDE,
} from './trees';
import type { PalettedImage } from './tiff';

describe('density words', () => {
  it('sets the band edges', () => {
    expect(densityWord(0)).toBe('bare');
    expect(densityWord(4.9)).toBe('bare');
    expect(densityWord(5)).toBe('sparse');
    expect(densityWord(19.9)).toBe('sparse');
    expect(densityWord(20)).toBe('scattered');
    expect(densityWord(40)).toBe('wooded');
    expect(densityWord(65)).toBe('dense');
    expect(densityWord(100)).toBe('dense');
    expect(densityWord(null)).toBeNull();
  });
});

describe('land cover colors', () => {
  it('maps the legend colors to class codes, allowing a rounding error', () => {
    expect(nlcdClassFromRgb(70, 107, 159)).toBe(11);
    expect(nlcdClassFromRgb(104, 171, 95)).toBe(41);
    expect(nlcdClassFromRgb(181, 201, 142)).toBe(43);
    expect(nlcdClassFromRgb(226, 226, 193)).toBe(71);
  });
  it('knows nothing of white', () => {
    expect(nlcdClassFromRgb(255, 255, 255)).toBeNull();
  });
});

// An invented road running due east along latitude 10.
const road = makeRoute([
  { lat: 10, lon: 20 },
  { lat: 10, lon: 20.04 },
]);

describe('sites either side of the road', () => {
  const sites = sampleSites(road, 2190);
  it('lays out the same number per side, none on the road itself', () => {
    expect(sites).toHaveLength(SITES_PER_SIDE * 2);
    const left = sites.slice(0, SITES_PER_SIDE);
    const right = sites.slice(SITES_PER_SIDE);
    expect(left.every((p) => p.lat > 10.0003)).toBe(true);
    expect(right.every((p) => p.lat < 9.9997)).toBe(true);
  });
  it('reaches out to 40 m and 80 m', () => {
    const off = [
      ...new Set(sites.slice(0, SITES_PER_SIDE).map((p) => Math.round((p.lat - 10) * 110574))),
    ];
    expect(off).toEqual([40, 80]);
  });
});

// An invented road east for 1 km, then north.
const bend = makeRoute([
  { lat: 10, lon: 20 },
  { lat: 10, lon: 20.00912 },
  { lat: 10.02, lon: 20.00912 },
]);

describe('sites follow the road round a bend', () => {
  const corner = bend.cum[1] as number;
  it('puts the sites ahead of the corner along the road that turned north, then offsets sideways', () => {
    const ahead = sampleSites(bend, corner).slice(0, SITES_PER_SIDE);
    // the left side of a northbound road is west: 40 m off the road line at lon 20.00912
    const far = ahead.filter((p) => p.lat > 10.0015);
    expect(far.length).toBeGreaterThan(0);
    for (const p of far) {
      const westM = (20.00912 - p.lon) * 111320 * Math.cos((10 * Math.PI) / 180);
      expect(westM).toBeGreaterThan(38);
      expect(westM).toBeLessThan(82);
    }
  });
  it('puts the sites behind the corner along the road that ran east, left of it to the north', () => {
    const behind = sampleSites(bend, corner)
      .slice(0, SITES_PER_SIDE)
      .filter((p) => p.lon < 20.0085);
    expect(behind.length).toBeGreaterThan(0);
    for (const p of behind) expect(p.lat).toBeGreaterThan(10.0003);
  });
  it('keeps clear of the road itself at every site', () => {
    for (const s of [0, 500, corner, corner + 700]) {
      for (const p of sampleSites(bend, s)) {
        const l = locateOnRoute(bend, makePlane(10.01, 20.005), p);
        expect(l.dist).toBeGreaterThan(25);
      }
    }
  });
});

describe('what the cached values depend on', () => {
  const groups = [[{ lat: 1.5, lon: 2.5 }], [{ lat: 1.6, lon: 2.6 }]];
  it('is stable and covers url, sample order and kind', () => {
    const a = treeCacheIdentity('https://example.com/map?x=1', groups, 'canopy');
    expect(treeCacheIdentity('https://example.com/map?x=1', groups, 'canopy')).toBe(a);
    expect(treeCacheIdentity('https://example.com/map?x=2', groups, 'canopy')).not.toBe(a);
    expect(treeCacheIdentity('https://example.com/map?x=1', groups, 'landcover')).not.toBe(a);
    expect(
      treeCacheIdentity('https://example.com/map?x=1', [...groups].reverse(), 'canopy'),
    ).not.toBe(a);
  });
  it('carries a version number, so a change of method cannot hit an old entry', () => {
    expect(treeCacheIdentity('u', groups, 'canopy')).toMatch(/^trees-v\d+\n/);
  });
});

describe('stretches and pixels', () => {
  it('plans stretches of 2 km with a box around every site', () => {
    const plan = planStretches(road, 500, 2000);
    expect(plan.length).toBe(3);
    expect(plan[0]?.pointIndexes).toEqual([0, 1, 2, 3]);
    const g = plan[0]!.grid;
    expect(g.south).toBeLessThan(10);
    expect(g.north).toBeGreaterThan(10);
    expect(g.width).toBeGreaterThan(10);
    expect(g.width).toBeLessThanOrEqual(600);
  });
  it('turns a position into a pixel, rows from the top', () => {
    const g = { west: 20, east: 21, south: 10, north: 11, width: 100, height: 100 };
    expect(gridPixel(g, 10.995, 20.005)).toEqual({ col: 0, row: 0 });
    expect(gridPixel(g, 10.005, 20.995)).toEqual({ col: 99, row: 99 });
    expect(gridPixel(g, 12, 20.5)).toBeNull();
  });
  it('builds the map service request', () => {
    const u = new URL(
      mrlcUrl('nlcd_tcc_conus_2021_v2021-4', {
        west: 20,
        east: 21,
        south: 10,
        north: 11,
        width: 50,
        height: 60,
      }),
    );
    expect(u.hostname).toBe('www.mrlc.gov');
    expect(u.searchParams.get('format')).toBe('image/geotiff');
    expect(u.searchParams.get('bbox')).toBe('20.00000,10.00000,21.00000,11.00000');
    expect(u.searchParams.get('width')).toBe('50');
    expect(u.searchParams.get('height')).toBe('60');
  });
});

describe('reading a raster at the sites', () => {
  const grid = { west: 20, east: 20.01, south: 10, north: 10.01, width: 2, height: 2 };
  const img: PalettedImage = {
    width: 2,
    height: 2,
    pixels: Uint8Array.from([5, 150, 60, 255]),
    palette: [],
  };
  it('reads canopy as a percent and blanks no-data values', () => {
    const at = (lat: number, lon: number) => ({ lat, lon });
    const v = rasterValues(
      img,
      grid,
      [
        at(10.0075, 20.0025),
        at(10.0075, 20.0075),
        at(10.0025, 20.0025),
        at(10.0025, 20.0075),
        at(11, 20),
      ],
      'canopy',
    );
    expect(v).toEqual([5, null, 60, null, null]);
  });
  it('reads land cover through the palette colors', () => {
    const lc: PalettedImage = {
      ...img,
      palette: [
        [255, 255, 255],
        [104, 171, 95],
        [226, 226, 193],
      ],
    };
    const small: PalettedImage = { ...lc, pixels: Uint8Array.from([1, 2, 0, 1]) };
    const v = rasterValues(
      small,
      grid,
      [
        { lat: 10.0075, lon: 20.0025 },
        { lat: 10.0075, lon: 20.0075 },
        { lat: 10.0025, lon: 20.0025 },
      ],
      'landcover',
    );
    expect(v).toEqual([41, 71, null]);
  });
});

describe('one side of a point', () => {
  it('averages canopy, words the density and names the commonest cover', () => {
    const s = summarizeSide([10, 20, 30, null], [41, 41, 71, null]);
    expect(s).toEqual({ canopyPct: 20, density: 'scattered', landCover: 'Deciduous forest' });
  });
  it('is unknown when there is nothing to read', () => {
    expect(summarizeSide([null, null], [null, null])).toEqual({
      canopyPct: null,
      density: null,
      landCover: null,
    });
  });
});
