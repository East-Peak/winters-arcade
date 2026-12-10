import { expect, it } from 'vitest';
import { characterComparison, characterHtml } from './characterReport';
import { buildCharacter } from './character';
import { makePlane, makeRoute } from './geo';
const plane = makePlane(38, -122);
const character = buildCharacter(
  makeRoute([plane.ll(0, 0), plane.ll(100, 0)]),
  { features: [], warnings: [] },
  plane,
);
it('shows unknown, sampling method, source and run lengths in the HTML', () => {
  const html = characterHtml(character);
  expect(html).toContain('Roadside character');
  expect(html).toContain('unknown');
  expect(html).toContain('25 m');
  expect(html).toContain('ODbL');
  expect(html).toContain('left');
  expect(characterHtml({ ...character, summary: '<script>' })).not.toContain('<script>');
});
it('does not flag lack of evidence as proof a look disagrees', () => {
  expect(characterComparison('cats-hill-classic', 'city-streets', character).flag).toBe(
    'insufficient evidence',
  );
});
it('flags residential versus downtown and respects the current business override', () => {
  const c = {
    ...character,
    shares: { ...character.shares, unknown: 0, residential: 1 },
    segments: character.segments.map((s) => ({
      ...s,
      left: { ...s.left, class: 'residential' as const },
      right: { ...s.right, class: 'residential' as const },
    })),
  };
  expect(characterComparison('cats-hill-classic', 'city-streets', c)).toMatchObject({
    assigned: 'city-streets',
    flag: 'DISAGREES',
  });
  expect(characterComparison('dash-for-cash', 'city-streets', c).assigned).toBe('business-park');
});
it('compares each measured bin against the existing look at that distance', () => {
  const c = {
    ...character,
    shares: { ...character.shares, unknown: 0, residential: 1 },
    segments: character.segments.map((s) => ({
      ...s,
      left: { ...s.left, class: 'residential' as const },
      right: { ...s.right, class: 'residential' as const },
    })),
  };
  const row = characterComparison(
    'example',
    {
      biome: 'city-streets',
      lengthM: character.lengthM,
      stretches: [{ fromM: 0, toM: character.lengthM, biome: 'business-park' }],
    },
    c,
  );
  expect(row.assigned).toBe('business-park');
  expect(row.disagreementShare).toBeCloseTo(1);
});
it('does not present ignored compact look data as the shipped handcrafted scenery', () => {
  expect(characterComparison('berkeley-hills', 'city-streets', character).assigned).toBe(
    'handcrafted Berkeley',
  );
  expect(characterComparison('pescadero', 'redwood', character).flag).toBe(
    'handcrafted: inspect manually',
  );
});
