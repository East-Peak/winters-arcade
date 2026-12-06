/**
 * The feedback report: its shape, its caps, and the one check both the form and the server run.
 * `validateReport` rebuilds a report field by field from an allow list, so nothing the sender
 * adds on its own can ride along into an email.
 */

export const LIMITS = {
  message: 4000,
  contact: 254,
  imageBytes: 200_000,
  bodyBytes: 400_000,
  errors: 5,
  errorChars: 300,
  minOpenMs: 2000,
} as const;

export type ScreenName = 'title' | 'race' | 'pause' | 'results' | 'error';
export type InputKind = 'keys' | 'touch' | 'pad' | 'unknown';

export interface Snapshot {
  v: 1;
  build: string;
  screen: ScreenName;
  course?: string;
  seed?: number;
  tick?: number;
  distanceM?: number;
  position?: number;
  fieldSize?: number;
  gapAheadS?: number;
  gapBehindS?: number;
  busts?: number;
  /** Riders in the player's group, and how many groups are up and down the road (the HUD's own read). */
  groupSize?: number;
  groupsAhead?: number;
  groupsBehind?: number;
  /** Riders in the next group up the road, and in the next one behind. */
  aheadSize?: number;
  behindSize?: number;
  /** Seconds to the ref's moto, negative when it is behind; and whether it is watching. */
  refGapS?: number;
  refWatching?: boolean;
  input: InputKind;
  browser: string;
  os: string;
  viewport: [number, number];
  dpr: number;
  frameMs?: { median: number; worst: number };
  settings?: Record<string, string | number | boolean>;
}

export interface Report {
  id: string;
  message: string;
  contact?: string;
  /** A `data:image/jpeg;base64,` URL. */
  image?: string;
  snapshot: Snapshot;
  errors: string[];
  openMs: number;
  /** The trap field: a person leaves it empty. */
  website: string;
}

export type Verdict =
  | { ok: true; report: Report }
  | { ok: false; reason: 'message' | 'contact' | 'image' | 'shape' | 'size' }
  | { ok: 'drop'; reason: 'trap' | 'fast' };

const SCREENS: readonly string[] = ['title', 'race', 'pause', 'results', 'error'];
const INPUTS: readonly string[] = ['keys', 'touch', 'pad', 'unknown'];
const JPEG_PREFIX = 'data:image/jpeg;base64,';
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz23456789';
const ID_PATTERN = /^[a-z2-9]{8}$/;
const ONE_ADDRESS = /^[^\s@,;<>()"[\]\\]+@[^\s@,;<>()"[\]\\]+\.[^\s@,;<>()"[\]\\]+$/;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const TEXT_CAP = 60;
const SETTINGS_CAP = 20;

type Bag = Record<string, unknown>;

function isBag(value: unknown): value is Bag {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A key the input really has of its own (never one from the prototype chain). */
function own(bag: Bag, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(bag, key) ? bag[key] : undefined;
}

const num = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const text = (value: unknown, cap = TEXT_CAP): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= cap;

/** Decoded size of a base64 payload, or null when it is not base64. */
function decodedBytes(payload: string): number | null {
  if (payload.length % 4 !== 0 || !BASE64.test(payload)) return null;
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  return (payload.length / 4) * 3 - padding;
}

function cleanSettings(raw: unknown): Snapshot['settings'] | undefined {
  if (!isBag(raw)) return undefined;
  const kept: Record<string, string | number | boolean> = {};
  for (const key of Object.keys(raw).slice(0, SETTINGS_CAP)) {
    const value = own(raw, key);
    if (!text(key, 40) || key === '__proto__') continue;
    if (typeof value === 'boolean' || num(value)) kept[key] = value;
    else if (typeof value === 'string' && value.length <= TEXT_CAP) kept[key] = value;
  }
  return Object.keys(kept).length > 0 ? kept : undefined;
}

const OPTIONAL_NUMBERS = [
  'seed',
  'tick',
  'distanceM',
  'position',
  'fieldSize',
  'gapAheadS',
  'gapBehindS',
  'busts',
] as const;

/** The counts of riders and groups: whole numbers, never more than a field could hold. */
const COUNTS = ['groupSize', 'groupsAhead', 'groupsBehind', 'aheadSize', 'behindSize'] as const;
const MAX_COUNT = 1000;
const MAX_REF_GAP_S = 3600;

function cleanSnapshot(raw: unknown): Snapshot | null {
  if (!isBag(raw) || own(raw, 'v') !== 1) return null;
  const build = own(raw, 'build');
  const screen = own(raw, 'screen');
  const input = own(raw, 'input');
  const browser = own(raw, 'browser');
  const os = own(raw, 'os');
  const viewport = own(raw, 'viewport');
  const dpr = own(raw, 'dpr');
  if (!text(build) || typeof screen !== 'string' || !SCREENS.includes(screen)) return null;
  if (typeof input !== 'string' || !INPUTS.includes(input)) return null;
  if (!text(browser) || !text(os) || !num(dpr)) return null;
  if (!Array.isArray(viewport) || viewport.length !== 2 || !viewport.every(num)) return null;
  const snapshot: Snapshot = {
    v: 1,
    build,
    screen: screen as ScreenName,
    input: input as InputKind,
    browser,
    os,
    viewport: [viewport[0] as number, viewport[1] as number],
    dpr,
  };
  const course = own(raw, 'course');
  if (text(course)) snapshot.course = course;
  for (const key of OPTIONAL_NUMBERS) {
    const value = own(raw, key);
    if (num(value)) snapshot[key] = value;
  }
  for (const key of COUNTS) {
    const value = own(raw, key);
    if (num(value) && Number.isInteger(value) && value >= 0 && value <= MAX_COUNT) {
      snapshot[key] = value;
    }
  }
  const refGap = own(raw, 'refGapS');
  if (num(refGap) && Math.abs(refGap) <= MAX_REF_GAP_S) snapshot.refGapS = refGap;
  const watching = own(raw, 'refWatching');
  if (typeof watching === 'boolean') snapshot.refWatching = watching;
  const frame = own(raw, 'frameMs');
  if (isBag(frame) && num(own(frame, 'median')) && num(own(frame, 'worst'))) {
    snapshot.frameMs = {
      median: own(frame, 'median') as number,
      worst: own(frame, 'worst') as number,
    };
  }
  const settings = cleanSettings(own(raw, 'settings'));
  if (settings) snapshot.settings = settings;
  return snapshot;
}

/** Is the whole thing one address, with nothing that could start a second header or recipient? */
function validContact(value: string): boolean {
  return value.length <= LIMITS.contact && ONE_ADDRESS.test(value);
}

export function validateReport(raw: unknown): Verdict {
  if (!isBag(raw)) return { ok: false, reason: 'shape' };
  const website = own(raw, 'website');
  const openMs = own(raw, 'openMs');
  if (typeof website !== 'string' || !num(openMs)) return { ok: false, reason: 'shape' };
  if (website !== '') return { ok: 'drop', reason: 'trap' };
  if (openMs < LIMITS.minOpenMs) return { ok: 'drop', reason: 'fast' };

  const id = own(raw, 'id');
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) return { ok: false, reason: 'shape' };
  const snapshot = cleanSnapshot(own(raw, 'snapshot'));
  if (!snapshot) return { ok: false, reason: 'shape' };

  const rawMessage = own(raw, 'message');
  const message = typeof rawMessage === 'string' ? rawMessage.trim() : '';
  if (message.length < 1 || message.length > LIMITS.message)
    return { ok: false, reason: 'message' };

  const rawContact = own(raw, 'contact');
  let contact: string | undefined;
  if (rawContact !== undefined && rawContact !== null) {
    if (typeof rawContact !== 'string') return { ok: false, reason: 'contact' };
    const trimmed = rawContact.trim();
    if (trimmed !== '') {
      if (!validContact(trimmed)) return { ok: false, reason: 'contact' };
      contact = trimmed;
    }
  }

  const rawImage = own(raw, 'image');
  let image: string | undefined;
  if (rawImage !== undefined && rawImage !== null) {
    if (typeof rawImage !== 'string' || !rawImage.startsWith(JPEG_PREFIX)) {
      return { ok: false, reason: 'image' };
    }
    const bytes = decodedBytes(rawImage.slice(JPEG_PREFIX.length));
    if (bytes === null || bytes > LIMITS.imageBytes) return { ok: false, reason: 'image' };
    image = rawImage;
  }

  const rawErrors = own(raw, 'errors');
  const errors = Array.isArray(rawErrors)
    ? rawErrors
        .filter((e): e is string => typeof e === 'string')
        .slice(0, LIMITS.errors)
        .map((e) => e.slice(0, LIMITS.errorChars))
    : [];

  const report: Report = { id, message, snapshot, errors, openMs, website: '' };
  if (contact !== undefined) report.contact = contact;
  if (image !== undefined) report.image = image;
  return { ok: true, report };
}

/** A short random id for one report: 8 characters from a-z and 2-9 (no 0 or 1 to misread). */
export function newReportId(random: () => number = Math.random): string {
  let id = '';
  for (let i = 0; i < 8; i++) {
    const at = Math.min(ID_ALPHABET.length - 1, Math.floor(random() * ID_ALPHABET.length));
    id += ID_ALPHABET.charAt(at);
  }
  return id;
}
