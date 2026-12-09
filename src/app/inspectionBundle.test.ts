import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

it('keeps the course and look catalogs outside the static first-load import graph', () => {
  const seen = new Set<string>();
  const pending = [resolve('src/main.ts')];
  while (pending.length) {
    const path = pending.pop()!;
    if (seen.has(path)) continue;
    seen.add(path);
    if (!path.endsWith('.ts')) continue;
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest);
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
      if (ts.isImportDeclaration(statement) && statement.importClause?.isTypeOnly) continue;
      if (ts.isExportDeclaration(statement) && statement.isTypeOnly) continue;
      const spec = statement.moduleSpecifier;
      if (!spec || !ts.isStringLiteral(spec) || !spec.text.startsWith('.')) continue;
      const base = resolve(dirname(path), spec.text);
      const next = [base, `${base}.ts`, `${base}/index.ts`].find(
        (file) => existsSync(file) && /\.(ts|json)$/.test(file),
      );
      if (next) pending.push(next);
    }
  }
  expect(seen.has(resolve('src/game/race.ts'))).toBe(true);
  expect(seen.has(resolve('src/track/courses/catalog.ts'))).toBe(false);
  expect(seen.has(resolve('src/app/inspectionLook.ts'))).toBe(false);
  expect([...seen].filter((path) => /\/out\/(sheet|look)\.json$/.test(path))).toEqual([]);
});
