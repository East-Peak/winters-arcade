// Build once; independent browser jobs have separate servers and output directories.
// Usage: npm run gate:fast -- [--concurrency 4] [--since origin/main]
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import {
  ALL_CHECKS,
  chooseChecks,
  parseGateArgs,
  runPool,
  mergeSummaries,
  SCREEN_PROFILES,
  screenCommand,
} from './lib/fastGate.mjs';
import { command, loggedJob } from './lib/gateProcess.mjs';

const { concurrency, since } = parseGateArgs(process.argv.slice(2));
let chosen = ['check', 'screen', 'mobile', 'load'];
if (since) {
  // Merge-base plus working tree includes committed, staged, and unstaged branch changes.
  const base = execFileSync('git', ['merge-base', '--', since, 'HEAD'], {
    encoding: 'utf8',
  }).trim();
  const changed = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', base, '--'], {
    encoding: 'utf8',
  });
  const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard', '-z'], {
    encoding: 'utf8',
  });
  const paths = [...new Set((changed + untracked).split('\0').filter(Boolean))];
  console.log(`Changed since ${since}:\n${paths.join('\n') || '(none)'}`);
  chosen = chooseChecks(paths);
}
console.log(
  `Chosen: ${chosen.join(', ')}\nSkipped: ${ALL_CHECKS.filter((c) => !chosen.includes(c)).join(', ') || '(none)'}`,
);
const checkCode = await command('npm', ['run', 'check']);
if (checkCode) process.exit(checkCode);
const browserChecks = chosen.filter((c) => !['check', 'race', 'balance'].includes(c));
if (browserChecks.length) {
  const buildCode = await command('npm', ['run', 'build']);
  if (buildCode) process.exit(buildCode);
}
mkdirSync('check-output', { recursive: true });
const root = mkdtempSync('check-output/gate-');
const nodeJob = (id, ...commands) => ({
  id,
  commands: commands.map((args) => [process.execPath, ...args]),
});
const jobs = [];
if (chosen.includes('mobile'))
  for (let i = 1; i <= 6; i++)
    jobs.push(nodeJob(`mobile-${i}`, ['scripts/check-mobile.mjs', '--shard', `${i}/6`]));
if (chosen.includes('screen'))
  for (const part of SCREEN_PROFILES) jobs.push(nodeJob(`screen-${part}`, screenCommand(part)));
if (chosen.includes('popout')) jobs.push(nodeJob('popout', ['scripts/check-popout.mjs']));
if (chosen.includes('budget')) jobs.push(nodeJob('budget', ['scripts/check-budget.mjs']));
console.log(`Browser concurrency: ${concurrency}. Logs and screenshots: ${root}/`);
const results = [];
async function runJobs(batch, workers) {
  const finished = await runPool(batch, workers, (job) => loggedJob(job, root));
  for (const [i, result] of finished.entries()) {
    if (result instanceof Error) {
      console.error(`FAIL ${batch[i].id}: ${result.message}`);
      results.push({ id: batch[i].id, code: 1, log: '' });
    } else results.push(result);
  }
}
await runJobs(jobs, concurrency);
// Timing comparisons need a quiet machine: no other jobs from this runner overlap load.
if (chosen.includes('load'))
  await runJobs([nodeJob('load', ['scripts/check-load.mjs'], ['scripts/check-body-load.mjs'])], 1);
for (const [name, args] of [
  ['race', ['run', 'test:race']],
  ['balance', ['run', 'balance', '--', '--check']],
]) {
  if (chosen.includes(name)) await runJobs([{ id: name, commands: [['npm', ...args]] }], 1);
}
const summary = mergeSummaries(results.map((r) => r.log));
console.log('\nMerged gate summary:');
for (const result of results) console.log(`${result.id}: exit ${result.code}`);
console.log(
  `${summary.pass} pass, ${summary.fail} fail, ${summary.warn} warn (browser assertions).`,
);
console.log(
  `${results.filter((r) => r.code === 0).length}/${results.length} jobs passed. Logs: ${root}/`,
);
process.exitCode = results.some((r) => r.code !== 0) || summary.fail ? 1 : 0;
