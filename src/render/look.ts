/** Look options (dev aids): how tall the frame is drawn, and which rider model. */

export type RiderModel = 'default' | 'fine';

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

/** `?riders=fine` picks the more detailed rider and bike. */
export function parseRiderModel(params: URLSearchParams, allowed: boolean): RiderModel {
  return allowed && params.get('riders') === 'fine' ? 'fine' : 'default';
}
