// Offline orchestrator. No source outputs or shipped definitions are written.
import { resolve } from 'node:path';
import { root } from './course-manifest.mjs';
import { buildContext, courseIds, json } from './lib/courseBuilder.mjs';
import { workPaths } from '../src/courseBuilder/work.ts';
import { execute, selectStages, statusRows } from '../src/courseBuilder/runner.ts';
import { scaffoldCourse } from '../src/courseBuilder/scaffold.ts';
const args = process.argv.slice(2);
if (args[0] === 'new') {
  const at = args.indexOf('--root');
  const target = args.filter((a, i) => i > 0 && a !== '--root' && args[i - 1] !== '--root');
  if (target.length !== 1 || (at >= 0 && !args[at + 1]))
    throw Error('usage: npm run course -- new <id>');
  console.log(
    `Created ${scaffoldCourse(at >= 0 ? resolve(args[at + 1]) : root, target[0])}\nNext: fill route-request.json (cited source required), then follow CHECKLIST.md.`,
  );
  process.exit(0);
}
const parsed = args,
  options = {},
  positional = [];
for (let i = 0; i < parsed.length; i++) {
  const arg = parsed[i];
  if (['--stage', '--from', '--work-dir'].includes(arg)) {
    if (!parsed[i + 1] || parsed[i + 1].startsWith('--')) throw Error(`${arg} needs a value`);
    options[arg.slice(2)] = parsed[++i];
  } else if (['--status', '--dry-run', '--all-criteriums', '--all'].includes(arg))
    options[arg.slice(2)] = true;
  else if (['--lap', '--kit-matrix'].includes(arg))
    throw Error(`${arg}: deferred at the core-builder boundary; see course-builder-2026-12-10.md`);
  else if (arg.startsWith('--')) throw Error(`unknown option ${arg}`);
  else positional.push(arg);
}
if (options.all && positional.length !== 1) throw Error('--all needs exactly one course');
if (positional.length > 1 || (positional.length && options['all-criteriums']))
  throw Error('select one course or --all-criteriums');
const all = courseIds();
if (positional.length && !all.includes(positional[0]))
  throw Error(`unknown course ${positional[0]}`);
if (!positional.length && !options.status && !options['all-criteriums'])
  throw Error(
    'usage: npm run course -- <id> [--all | --stage x | --from x] [--dry-run] [--work-dir path], or new <id>, --status, --all-criteriums',
  );
const ids = positional.length
  ? positional
  : all.filter(
      (id) =>
        !options['all-criteriums'] ||
        json(resolve(root, 'courses-src', id, 'course.json')).kind === 'criterium',
    );
let blocked = false;
for (const id of ids) {
  const override = options['work-dir']
    ? positional.length
      ? options['work-dir']
      : resolve(options['work-dir'], id)
    : undefined;
  const paths = workPaths(root, id, override),
    ctx = buildContext(id, paths);
  const selection = {
    ...(options.stage && { stage: options.stage }),
    ...(options.from && { from: options.from }),
  };
  const selected = selectStages(ctx.registry, selection);
  const rows = options.status
    ? statusRows(id, ctx.registry, ctx.saved, ctx.read)
    : (
        await execute(id, ctx.registry, ctx.saved, ctx.read, {
          ...selection,
          dryRun: Boolean(options['dry-run']),
          save: ctx.save,
          writeBrief: ctx.writeBrief,
        })
      ).rows;
  console.log(
    `\nCourse: ${id}${options['dry-run'] ? ' — DRY RUN (no writes)' : ''}\nStage             State    Evidence coverage`,
  );
  for (const row of rows)
    console.log(
      `${row.id.padEnd(18)}${row.state.padEnd(9)}${ctx.coverage(row.id) ?? row.coverage}`,
    );
  const pending = rows.filter((r) => selected.has(r.id) && r.state !== 'fresh');
  if (pending.length) blocked = true;
  if (!options.status) {
    if (options.all && pending.length) console.log(`Blocked stages (${pending.length}):`);
    for (const row of pending)
      console.log(
        `  ${row.id}: ${row.reason || ctx.registry.find((s) => s.id === row.id).requirement}`,
      );
    if (!options['dry-run'] && pending.length) console.log(`Briefs: ${paths.briefs}`);
  }
}
if (blocked && !options.status && !options['dry-run']) process.exitCode = 2;
