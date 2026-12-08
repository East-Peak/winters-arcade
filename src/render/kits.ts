import { KITS } from './palette';

/** What a rider wears: three colors. The models and the race panel are both dressed from it. */
export interface Kit {
  readonly jersey: number;
  readonly shorts: number;
  readonly helmet: number;
}

/**
 * The jersey of each alliance a bigger field adds (`game/field.ts` names its pairs for these). With
 * the six's rose, teal and amber that is ten jerseys, chosen so that any two are far apart to the
 * eye (`colorDistance` over 40) and none sits near the tarmac's gray. Plain colors: no team's or
 * brand's look.
 */
export const TEAM_JERSEYS: Readonly<Record<string, number>> = {
  cobalt: 0x2f5fe0,
  lime: 0xa4d82e,
  cream: 0xf4efe4,
  maroon: 0x7a1626,
  orchid: 0xc93ad0,
  lilac: 0xc9b3ff,
  olive: 0x6b7a1f,
};

const INK = 0x1d1b22;
const WHITE = 0xffffff;
const CREAM = 0xf4efe4;
const GOLD = 0xf7c81e;

const channels = (hex: number): [number, number, number] => [
  (hex >> 16) & 255,
  (hex >> 8) & 255,
  hex & 255,
];

/** The same hue, darker: each channel scaled. */
const deep = (hex: number, by: number): number => {
  const [r, g, b] = channels(hex).map((c) => Math.round(c * by)) as [number, number, number];
  return (r << 16) | (g << 8) | b;
};

/** A color in CIE L*a*b* (D65), where distance is about how different two colors look. */
function lab(hex: number): [number, number, number] {
  const [r, g, b] = channels(hex).map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** How different two colors look (CIE76): under about 10 is hard to tell apart, over 40 is plain. */
export function colorDistance(a: number, b: number): number {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/**
 * The two kits of a jersey, one for each of a pair: the first in dark shorts, the second in pale
 * (or, on a pale jersey, in the jersey's own deep shade), and helmets that differ from each other
 * and from the jersey, since the race panel tells allies apart by the helmet.
 */
export function pairKits(jersey: number): readonly [Kit, Kit] {
  const pale = lab(jersey)[0] > 65;
  const shade = deep(jersey, 0.55);
  return [
    { jersey, shorts: INK, helmet: pale ? INK : WHITE },
    { jersey, shorts: pale ? shade : CREAM, helmet: pale ? shade : GOLD },
  ];
}

/**
 * A kit for every rider of a field, in roster order. The six wear the six kits of the palette. A
 * rider of a bigger field wears their alliance's jersey, the first of a pair one trim and the
 * second the other.
 */
export function kitsFor(plan: readonly { readonly ally?: string }[]): Kit[] {
  const worn = new Map<string, number>();
  return plan.map((rider, i) => {
    const jersey = rider.ally === undefined ? undefined : TEAM_JERSEYS[rider.ally];
    if (i < KITS.length || jersey === undefined) return KITS[i % KITS.length] as Kit;
    const member = worn.get(rider.ally as string) ?? 0;
    worn.set(rider.ally as string, member + 1);
    return pairKits(jersey)[member % 2] as Kit;
  });
}
