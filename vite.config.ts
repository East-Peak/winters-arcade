import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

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
  define: { __BUILD__: JSON.stringify(buildId()) },
});
