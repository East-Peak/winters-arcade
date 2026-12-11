import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
export const routeTemplate = (venue = '') => ({
  schema: 1,
  status: "awaiting owner's source",
  venue,
  source: { url: '', date: '' },
  startFinish: null,
  direction: '',
  lapCountHint: null,
  citedLengthM: null,
  toleranceFraction: 0.05,
  legs: [],
});
export function scaffoldCourse(root: string, id: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw Error('invalid course id');
  const parent = resolve(root, 'courses-src');
  mkdirSync(parent, { recursive: true });
  const dir = resolve(parent, id);
  mkdirSync(dir); // Exclusive: never overwrite an existing course.
  writeFileSync(
    resolve(dir, 'route-request.json'),
    JSON.stringify(routeTemplate(), null, 2) + '\n',
    { flag: 'wx' },
  );
  writeFileSync(
    resolve(dir, 'CHECKLIST.md'),
    '# New course checklist\n\n- [ ] Owner supplies dated source for shape, roads, direction, start/finish and cited lap length.\n- [ ] Fill route-request.json; no guessed venue or road order.\n- [ ] Supply complete local OSM ways in external cache/map/<id>.osm.\n- [ ] Run route; review every junction and mapped segment.\n- [ ] Supply route-hash-bound elevation-input.json in external work directory.\n- [ ] Author course.json with source-qualified sections and anchors.\n- [ ] Run --all; resolve every blocked stage and geometry-lint finding.\n- [ ] Review candidate and look packs before menu promotion.\n',
    { flag: 'wx' },
  );
  return dir;
}
