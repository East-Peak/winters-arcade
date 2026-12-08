import { describe, expect, it } from 'vitest';
import { aroundLine, overpassBody, parseReduced, reduceOverpass } from './overpass';

const enc = (o: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(o));

describe('Overpass answers', () => {
  const raw = {
    version: 0.6,
    elements: [
      {
        type: 'way',
        id: 7,
        bounds: { minlat: 1, minlon: 2, maxlat: 3, maxlon: 4 },
        nodes: [1, 2],
        geometry: [
          { lat: 10.123456789, lon: 20.987654321 },
          { lat: 10.2, lon: 20.9 },
        ],
        tags: {
          name: 'Pond Lane',
          highway: 'residential',
          'addr:street': 'dropped',
          surface: 'asphalt',
        },
      },
      {
        type: 'node',
        id: 8,
        lat: 10.5,
        lon: 20.5,
        tags: { amenity: 'school', name: 'Test School' },
      },
      {
        type: 'relation',
        id: 9,
        tags: { natural: 'water', name: 'Lake Example' },
        members: [
          {
            type: 'way',
            ref: 1,
            role: 'outer',
            geometry: [
              { lat: 1, lon: 2 },
              { lat: 1.5, lon: 2.5 },
            ],
          },
          { type: 'node', ref: 5, role: 'label' },
        ],
      },
      { type: 'way', id: 10, center: { lat: 11, lon: 21 }, tags: { place: 'hamlet' } },
    ],
  };
  const reduced = parseReduced(reduceOverpass(enc(raw)));
  it('keeps what the sheet reads and rounds positions to about a meter', () => {
    expect(reduced).toHaveLength(4);
    expect(reduced[0]).toEqual({
      type: 'way',
      id: 7,
      tags: { name: 'Pond Lane', highway: 'residential', surface: 'asphalt' },
      geom: [
        [10.12346, 20.98765],
        [10.2, 20.9],
      ],
    });
    expect(reduced[1]).toEqual({
      type: 'node',
      id: 8,
      tags: { amenity: 'school', name: 'Test School' },
      pos: [10.5, 20.5],
    });
  });
  it('keeps relation members that have a shape and a center when given', () => {
    expect(reduced[2]?.members).toEqual([
      {
        role: 'outer',
        geom: [
          [1, 2],
          [1.5, 2.5],
        ],
      },
    ]);
    expect(reduced[3]?.pos).toEqual([11, 21]);
  });
  it('treats a timeout remark or a missing element list as a bad answer', () => {
    expect(() =>
      reduceOverpass(
        enc({ elements: [], remark: 'runtime error: Query timed out in "query" at line 3' }),
      ),
    ).toThrow();
    expect(() => reduceOverpass(enc({ elements: [], remark: 'Query timed out' }))).toThrow();
    expect(() => reduceOverpass(enc({ version: 0.6 }))).toThrow();
    expect(parseReduced(reduceOverpass(enc({ elements: [] })))).toEqual([]);
  });
  it('treats a server runtime error as a bad answer', () => {
    expect(() =>
      reduceOverpass(enc({ elements: [], remark: 'runtime error: Query timed out' })),
    ).toThrow(/runtime/);
    expect(() => reduceOverpass(new TextEncoder().encode('<html>busy</html>'))).toThrow();
  });
});

describe('queries', () => {
  it('encodes the body as a form field', () => {
    expect(overpassBody('[out:json];')).toBe('data=%5Bout%3Ajson%5D%3B');
  });
  it('writes a polyline for an around filter', () => {
    expect(
      aroundLine([
        { lat: 1.234567, lon: 2.5 },
        { lat: 3, lon: 4 },
      ]),
    ).toBe('1.23457,2.50000,3.00000,4.00000');
  });
});
