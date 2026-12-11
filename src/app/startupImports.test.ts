import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

/** Follow runtime imports only: catches an accidental static path around a lazy boundary. */
function eagerFiles(entry: string, seen = new Set<string>()): Set<string> {
  const file = resolve(entry);
  if (seen.has(file)) return seen;
  seen.add(file);
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  for (const node of source.statements) {
    if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) continue;
    if (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly) continue;
    if (ts.isExportDeclaration(node) && node.isTypeOnly) continue;
    if (ts.isImportDeclaration(node) && node.importClause && !node.importClause.name) {
      const bindings = node.importClause.namedBindings;
      if (bindings && ts.isNamedImports(bindings) && bindings.elements.every((e) => e.isTypeOnly))
        continue;
    }
    if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) continue;
    const name = node.moduleSpecifier.text;
    if (!name.startsWith('.')) continue;
    const base = resolve(dirname(file), name);
    const next = [`${base}.ts`, `${base}/index.ts`].find(existsSync);
    if (next) eagerFiles(next, seen);
  }
  return seen;
}
it('keeps picker, results screens, racer preview and tutorial runtime outside the eager main graph', () => {
  const eager = eagerFiles('src/main.ts');
  for (const file of [
    'src/audio/toneBackend.ts',
    'src/app/stageView.ts',
    'src/ui/screens.ts',
    'src/ui/seasonTitle.ts',
    'src/seasonPicker/calendar.ts',
    'src/ui/racerScreen.ts',
    'src/tutorial/session.ts',
    'src/tutorial/race.ts',
    'src/tutorial/panel.ts',
  ]) {
    expect(eager.has(resolve(file)), file).toBe(false);
  }
});
