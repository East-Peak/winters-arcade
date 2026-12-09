import { EventEmitter } from 'node:events';
import { PassThrough, Writable } from 'node:stream';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ spawn: vi.fn(), createWriteStream: vi.fn() }));
vi.mock('node:child_process', () => ({ spawn: mocks.spawn }));
vi.mock('node:fs', () => ({
  createWriteStream: mocks.createWriteStream,
  mkdirSync: vi.fn(),
  readFileSync: vi.fn(),
}));
// @ts-expect-error JavaScript process wrapper tested with fake child processes.
import { command, loggedJob } from '../scripts/lib/gateProcess.mjs';
afterEach(() => vi.restoreAllMocks());
function child() {
  return Object.assign(new EventEmitter(), {
    pid: 12345,
    stdout: new PassThrough(),
    stderr: new PassThrough(),
  });
}
it('preserves child failures and streams both output channels', async () => {
  const processChild = child();
  mocks.spawn.mockReturnValue(processChild);
  const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
  const output = new PassThrough();
  let log = '';
  output.on('data', (chunk) => {
    log += chunk;
  });
  const result = command('node', ['fake-check'], { output, env: { CHECK_PORT: '4123' } });
  processChild.stdout.write('12 pass, 0 fail\n');
  processChild.stderr.write('failure detail\n');
  processChild.emit('close', 3);
  expect(await result).toBe(3);
  expect(log).toBe('12 pass, 0 fail\nfailure detail\n');
  expect(mocks.spawn).toHaveBeenCalledWith(
    'node',
    ['fake-check'],
    expect.objectContaining({ detached: true, env: { CHECK_PORT: '4123' } }),
  );
  expect(kill).toHaveBeenCalledWith(-12345, 'SIGTERM');
});
it('fails on spawn errors and signal termination', async () => {
  const processChild = child();
  mocks.spawn.mockReturnValue(processChild);
  vi.spyOn(process, 'kill').mockReturnValue(true);
  const result = command('missing', [], { output: new PassThrough() });
  processChild.emit('error', new Error('ENOENT'));
  processChild.emit('close', null);
  expect(await result).toBe(1);
});
it('rejects a synchronous spawn error', async () => {
  mocks.spawn.mockImplementation(() => {
    throw new Error('bad spawn');
  });
  await expect(command('bad', [])).rejects.toThrow('bad spawn');
});

it('settles a failed log stream without hanging or losing the error', async () => {
  const processChild = child();
  mocks.spawn.mockReturnValue(processChild);
  vi.spyOn(process, 'kill').mockReturnValue(true);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const output = new Writable({
    write(_chunk, _encoding, callback) {
      callback(new Error('disk full'));
    },
  });
  mocks.createWriteStream.mockReturnValue(output);
  output.on('error', () => {
    processChild.emit('close', 1);
  });
  const result = loggedJob({ id: 'test', commands: [['node', 'fake']] }, 'unused');
  const failure = expect(result).rejects.toThrow('disk full');
  processChild.stdout.write('an assertion');
  await failure;
}, 1000);
