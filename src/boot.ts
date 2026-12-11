import { startupMark } from './app/startupTiming';

startupMark('script-start');
const params = new URLSearchParams(location.search);
// Same development/probe gate as main.ts; keep this entry free of game/render imports.
const DEV_AIDS = import.meta.env.DEV || params.has('probe');
if (DEV_AIDS && params.has('models')) {
  void import('./render/modelSheet').then(({ startModelSheet }) => startModelSheet());
} else {
  void import('./main');
}
