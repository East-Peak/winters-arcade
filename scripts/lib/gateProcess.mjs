import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { finished } from 'node:stream/promises';

const children = new Set();
let interrupted = false;
// Each command has its own process group, including npm's descendants and Chromium.
function signalChildren(signal) {
  for (const child of children) {
    try {
      process.kill(-child.pid, signal);
    } catch {
      /* Already exited. */
    }
  }
}
process.on('exit', () => signalChildren('SIGTERM'));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    interrupted = true;
    signalChildren('SIGTERM');
    process.exitCode = signal === 'SIGINT' ? 130 : 143;
  });
}
export function command(file, args, { env = process.env, output } = {}) {
  if (interrupted) return Promise.resolve(130);
  return new Promise((resolve) => {
    const child = spawn(file, args, {
      env,
      detached: true,
      stdio: ['ignore', output ? 'pipe' : 'inherit', output ? 'pipe' : 'inherit'],
    });
    children.add(child);
    const stopOnLogError = () => {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        /* Already exited. */
      }
    };
    if (output) {
      output.once('error', stopOnLogError);
      child.stdout.pipe(output, { end: false });
      child.stderr.pipe(output, { end: false });
    }
    child.once('error', (error) => {
      (output ?? process.stderr).write(`${error.message}\n`);
    });
    child.once('close', (code) => {
      children.delete(child);
      output?.off('error', stopOnLogError);
      // Clean up preview/browser descendants if a script crashes before its finally block.
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        /* No remaining descendants. */
      }
      resolve(code ?? 1);
    });
  });
}
export async function loggedJob(job, root) {
  const log = `${root}/${job.id}.log`;
  const out = `${root}/${job.id}`;
  mkdirSync(dirname(log), { recursive: true });
  mkdirSync(out, { recursive: true });
  const output = createWriteStream(log);
  // A stream failure must fail the gate, rather than silently losing its evidence.
  let logError;
  const completed = finished(output).catch((error) => {
    logError = error;
  });
  console.log(`START ${job.id} (${log})`);
  let code = 0;
  for (const [file, ...args] of job.commands) {
    if (logError) break;
    const result = await command(file, args, {
      env: { ...process.env, CHECK_PORT: '', CHECK_OUTPUT_DIR: out },
      output,
    });
    code ||= result;
    // Run independent load parts even if the first fails; preserve both results.
  }
  output.end();
  await completed;
  if (logError) throw logError;
  console.log(`${code ? 'FAIL' : 'PASS'} ${job.id} (exit ${code})`);
  return { id: job.id, code, log: readFileSync(log, 'utf8') };
}
