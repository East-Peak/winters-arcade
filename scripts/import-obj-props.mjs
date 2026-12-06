// Usage: node scripts/import-obj-props.mjs <folder with Cow.obj, Cow.mtl, ...>
// Reads each animal's OBJ and MTL as text (nothing is run) and writes src/render/props/animals.generated.ts.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { URL } from 'node:url';
import { buildAnimal, emitModule } from './lib/objProps.mjs';

/** What each animal is called here, its source file, and its real-world size in meters. */
const ANIMALS = {
  cow: { file: 'Cow', length: 2.4 },
  horse: { file: 'Horse', length: 2.4 },
  sheep: { file: 'Sheep', length: 1.2 },
  pig: { file: 'Pig', length: 1.3 },
  llama: { file: 'Llama', height: 1.7 },
  pug: { file: 'Pug', height: 0.3 },
};

/** The far stand-in of each animal is its own model with the vertices clustered on a grid, this many triangles. */
const FAR = { min: 60, max: 120 };

const folder = process.argv[2];
if (!folder) {
  console.error('usage: node scripts/import-obj-props.mjs <folder>');
  process.exit(1);
}
const built = {};
for (const [name, { file, ...target }] of Object.entries(ANIMALS)) {
  const a = buildAnimal(
    readFileSync(join(folder, `${file}.obj`), 'utf8'),
    readFileSync(join(folder, `${file}.mtl`), 'utf8'),
    target,
    FAR,
  );
  built[name] = a;
  console.log(
    `${name}: ${a.tris.length / 3} triangles, size ${a.size.join(' x ')} m, ${a.far.tris.length / 3} far (cell ${a.far.cell} mm), ${a.flipped ? 'turned round to face +z' : 'already facing +z'}`,
  );
}
const out = new URL('../src/render/props/animals.generated.ts', import.meta.url);
const text = emitModule(built, 'Quaternius, "Farm Animals Animated" pack');
writeFileSync(out, text);
console.log(`wrote ${out.pathname}: ${text.length} bytes, ${text.split('\n').length} lines`);
