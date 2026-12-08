import { AI } from '../game/ai';
import { GAME } from '../game/config';
import { RESERVES } from '../game/field';
import { ROSTER } from '../game/roster';
import { LAB } from './policy';
import { TUNING } from '../sim';

/** The objects `--set` may reach into. Injected so the logic is testable on stand-ins. */
export interface OverrideRoots {
  GAME: object;
  TUNING: object;
  ROSTER: object[];
  /** The AI policy's constants (src/game/ai.ts). */
  AI?: object;
  /** The lab riders' own policy (src/lab/policy.ts): never a rule of the game. */
  LAB?: object;
}

export function realRoots(): OverrideRoots {
  // The six and the six-plus reserves a field of twelve or more adds: `ROSTER.sprocket.strength=1.06` reaches either.
  return { GAME, TUNING, AI, LAB, ROSTER: [...ROSTER, ...RESERVES] as unknown as object[] };
}

export interface ParsedOverride {
  path: string[];
  value: number | number[];
}

/** `GAME.chase.bonus=0.6` or `ROSTER.feather.attacksAt=640,1010,1855`. */
export function parseOverride(spec: string): ParsedOverride {
  const eq = spec.indexOf('=');
  if (eq <= 0) throw new Error(`--set expects path=value, got "${spec}"`);
  const path = spec.slice(0, eq).split('.');
  const raw = spec.slice(eq + 1);
  const numbers = raw.split(',').map((part) => (part.trim() === '' ? NaN : Number(part)));
  if (numbers.some((n) => !Number.isFinite(n))) {
    throw new Error(`--set ${spec}: the value must be a number or a comma list of numbers`);
  }
  return { path, value: raw.includes(',') ? numbers : (numbers[0] as number) };
}

type Bag = Record<string, unknown>;

/** One step of a `--set` path: a key of an object, or (in a list) a rider's id or an index. */
export function step(node: unknown, key: string, whole: string): unknown {
  if (Array.isArray(node)) {
    const byId = node.find((e) => typeof e === 'object' && e !== null && (e as Bag).id === key);
    if (byId !== undefined) return byId;
    if (/^\d+$/.test(key) && Number(key) < node.length) return node[Number(key)];
  } else if (typeof node === 'object' && node !== null && key in node) {
    return (node as Bag)[key];
  }
  throw new Error(`--set ${whole}: unknown path segment "${key}"`);
}

/**
 * Mutates the imported config objects for this run only. Every path must already exist
 * and end on a number (or a list of numbers, for attack points); anything else is an
 * error, so a typo can never silently run the unmodified rules.
 */
export function applyOverrides(specs: readonly string[], roots: OverrideRoots): string[] {
  for (const spec of specs) {
    const { path, value } = parseOverride(spec);
    const [rootName, ...rest] = path as [string, ...string[]];
    if (!(rootName in roots) || rest.length === 0) {
      throw new Error(`--set ${spec}: unknown root "${rootName}" (use GAME, TUNING, AI or ROSTER)`);
    }
    let node: unknown = roots[rootName as keyof OverrideRoots];
    for (const key of rest.slice(0, -1)) node = step(node, key, spec);
    const last = rest[rest.length - 1] as string;
    const current = step(node, last, spec);
    if (Array.isArray(current)) {
      if (!Array.isArray(value)) throw new Error(`--set ${spec}: expected a comma list of numbers`);
    } else if (typeof current === 'number') {
      if (typeof value !== 'number') throw new Error(`--set ${spec}: expected a single number`);
    } else {
      throw new Error(`--set ${spec}: path does not end on a number`);
    }
    (node as Bag)[last] = value;
  }
  return [...specs];
}
