import { expect, it } from 'vitest';
import { waterQuery } from './water';
import { seaQuery } from './sea';
import { roadsQuery } from './roads';
import { nearQuery, farQuery, railQuery } from './landmarks';

it('pins every original query byte, including output order and whitespace', () => {
  const line = '37.00000,-122.00000,37.01000,-122.02000';
  expect([
    waterQuery(line),
    seaQuery(line),
    roadsQuery(line),
    nearQuery(line),
    farQuery(line),
    railQuery(line),
  ]).toMatchSnapshot();
});

it('renders the six data specs exactly as the existing entry points', async () => {
  const { LAYER_SPECS, renderQuery } = await import('./layerSpecs');
  expect(LAYER_SPECS.map((s) => renderQuery(s, '1,2,3,4'))).toEqual(
    [waterQuery, seaQuery, roadsQuery, nearQuery, farQuery, railQuery].map((q) => q('1,2,3,4')),
  );
});
