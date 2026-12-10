import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { hash } from './fetch';
import type { Sample, Interval } from './measure';
const root = resolve(import.meta.dirname, '../..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');
const ids = readdirSync(resolve(root, 'courses-src')).filter((id) => {
  const p = `courses-src/${id}/course.json`;
  return existsSync(resolve(root, p)) && JSON.parse(read(p)).kind === 'criterium';
});
it('contains evidence for the whole 22-course denominator, with no silent unknown filling', () => {
  expect(ids).toHaveLength(22);
  for (const id of ids) {
    const prefix = `courses-src/${id}`,
      path = `${prefix}/out/aerial-width.json`,
      data = JSON.parse(read(path));
    const samples: Sample[] = data.samples,
      candidates: Sample[] = data.candidates,
      resolved: Interval[] = data.resolved;
    expect(data.status).toBe('review-required');
    expect(data.route.sha256).toBe(hash(read(`${prefix}/route.gpx`)));
    expect(samples.length).toBe(Math.ceil(data.route.lengthM / 5));
    expect(candidates).toHaveLength(samples.length);
    samples.forEach((s, i) => {
      expect(s.s).toBe(i * 5);
      if (s.widthM !== null) {
        expect(s.widthM).toBeGreaterThan(0);
        expect(s.confidence).toBe(0.7);
        expect(s.widthM).toBe(candidates[i]!.widthM);
      } else expect(s.offsetM).toBeNull();
    });
    expect(resolved[0]!.startM).toBe(0);
    expect(resolved.at(-1)!.endM).toBe(data.route.lengthM);
    resolved.forEach((s, i) => {
      expect(s.endM).toBeGreaterThan(s.startM);
      if (i) expect(s.startM).toBe(resolved[i - 1]!.endM);
      if (id !== 'cats-hill-classic') expect(['aerial', 'owner']).toContain(s.source);
    });
    const manifest = JSON.parse(read(`${prefix}/manifest.json`));
    expect(manifest.stages['aerial-width'].outputs[path]).toBe(hash(read(path)));
    expect(manifest.sources.aerial).toEqual(data.provenance);
    expect(
      data.provenance.tiles.every(
        (t: { size: number; cacheFile: string }) =>
          t.size <= 4000 &&
          t.cacheFile.startsWith(`/private/tmp/claude-501/s/164945231030/scratchpad/aerial/${id}/`),
      ),
    ).toBe(true);
  }
});
