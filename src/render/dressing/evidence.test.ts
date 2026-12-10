import { catsHillFacts } from './catsHillFacts';
import { expect, it } from 'vitest';
import { compileDressing } from './compile';
import { catsHillSource } from './catsHill';
import game from '../../../courses-src/cats-hill-classic/out/game.json';
import { lintLapSheet } from './evidence';
const factual = [
  {
    stretch: 'crest',
    frames: [103, 113],
    confidence: 'low',
    architecture: ['porch', 'gable'],
    materials: ['wood', 'asphalt'],
    vegetation: ['broadleaf'],
    side: 'both',
  },
];
it('accepts generic spatial facts only at the lap-sheet interface', () => {
  expect(() => lintLapSheet(factual, ['crest'])).not.toThrow();
});
it.each(['name', 'brand', 'team', 'kit', 'people', 'image', 'texture', 'notes'])(
  'rejects %s even when nested or attached to an otherwise valid record',
  (key) => {
    expect(() => lintLapSheet([{ ...factual[0], [key]: 'copied reference' }], ['crest'])).toThrow();
    const source = structuredClone(catsHillSource);
    Object.assign(source.layers.owner[0]!.properties.houses!, { [key]: 'copied reference' });
    expect(() => compileDressing(source, source.route, game.sectors)).toThrow(/content/);
  },
);
it.each(['Jane Smith', 'Acme', 'team stripes', 'blue jersey', 'person portrait', 'reference.jpg'])(
  'rejects free-form factual value %s',
  (text) => {
    expect(() => lintLapSheet([{ ...factual[0], architecture: [text] }], ['crest'])).toThrow();
  },
);
it('rejects content hidden in source, route, anchors, interval fields or extra layers', () => {
  for (const target of ['root', 'route', 'stretch', 'anchor', 'layer', 'interval']) {
    const source = structuredClone(catsHillSource);
    const object =
      target === 'root'
        ? source
        : target === 'route'
          ? source.route
          : target === 'stretch'
            ? source.stretches[0]!
            : target === 'anchor'
              ? source.anchors[0]!
              : target === 'layer'
                ? source.layers
                : (source.layers.generated[0]!.properties.frontage as { value: object[] })
                    .value[0]!;
    Object.assign(object, { brand: 'copied logo' });
    expect(() => compileDressing(source, source.route, game.sectors)).toThrow(/content/);
  }
});

it('checks the actual sanitized Cats Hill lap sheet', () => {
  lintLapSheet(
    catsHillFacts,
    catsHillSource.stretches.map((s) => s.id),
  );
});

it('rejects missing lap stretches or contradictory overlapping side rows', () => {
  expect(() => lintLapSheet(factual, ['crest', 'finish'])).toThrow(/coverage/);
  expect(() => lintLapSheet([...factual, ...factual], ['crest'])).toThrow(/coverage/);
});
