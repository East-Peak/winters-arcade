import { fieldPlan } from '../game/field';
import { TEAM_JERSEYS, type Kit } from './kits';
import { KITS } from './palette';
import {
  appearanceForField,
  appearanceHash,
  appearanceHelmet,
  GLASSES_STYLES,
  HAIR_COLORS,
  SKIN_TONES,
  type RiderAppearance,
} from './riderAppearance';

/** Cosmetic data only: never included in race state, profiles, or seed streams. */
export type Racer = Omit<RiderAppearance, 'helmet' | 'beard'> & {
  readonly helmet: number;
  readonly jersey: number;
  readonly shorts: number;
};
const ids = fieldPlan(20).map((r) => r.id);
const original = appearanceForField(ids).get(ids[0]!)!;
const body = { ...original };
// The persisted shape stores facial hair once; beard is derived when drawing.
const { glasses, frame, facialHair, skin, hair, hairShape, lens, sock, shoe } = body;
export const DEFAULT_RACER: Racer = Object.freeze({
  glasses,
  frame,
  facialHair,
  skin,
  hair,
  hairShape,
  lens,
  sock,
  shoe,
  ...KITS[0]!,
  helmet: appearanceHelmet(original, KITS[0]!.helmet),
});
export const RACER_KEY = 'winters-racer-v1';
type Choice = { readonly value: Racer[keyof Racer]; readonly label: string };
export interface RacerRow {
  readonly key: keyof Racer;
  readonly label: string;
  readonly options: readonly Choice[];
}
const named = (values: readonly Racer[keyof Racer][], names: readonly string[]): Choice[] =>
  values.map((value, i) => ({ value, label: names[i]! }));
const words = (values: readonly Extract<Racer[keyof Racer], string>[]): Choice[] =>
  values.map((value) => ({ value, label: value[0]!.toUpperCase() + value.slice(1) }));
const cloth = named(
  [KITS[0]!.jersey, KITS[1]!.jersey, KITS[2]!.jersey, ...Object.values(TEAM_JERSEYS)],
  ['Rose', 'Teal', 'Amber', 'Cobalt', 'Lime', 'Cream', 'Maroon', 'Orchid', 'Lilac', 'Olive'],
);
const trim = named([0xf4f2ea, 0x202126], ['White', 'Black']);
export const RACER_ROWS: readonly RacerRow[] = [
  {
    key: 'skin',
    label: 'Skin',
    options: named(SKIN_TONES, [
      'Fair',
      'Light',
      'Light tan',
      'Medium',
      'Olive',
      'Brown',
      'Dark',
      'Deep',
    ]),
  },
  {
    key: 'hair',
    label: 'Hair',
    options: named(HAIR_COLORS, ['Black', 'Dark brown', 'Brown', 'Blond', 'Red', 'Gray']),
  },
  { key: 'hairShape', label: 'Hair style', options: words(['short', 'bun', 'none']) },
  {
    key: 'facialHair',
    label: 'Facial hair',
    options: named(
      ['none', 'chevron', 'handlebar', 'stubble', 'beard'],
      ['None', 'Mustache', 'Handlebar', 'Stubble', 'Beard'],
    ),
  },
  {
    key: 'helmet',
    label: 'Helmet',
    options: [...trim, { value: 0xffffff, label: 'Bright white' }, ...cloth],
  },
  { key: 'glasses', label: 'Glasses', options: words(['none', ...GLASSES_STYLES]) },
  { key: 'frame', label: 'Frames', options: words(['black', 'white', 'accent', 'gray']) },
  {
    key: 'lens',
    label: 'Lenses',
    options: named([0, 1, 2, 3], ['Smoke', 'Blue', 'Rose', 'Light gray']),
  },
  { key: 'sock', label: 'Socks', options: trim },
  { key: 'shoe', label: 'Shoes', options: trim },
  { key: 'jersey', label: 'Jersey', options: cloth },
  {
    key: 'shorts',
    label: 'Shorts',
    options: named(
      [...new Set(KITS.map((k) => k.shorts))],
      ['Ink', 'Deep teal', 'Brown', 'Cream', 'Gold', 'Rust'],
    ),
  },
];
export function cycleRacer(racer: Racer, key: keyof Racer, step: -1 | 1): Racer {
  const options = RACER_ROWS.find((r) => r.key === key)!.options;
  const i = options.findIndex((o) => o.value === racer[key]);
  return { ...racer, [key]: options[(i + step + options.length) % options.length]!.value };
}
export function randomizeRacer(seed: number): Racer {
  let racer = { ...DEFAULT_RACER };
  for (const row of RACER_ROWS)
    racer = {
      ...racer,
      [row.key]:
        row.options[appearanceHash(`${seed >>> 0}/${row.key}`) % row.options.length]!.value,
    };
  return racer;
}
export function decodeRacer(raw: string | null): Racer {
  try {
    const data: unknown = JSON.parse(raw ?? 'null');
    if (
      !data ||
      typeof data !== 'object' ||
      !('version' in data) ||
      data.version !== 1 ||
      !('racer' in data)
    )
      return DEFAULT_RACER;
    const r = data.racer;
    if (
      !r ||
      typeof r !== 'object' ||
      Array.isArray(r) ||
      Object.keys(r).length !== RACER_ROWS.length
    )
      return DEFAULT_RACER;
    if (
      !RACER_ROWS.every(
        (row) => row.key in r && row.options.some((o) => o.value === (r as Racer)[row.key]),
      )
    )
      return DEFAULT_RACER;
    return { ...r } as Racer;
  } catch {
    return DEFAULT_RACER;
  }
}
export function loadRacer(storage?: Pick<Storage, 'getItem'>): Racer {
  try {
    return decodeRacer((storage ?? localStorage).getItem(RACER_KEY));
  } catch {
    return DEFAULT_RACER;
  }
}
export function saveRacer(racer: Racer, storage?: Pick<Storage, 'setItem'>): boolean {
  try {
    (storage ?? localStorage).setItem(RACER_KEY, JSON.stringify({ version: 1, racer }));
    return true;
  } catch {
    return false;
  }
}
/** Keep choices for this visit even if private browsing refuses persistence. */
let current: Racer | undefined;
/** Default appearance for a reproducible inspection; does not write player storage. */
export function inspectRacer(): void {
  current = DEFAULT_RACER;
}
export const currentRacer = (): Racer => (current ??= loadRacer());
export function chooseRacer(racer: Racer): boolean {
  current = racer;
  return saveRacer(racer);
}
export function dressRacer(
  racer: Racer,
  course: string,
): { kit: Kit; appearance: RiderAppearance } {
  const { jersey, shorts, helmet, ...appearance } = racer;
  return {
    kit: { ...(course === 'winters' ? KITS[0]! : { jersey, shorts }), helmet },
    appearance: { ...appearance, helmet: 'accent', beard: appearance.facialHair === 'beard' },
  };
}
