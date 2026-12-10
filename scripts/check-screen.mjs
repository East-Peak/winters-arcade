// Screen parts preserve the original body -> desktop -> phone sequence by default.
// --profile body|desktop|phone, --shard i/n, --list-profiles; --skip-build for gate/CI.
import { parseSelection, selectProfiles, SCREEN_PROFILES, screenCommand } from './lib/fastGate.mjs';
import { command } from './lib/gateProcess.mjs';
const args = process.argv.slice(2);
const selection = parseSelection(args.filter((arg) => arg !== '--skip-build'));
if (selection.list) {
  console.log(SCREEN_PROFILES.join('\n'));
  process.exit(0);
}
const selected = selectProfiles(SCREEN_PROFILES, selection);
if (!args.includes('--skip-build')) {
  const code = await command('npm', ['run', 'build']);
  if (code) process.exit(code);
}
for (const part of selected) {
  const code = await command(process.execPath, screenCommand(part));
  if (code) process.exit(code);
}
