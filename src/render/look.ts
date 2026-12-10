import type { RacerStyle } from './riderRound';
import { TEST_CAMERAS, type TestCamera } from './testCameras';
import type { FrameView } from './view';

/**
 * The look: how tall the frame is drawn, which rider model and how far the caricature goes. The
 * shipped default is round riders with the toy preset and 540 landscape lines; the old rider
 * (`?riders=default`), Life (`?style=0`), full caricature (`?style=1`) and `?res=` stay as dev overrides.
 */

export type RiderModel = 'default' | 'fine' | 'round';

const DEFAULT_LANDSCAPE = 540;
const DEFAULT_PORTRAIT = 480;
/** With `?res=` given, portrait keeps the ratio it had to the old 360-line landscape default. */
const PORTRAIT_RATIO = 480 / 360;
export const DEFAULT_RIDER_MODEL: RiderModel = 'round';
/** Shared numeric shading/caricature dial for non-racer assets; race defaults to toy. */
export const DEFAULT_STYLE = 0.5;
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

/** The internal heights for a landscape or portrait frame. Phones in portrait keep their own 480-line rule. */
export function internalHeights(res: number | null): { landscape: number; portrait: number } {
  if (res === null) return { landscape: DEFAULT_LANDSCAPE, portrait: DEFAULT_PORTRAIT };
  return {
    landscape: res,
    portrait: Math.round(res * PORTRAIT_RATIO),
  };
}

/** `?riders=default` brings the old faceted rider back, `?riders=fine` the detailed one; round otherwise. */
export function parseRiderModel(params: URLSearchParams, allowed: boolean): RiderModel {
  const asked = params.get('riders');
  return allowed && (asked === 'default' || asked === 'fine' || asked === 'round')
    ? asked
    : DEFAULT_RIDER_MODEL;
}

/** Which model each rider is drawn with: by distance (the game), or all one way to compare them. */
export type RiderLodMode = 'auto' | 'near' | 'far';

/** `?lod=near|far` (dev aids only): every rider as the near model, or every rider as the far one. */
export function parseLod(params: URLSearchParams, allowed: boolean): RiderLodMode {
  const asked = params.get('lod');
  return allowed && (asked === 'near' || asked === 'far') ? asked : 'auto';
}

/** `?cam=side|front|heli|low`: a survey camera in place of the chase camera. Null otherwise. */
export function parseCamera(params: URLSearchParams, allowed: boolean): TestCamera | null {
  const asked = params.get('cam');
  return allowed ? (TEST_CAMERAS.find((c) => c === asked) ?? null) : null;
}

/** The title screen runs a real race behind it, shot by a cutting camera. `?noflyby` goes back to the chase view. */
export function parseFlyby(params: URLSearchParams): boolean {
  return !params.has('noflyby');
}

/** `?style=toy|pro`: racer presets; numeric 0..1 retains the legacy pro caricature dial. */
export function parseStyle(params: URLSearchParams, allowed: boolean): RacerStyle {
  if (!allowed) return 'toy';
  const raw = params.get('style');
  if (raw === null || raw.trim() === '') return 'toy';
  if (raw === 'toy' || raw === 'pro') return raw;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 'toy';
}

/** `?motochase=12` (dev aids only): the ref's moto rides this many metres ahead of the player, among the bunch. */
export function parseMotoChase(params: URLSearchParams, allowed: boolean): number | null {
  if (!allowed) return null;
  const raw = params.get('motochase');
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(40, Math.max(4, n)) : null;
}

/**
 * The same frame with the moto put `metres` ahead of the player, 2 m to the side of the two
 * cyclists nearest that place, so the chase camera sees it at a judgeable size. Display only: the
 * race is untouched.
 */
export function placeMotoAhead(view: FrameView, metres: number): FrameView {
  const s = view.riders[0]!.s + metres;
  const near = view.riders
    .slice(1)
    .sort((a, b) => Math.abs(a.s - s) - Math.abs(b.s - s))
    .slice(0, 2);
  const mean = near.length ? near.reduce((sum, r) => sum + r.d, 0) / near.length : view.moto.d + 2;
  return { ...view, moto: { ...view.moto, s, d: mean - 2 } };
}
