import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runDraft } from './run';

const read = (name: string) =>
  readFileSync(new URL('../../courses-src/' + name, import.meta.url), 'utf8');
const berkeley = {
  courseJson: JSON.parse(read('berkeley-hills/course.json')) as unknown,
  route: { kind: 'gpx', text: read('berkeley-hills/route.gpx') } as const,
  hashes: { route: 'r', course: 'c' },
};

describe('runDraft on Berkeley Hills', () => {
  const out = runDraft(berkeley);

  it('writes the four files, named', () => {
    expect(Object.keys(out).sort()).toEqual([
      'draft.json',
      'report.md',
      'review.html',
      'road.json',
    ]);
  });

  it('writes a road in the shape the game reads, a point every 100 m', () => {
    const road = JSON.parse(out['road.json'] as string);
    expect(Object.keys(road)).toEqual(['length_m', 'step_m', 'points']);
    expect(road.step_m).toBe(100);
    expect(road.points[1].m).toBe(100);
    expect(Object.keys(road.points[0])).toEqual(['lat', 'lon', 'm', 'ele']);
  });

  it('writes the same bytes on every run', () => {
    expect(runDraft(berkeley)).toEqual(out);
  });

  it('ends every file with a newline', () => {
    for (const text of Object.values(out)) expect(text.endsWith('\n')).toBe(true);
  });

  it('names the course in the report and the page', () => {
    expect(out['report.md']).toContain('Berkeley Hills Road Race');
    expect(out['review.html']).toContain('Map data © OpenStreetMap contributors');
  });
});
