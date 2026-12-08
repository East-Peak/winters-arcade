import { describe, expect, it } from 'vitest';
import { chooseKomClimb } from './kom';

const climbs = [
  {
    id: 'castro',
    name: 'Castro Ranch Road',
    footM: 100,
    summitM: 300,
    main: false,
    rank: 'named' as const,
  },
  {
    id: 'mama',
    name: 'Mama Bear',
    footM: 1000,
    summitM: 1200,
    main: false,
    rank: 'named' as const,
  },
  {
    id: 'papa',
    name: 'Papa Bear',
    footM: 2000,
    summitM: 2500,
    main: true,
    rank: 'decisive' as const,
  },
];

describe('chooseKomClimb', () => {
  it('puts the KOM on the main climb when the finish is elsewhere', () => {
    expect(chooseKomClimb(climbs, 4000)).toEqual({ climb: climbs[2] });
  });

  it('moves it to the previous climb by summit when the finish stands on the main summit', () => {
    const r = chooseKomClimb(climbs, 2500);
    expect(r.climb.id).toBe('mama');
    expect(r.note).toMatch(/KOM.*Mama Bear.*Papa Bear/);
  });

  it('counts a finish within 100 m of the summit as standing on it', () => {
    expect(chooseKomClimb(climbs, 2450).climb.id).toBe('mama');
    expect(chooseKomClimb(climbs, 2300).climb.id).toBe('papa');
  });

  it('keeps the main climb when there is no earlier one', () => {
    const only = [climbs[2]!];
    expect(chooseKomClimb(only, 2500).climb.id).toBe('papa');
  });
});
