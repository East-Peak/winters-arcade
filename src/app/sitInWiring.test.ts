import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('wires the exact switch into races and appends its own best-time suffix', () => {
  const main = readFileSync(new URL('../main.ts', import.meta.url), 'utf8');
  expect(main).toContain('const effortMode = parseEffortMode(params)');
  expect(main).toMatch(/createRace\(track,[\s\S]*?effortMode,/);
  expect(main).toContain('+ effortSuffix(effortMode)');
});
