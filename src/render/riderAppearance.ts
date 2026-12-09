/** Shared cast palette, sRGB: pale through deep skin; black, dark brown, brown, blond, red, gray hair. */
export const SKIN_TONES = [
  0xf3d6c4, 0xe7b99a, 0xd5a17b, 0xba8059, 0x96613f, 0x75492f, 0x543323, 0x362219,
] as const;
export const HAIR_COLORS = [0x191719, 0x35251e, 0x68452e, 0xc7a15c, 0x984825, 0xaaa7a0] as const;
export const LENS_TINTS = [
  { top: 0x263444, bottom: 0x29262a, frame: 0x14141a },
  { top: 0x22505a, bottom: 0x263b40, frame: 0x14141a },
  { top: 0x614431, bottom: 0x392b29, frame: 0x14141a },
] as const;
const WHITE = 0xf4f2ea;
const BLACK = 0x202126;
export interface RiderAppearance {
  readonly skin: number;
  readonly hair: number;
  readonly hairShape: 'short' | 'bun' | 'none';
  readonly beard: boolean;
  readonly lens: number;
  readonly helmet: 'white' | 'black' | 'accent';
  readonly sock: number;
  readonly shoe: number;
}

/** FNV-1a on UTF-16 code units, fixed 32-bit multiplication on every JS device. */
export function appearanceHash(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

export function appearanceFor(id: string): RiderAppearance {
  const pick = (part: string, count: number) => appearanceHash(`${id}/${part}`) % count;
  const hair = pick('hair', 7);
  return {
    skin: SKIN_TONES[pick('skin', SKIN_TONES.length)]!,
    hair: HAIR_COLORS[hair % HAIR_COLORS.length]!,
    hairShape: hair === 6 ? 'none' : pick('shape', 3) === 0 ? 'bun' : 'short',
    beard: pick('beard', 5) === 0,
    lens: pick('lens', LENS_TINTS.length),
    helmet: (['white', 'black', 'accent'] as const)[pick('helmet', 3)]!,
    sock: pick('sock', 2) ? BLACK : WHITE,
    shoe: pick('shoe', 2) ? BLACK : WHITE,
  };
}

/**
 * Balance once for a canonical identity pool, then reuse its map in every race/field size.
 * Stable hash order (with code-unit tie break), never race/grid order. Overfull colors spill
 * cyclically to the next free palette slot; all other appearance choices remain identity hashes.
 * For the game's 20 identities, at most three of each skin/hair slot means ANY twelve have
 * at least four skin tones and three visible hair colors, even counting the hidden-hair slot.
 */
export function appearanceForField(ids: readonly string[]): ReadonlyMap<string, RiderAppearance> {
  const unique = [...new Set(ids)].sort(
    (a, b) => appearanceHash(a) - appearanceHash(b) || (a < b ? -1 : a > b ? 1 : 0),
  );
  const skinCounts = SKIN_TONES.map(() => 0);
  const hairCounts = Array.from({ length: 7 }, () => 0);
  const slot = (initial: number, counts: number[]): number => {
    let index = initial;
    const cap = Math.ceil(unique.length / counts.length);
    while (counts[index]! >= cap) index = (index + 1) % counts.length;
    counts[index]!++;
    return index;
  };
  return new Map(
    unique.map((id) => {
      const look = appearanceFor(id);
      const skin = slot(SKIN_TONES.indexOf(look.skin as (typeof SKIN_TONES)[number]), skinCounts);
      const hair = slot(
        look.hairShape === 'none'
          ? 6
          : HAIR_COLORS.indexOf(look.hair as (typeof HAIR_COLORS)[number]),
        hairCounts,
      );
      return [
        id,
        {
          ...look,
          skin: SKIN_TONES[skin]!,
          hair: HAIR_COLORS[hair % 6]!,
          hairShape: hair === 6 ? 'none' : look.hairShape === 'none' ? 'short' : look.hairShape,
        },
      ];
    }),
  );
}

export const appearanceHelmet = (look: RiderAppearance, accent: number): number =>
  look.helmet === 'accent' ? accent : look.helmet === 'white' ? WHITE : BLACK;
