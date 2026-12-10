import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'prettier';
import { makeManifest, sha256 } from '../src/coursePipeline/manifest.ts';
export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const courseReader =
  (external = {}) =>
  (path) => {
    if (path.startsWith('@code/'))
      return JSON.stringify(
        codeFiles(path.slice(6)).map((p) => [p, sha256(readFileSync(resolve(root, p)))]),
      );
    const prefix = Object.keys(external).find((p) => path.startsWith(`${p}/`));
    if (prefix && !external[prefix]) return undefined;
    const full = prefix
      ? resolve(external[prefix], path.slice(prefix.length + 1))
      : resolve(root, path);
    try {
      return readFileSync(full);
    } catch (e) {
      if (e.code === 'ENOENT') return undefined;
      throw e;
    }
  };
const codeFiles = (dir) =>
  readdirSync(resolve(root, dir), { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? codeFiles(`${dir}/${e.name}`)
        : /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name)
          ? [`${dir}/${e.name}`]
          : [],
    )
    .sort();
const code = (dir) => [`@code/${dir}`];
export function courseStages(id, read = courseReader()) {
  const dir = `courses-src/${id}`,
    out = `${dir}/out`;
  const course = JSON.parse(read(`${dir}/course.json`));
  const route = `${dir}/${course.route.file}`;
  const geometryOutputs = [
    'draft.json',
    'game.json',
    'road.json',
    'ring.json',
    'report.md',
    'review.html',
  ].map((f) => `${out}/${f}`);
  const stages = [
    {
      id: 'geometry',
      inputs: [
        route,
        `${dir}/course.json`,
        ...code('src/courseDraft'),
        ...code('src/track'),
        'src/courseRing/courseRing.ts',
        'scripts/course-draft.mjs',
        'courses-src/winters/course.json',
        'src/data/course-profile.json',
      ],
      outputs: geometryOutputs,
      versions: { schema: 'course/1', compiler: 'course-draft/1' },
      dependsOn: [],
    },
    {
      id: 'sheet',
      inputs: [
        route,
        `${dir}/course.json`,
        `@map/${id}.osm`,
        ...code('src/courseSheet'),
        'scripts/course-sheet.mjs',
        'src/courseBuilder/cache.ts',
        'src/seasonPicker/calendar.data.json',
        ...code('src/courseDraft'),
      ],
      outputs: [`${out}/sheet.json`, `${out}/sheet.html`],
      versions: { schema: 'sheet/1', compiler: 'sheet/1' },
      dependsOn: ['geometry'],
    },
    {
      id: 'look',
      inputs: [
        `${out}/game.json`,
        `${out}/sheet.json`,
        `${dir}/course.json`,
        ...code('src/render'),
        'scripts/courses-looks.mjs',
      ],
      outputs: [`${out}/look.json`],
      versions: { compiler: 'look/1', kit: 'scenery/1' },
      dependsOn: ['sheet'],
    },
  ];
  if (JSON.parse(read(`${out}/sheet.json`) ?? '{}').character)
    stages[1].inputs.push(`@built/${id}.osm`, 'scripts/courses-character.mjs');
  if (existsSync(resolve(root, `${out}/frontage.json`)))
    stages.push({
      id: 'frontage',
      inputs: [
        route,
        `${out}/sheet.json`,
        `@built/${id}.osm`,
        `@map/${id}.osm`,
        ...code('src/courseSheet'),
        'src/render/frontageLook.ts',
        'scripts/courses-frontage.mjs',
      ],
      outputs: [`${out}/frontage.json`],
      versions: { compiler: 'frontage/1', kit: 'frontage/1' },
      dependsOn: ['sheet'],
    });
  if (id === 'cats-hill-classic')
    stages.push({
      id: 'dressing',
      inputs: [
        route,
        `${out}/game.json`,
        `${out}/frontage.json`,
        '@lap/cats-hill-lap-reference-2026-12-10.md',
        ...code('src/render'),
        ...code('src/courseDraft'),
        'scripts/courses-dressing.mjs',
      ],
      outputs: [`${out}/dressing.json`],
      versions: { schema: 'dressing/1', compiler: 'dressing/1', kit: 'course-dressing/1' },
      dependsOn: ['geometry', 'frontage', 'look'],
    });

  if (existsSync(resolve(root, `${out}/aerial-width.json`)))
    stages.push({
      id: 'aerial-width',
      inputs: [
        route,
        `${dir}/course.json`,
        `${dir}/aerial-source.json`,
        ...code('src/aerialWidth'),
        'src/courseDraft/gpx.ts',
        'src/courseSheet/geo.ts',
        'scripts/courses-aerial.mjs',
        'src/courseBuilder/cache.ts',
        'src/courseBuilder/work.ts',
        'scripts/aerial-image.py',
        ...(id === 'cats-hill-classic' ? ['@lap/cats-hill-lap-reference-2026-12-10.md'] : []),
        ...(existsSync(resolve(root, `${dir}/width-corrections.json`))
          ? [`${dir}/width-corrections.json`]
          : []),
      ],
      outputs: [`${out}/aerial-width.json`],
      versions: { schema: 'aerial-width/1', compiler: 'aerial-width/1' },
      dependsOn: [],
    });

  for (const s of stages)
    s.inputs.push(
      'package-lock.json',
      'scripts/course-manifest.mjs',
      'src/coursePipeline/manifest.ts',
    );
  const cache = `${dir}/cache/sheet`;
  if (existsSync(resolve(root, cache)))
    stages
      .find((s) => s.id === 'sheet')
      .inputs.push(
        ...readdirSync(resolve(root, cache))
          .sort()
          .map((f) => `${cache}/${f}`),
      );
  return stages;
}

/** Called only by a successful producer, after its complete outputs have been written. */
export async function recordGeneratedStage(id, stage, external = {}) {
  const read = courseReader(external),
    spec = courseStages(id, read).find((s) => s.id === stage);
  if (!spec) throw new Error(`unknown stage ${stage}`);
  const path = `courses-src/${id}/manifest.json`;
  const bytes = read(path);
  const manifest = bytes ? JSON.parse(bytes) : { schema: 1, course: id, stages: {} };
  const receipt = makeManifest(id, [{ ...spec, dependsOn: [] }], read).stages[stage];
  receipt.dependsOn = [...spec.dependsOn].sort();
  manifest.stages[stage] = receipt;
  manifest.stages = Object.fromEntries(
    Object.entries(manifest.stages).sort(([a], [b]) => a.localeCompare(b)),
  );
  writeFileSync(resolve(root, path), await format(JSON.stringify(manifest), { parser: 'json' }));
}
