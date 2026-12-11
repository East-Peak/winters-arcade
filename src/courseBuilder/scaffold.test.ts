import { expect, it } from 'vitest';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scaffoldCourse } from './scaffold';
it('scaffolds an unapproved request and checklist without inventing shape or overwriting', () => {
  const root = mkdtempSync(join(tmpdir(), 'new-course-'));
  scaffoldCourse(root, 'sample-loop');
  const path = join(root, 'courses-src/sample-loop');
  const r = JSON.parse(readFileSync(join(path, 'route-request.json'), 'utf8'));
  expect(r.source).toEqual({ url: '', date: '' });
  expect(r.legs).toEqual([]);
  expect(r.startFinish).toBeNull();
  expect(existsSync(join(path, 'CHECKLIST.md'))).toBe(true);
  expect(() => scaffoldCourse(root, 'sample-loop')).toThrow();
  expect(() => scaffoldCourse(root, '../escape')).toThrow();
});
