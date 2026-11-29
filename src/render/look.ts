import { TEST_CAMERAS, type TestCamera } from './testCameras';

/** Look options (dev aids): how tall the frame is drawn, and which rider model. */

export type RiderModel = 'default' | 'fine' | 'round';

const DEFAULT_LANDSCAPE = 360;
const DEFAULT_PORTRAIT = 480;
const MIN_HEIGHT = 240;
const MAX_HEIGHT = 1080;

/** `?res=540`: the landscape internal height, clamped. Null when absent, malformed or not a dev aid. */
export function parseResolution(params: URLSearchParams, allowed: boolean): number | null {
  if (!allowed) return null;
  const raw = params.get('res');
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(n)));
}

/** The internal heights for a landscape or portrait frame; portrait keeps today's ratio to landscape. */
export function internalHeights(res: number | null): { landscape: number; portrait: number } {
  if (res === null) return { landscape: DEFAULT_LANDSCAPE, portrait: DEFAULT_PORTRAIT };
  return {
    landscape: res,
    portrait: Math.round((res * DEFAULT_PORTRAIT) / DEFAULT_LANDSCAPE),
  };
}

/** `?riders=fine` picks the more detailed rider and bike; `?riders=round` the smooth-shaded one. */
export function parseRiderModel(params: URLSearchParams, allowed: boolean): RiderModel {
  const asked = params.get('riders');
  return allowed && (asked === 'fine' || asked === 'round') ? asked : 'default';
}

/** `?cam=side|front|heli|low`: a survey camera in place of the chase camera. Null otherwise. */
export function parseCamera(params: URLSearchParams, allowed: boolean): TestCamera | null {
  const asked = params.get('cam');
  return allowed ? (TEST_CAMERAS.find((c) => c === asked) ?? null) : null;
}

/** `?flyby`: the title screen runs a real race behind it, shot by a cutting camera. Any build. */
export function parseFlyby(params: URLSearchParams): boolean {
  return params.has('flyby');
}

/** `?style=0..1`: the round riders' caricature, 0 life proportions and 1 the full arcade toy. */
export function parseStyle(params: URLSearchParams, allowed: boolean): number {
  if (!allowed) return 0;
  const raw = params.get('style');
  if (raw === null || raw.trim() === '') return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}
