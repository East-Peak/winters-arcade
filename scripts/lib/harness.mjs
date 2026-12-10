// Shared plumbing for the browser checks: preview server, headless Chromium, PASS/FAIL ledger.
import { chromium } from 'playwright';
import { createServer } from 'node:net';
import { preview } from 'vite';

/** SwiftShader gives WebGL without a GPU (CI, this Mac mini). Not a phone GPU: fps is informational. */
export const CHROMIUM_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** `vite preview` over the existing dist/ on a free port. Caller must `await server.close()`. */
export async function startPreview() {
  const configuredPort = process.env.CHECK_PORT;
  if (
    configuredPort &&
    (!/^\d+$/.test(configuredPort) || Number(configuredPort) < 1 || Number(configuredPort) > 65535)
  ) {
    throw new Error('CHECK_PORT must be an integer from 1 to 65535');
  }
  const port = configuredPort ? Number(configuredPort) : await freePort();
  const server = await preview({
    logLevel: 'warn',
    preview: { host: '127.0.0.1', port, strictPort: true },
  });
  return { server, url: `http://127.0.0.1:${port}/` };
}

export function launchChromium(extraArgs = []) {
  return chromium.launch({ args: [...CHROMIUM_ARGS, ...extraArgs] });
}

/** Collects PASS/FAIL/WARN/INFO lines, printing each as it lands. */
export function createLedger() {
  const lines = [];
  const add = (status, scope, name, detail = '') => {
    lines.push({ status, scope, name, detail });
    console.log(`${status.padEnd(4)}  ${scope.padEnd(18)} ${name.padEnd(28)} ${detail}`);
  };
  return {
    lines,
    add,
    pass: (scope, name, detail) => add('PASS', scope, name, detail),
    fail: (scope, name, detail) => add('FAIL', scope, name, detail),
    warn: (scope, name, detail) => add('WARN', scope, name, detail),
    info: (scope, name, detail) => add('INFO', scope, name, detail),
    /** PASS when `ok`, else FAIL; `detail` is the measured value either way. */
    check: (ok, scope, name, detail) => add(ok ? 'PASS' : 'FAIL', scope, name, detail),
    count: (status) => lines.filter((l) => l.status === status).length,
  };
}

/** Run `main(ctx)`, then always close the browser and preview server, whatever happened. */
export async function withBrowserAndServer(main, { chromiumArgs = [] } = {}) {
  const { server, url } = await startPreview();
  let browser;
  try {
    browser = await launchChromium(chromiumArgs);
    return await main({ browser, url });
  } finally {
    await browser?.close().catch(() => undefined);
    await server.close().catch(() => undefined);
  }
}
