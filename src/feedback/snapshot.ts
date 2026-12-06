import type { Snapshot } from './report';

/** Everything the page knows that a report may carry, before it is rounded and made anonymous. */
export interface SnapshotSource {
  build: string;
  screen: Snapshot['screen'];
  userAgent: string;
  viewport: [number, number];
  dpr: number;
  input: Snapshot['input'];
  race?: {
    course: string;
    seed: number;
    tick: number;
    distanceM: number;
    position: number;
    fieldSize: number;
    gapAheadS?: number;
    gapBehindS?: number;
    busts: number;
    groupSize?: number;
    groupsAhead?: number;
    groupsBehind?: number;
    aheadSize?: number;
    behindSize?: number;
    refGapS?: number;
    refWatching?: boolean;
  };
  frameTimesMs?: readonly number[];
  settings?: Record<string, string | number | boolean>;
}

const tenth = (value: number): number => Math.round(value * 10) / 10;

/** The browser's family and major version, from the user agent; 'unknown' when it is not one we know. */
function browserOf(ua: string): string {
  const known: [RegExp, string][] = [
    [/\bEdgA?\/(\d+)/, 'Edge'],
    [/\bOPR\/(\d+)/, 'Opera'],
    [/\bCriOS\/(\d+)/, 'Chrome'],
    [/\bFxiOS\/(\d+)/, 'Firefox'],
    [/\bFirefox\/(\d+)/, 'Firefox'],
    [/\bChrome\/(\d+)/, 'Chrome'],
    [/\bVersion\/(\d+)[^]*\bSafari\//, 'Safari'],
  ];
  for (const [pattern, name] of known) {
    const major = pattern.exec(ua)?.[1];
    if (major) return `${name} ${major}`;
  }
  return 'unknown';
}

/** The system's family; a major version only where the user agent tells the truth about it (phones). */
function osOf(ua: string): string {
  const ios = /\b(?:iPhone|iPad|iPod)\b[^]*?\bOS (\d+)/.exec(ua)?.[1];
  if (ios) return `iOS ${ios}`;
  const android = /\bAndroid (\d+)/.exec(ua)?.[1];
  if (android) return `Android ${android}`;
  if (/\bWindows\b/.test(ua)) return 'Windows';
  if (/\bMac OS X\b|\bMacintosh\b/.test(ua)) return 'macOS';
  if (/\bCrOS\b/.test(ua)) return 'ChromeOS';
  if (/\bLinux\b/.test(ua)) return 'Linux';
  return 'unknown';
}

function frameSummary(times: readonly number[]): { median: number; worst: number } | null {
  if (times.length === 0) return null;
  const sorted = [...times].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median =
    sorted.length % 2 === 1
      ? (sorted[mid] as number)
      : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
  return { median: tenth(median), worst: tenth(sorted[sorted.length - 1] as number) };
}

/** A report's snapshot: rounded, from an allow list, with no raw user agent and no address. */
export function buildSnapshot(src: SnapshotSource): Snapshot {
  const snapshot: Snapshot = {
    v: 1,
    build: src.build,
    screen: src.screen,
    input: src.input,
    browser: browserOf(src.userAgent),
    os: osOf(src.userAgent),
    viewport: [Math.round(src.viewport[0]), Math.round(src.viewport[1])],
    dpr: Math.round(src.dpr * 100) / 100,
  };
  const { race } = src;
  if (race) {
    snapshot.course = race.course;
    snapshot.seed = race.seed;
    snapshot.tick = race.tick;
    snapshot.distanceM = Math.round(race.distanceM);
    snapshot.position = race.position;
    snapshot.fieldSize = race.fieldSize;
    if (race.gapAheadS !== undefined) snapshot.gapAheadS = tenth(race.gapAheadS);
    if (race.gapBehindS !== undefined) snapshot.gapBehindS = tenth(race.gapBehindS);
    snapshot.busts = race.busts;
    for (const key of [
      'groupSize',
      'groupsAhead',
      'groupsBehind',
      'aheadSize',
      'behindSize',
    ] as const) {
      const value = race[key];
      if (value !== undefined) snapshot[key] = value;
    }
    if (race.refGapS !== undefined) snapshot.refGapS = tenth(race.refGapS);
    if (race.refWatching !== undefined) snapshot.refWatching = race.refWatching;
  }
  const frames = frameSummary(src.frameTimesMs ?? []);
  if (frames) snapshot.frameMs = frames;
  if (src.settings) snapshot.settings = { ...src.settings };
  return snapshot;
}
