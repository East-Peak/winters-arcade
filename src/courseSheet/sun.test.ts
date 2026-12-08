import { describe, expect, it } from 'vitest';
import { sunFacts, sunPosition, zonedInstant } from './sun';

describe('local clock to UTC', () => {
  it('applies daylight saving by the zone rules', () => {
    expect(zonedInstant(2024, 4, 17, 8, 0, 'America/Los_Angeles').toISOString()).toBe(
      '2024-04-17T15:00:00.000Z',
    );
    expect(zonedInstant(2024, 1, 17, 8, 0, 'America/Los_Angeles').toISOString()).toBe(
      '2024-01-17T16:00:00.000Z',
    );
  });
});

describe('sun position', () => {
  it('stands nearly overhead at the equator at the March equinox noon', () => {
    const p = sunPosition(0, 0, new Date('2020-03-20T12:00:00Z'));
    expect(p.elevationDeg).toBeGreaterThan(88);
  });
  it('is below the horizon at local midnight and to the east in the morning', () => {
    expect(sunPosition(37.9, -122.2, new Date('2024-04-17T09:00:00Z')).elevationDeg).toBeLessThan(
      0,
    );
    const am = sunPosition(37.8884, -122.1945, new Date('2024-04-17T15:00:00Z'));
    expect(am.elevationDeg).toBeGreaterThan(15);
    expect(am.elevationDeg).toBeLessThan(19);
    expect(am.azimuthDeg).toBeGreaterThan(80);
    expect(am.azimuthDeg).toBeLessThan(95);
  });
});

describe('sun facts for a race', () => {
  const f = sunFacts(37.8884, -122.1945, 2024, '04-17', 8, 'America/Los_Angeles');
  it('finds sunrise within a few minutes of the published time', () => {
    const [h, m] = (f.sunrise as string).split(':').map(Number) as [number, number];
    expect(h).toBe(6);
    expect(m).toBeGreaterThanOrEqual(21);
    expect(m).toBeLessThanOrEqual(31);
  });
  it('gives elevation and azimuth at the start hour', () => {
    expect(f.atStart.hour).toBe(8);
    expect(f.atStart.elevationDeg).toBeGreaterThan(15);
    expect(f.atStart.azimuthDeg).toBeGreaterThan(80);
  });
  it('has no sunrise at a polar-night latitude', () => {
    expect(sunFacts(80, 0, 2024, '12-21', 8, 'UTC').sunrise).toBeNull();
  });
});
