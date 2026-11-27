import { TUNING } from './tuning';

/** The wind: where it comes from and how hard, and what a stretch of road makes of it. */

export interface Wind {
  /** Compass degrees the wind blows FROM (0 north, 90 east). */
  readonly from: number;
  /** Metres per second. */
  readonly speed: number;
}

export const CALM: Wind = Object.freeze({ from: 0, speed: 0 });

/** A wind a course can have, and how often it comes up (weights are relative). */
export interface WindOption {
  readonly wind: Wind;
  readonly weight: number;
}

/**
 * A wind from a seed. Its own random stream (a hash of the seed), so drawing a wind never moves
 * anything else. One option returns that option whatever the seed.
 */
export function pickWind(options: readonly WindOption[], seed: number): Wind {
  const [only] = options;
  if (!only) return CALM;
  if (options.length === 1) return only.wind;
  let t = (seed ^ 0x9e3779b9) >>> 0;
  t = Math.imul(t ^ (t >>> 16), 0x85ebca6b);
  t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  const u = ((t ^ (t >>> 16)) >>> 0) / 4294967296;
  const total = options.reduce((sum, o) => sum + o.weight, 0);
  let at = u * total;
  for (const o of options) {
    at -= o.weight;
    if (at < 0) return o.wind;
  }
  return (options[options.length - 1] as WindOption).wind;
}

export interface WindOnRoad {
  /** Metres per second into the rider's face; negative is a tailwind. */
  readonly head: number;
  /** Metres per second across the road; positive blows toward the rider's right (+d). */
  readonly cross: number;
}

const NONE: WindOnRoad = Object.freeze({ head: 0, cross: 0 });

/** The wind split along and across a road heading `heading` (compass radians). */
export function onRoad(wind: Wind, heading: number): WindOnRoad {
  if (wind.speed === 0) return NONE;
  const from = (wind.from * Math.PI) / 180;
  return {
    head: wind.speed * Math.cos(heading - from),
    cross: wind.speed * Math.sin(heading - from),
  };
}

const POINTS = [
  'north',
  'northeast',
  'east',
  'southeast',
  'south',
  'southwest',
  'west',
  'northwest',
] as const;

/** The eight-point compass name of a bearing in degrees. */
export function compassName(deg: number): string {
  return POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8] as string;
}

/** The strength word, shared by the map's mark and the title. */
export function strengthWord(speed: number): 'CALM' | 'BREEZE' | 'WINDY' {
  const t = TUNING.wind;
  return speed < t.breezeFrom ? 'CALM' : speed < t.windyFrom ? 'BREEZE' : 'WINDY';
}

/** The title's line: "Wind: southwest, breezy". */
export function windLine(wind: Wind): string {
  const word = strengthWord(wind.speed);
  if (word === 'CALM') return 'Wind: calm';
  return `Wind: ${compassName(wind.from)}, ${word === 'BREEZE' ? 'breezy' : 'windy'}`;
}

export type WindWord = 'HEADWIND' | 'TAILWIND' | 'CROSSWIND';

/**
 * What a rider out of shelter is riding in: the bigger of the two parts of the wind on the road
 * names it. Null when neither part is a word's worth.
 */
export function windWord({ head, cross }: WindOnRoad): WindWord | null {
  const along = Math.abs(head);
  const across = Math.abs(cross);
  if (Math.max(along, across) < TUNING.wind.wordFrom) return null;
  if (across > along) return 'CROSSWIND';
  return head > 0 ? 'HEADWIND' : 'TAILWIND';
}
