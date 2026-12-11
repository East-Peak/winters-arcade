import { startupPreload } from './scripts/lib/startup-preload';
import { execSync } from 'node:child_process';
import { defineConfig, type Connect, type Plugin } from 'vite';

/**
 * The host serves the visitor counter at this address; off the host nothing does. The dev and
 * preview servers answer it with an empty script, so a local page loads clean and counts nothing.
 */
const COUNTER = '/_vercel/insights/script.js';
function localCounterStandIn(): Plugin {
  const answer: Connect.NextHandleFunction = (req, res, next) => {
    if (req.url?.split('?')[0] !== COUNTER) return next();
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
    res.end('');
  };
  return {
    name: 'local-counter-stand-in',
    configureServer: (server) => void server.middlewares.use(answer),
    configurePreviewServer: (server) => void server.middlewares.use(answer),
  };
}

/** The build a report came from: the commit on Vercel, else the checkout's, else 'dev'. */
function buildId(): string {
  const vercel = process.env.VERCEL_GIT_COMMIT_SHA;
  if (vercel) return vercel.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

export default defineConfig({
  build: { target: 'es2022' },
  plugins: [localCounterStandIn(), startupPreload()],
  define: { __BUILD__: JSON.stringify(buildId()) },
});
