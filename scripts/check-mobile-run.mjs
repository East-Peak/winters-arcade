// Keep npm's full-run build behavior; let listing/invalid selection finish without a build.
import { command } from './lib/gateProcess.mjs';
import { parseSelection } from './lib/fastGate.mjs';
const args = process.argv.slice(2);
const selection = parseSelection(args);
if (!selection.list) {
  const code = await command('npm', ['run', 'build']);
  if (code) process.exit(code);
}
process.exit(await command(process.execPath, ['scripts/check-mobile.mjs', ...args]));
