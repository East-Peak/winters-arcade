/** Shared cast palette, sRGB: pale through deep skin; black, dark brown, brown, blond, red, gray hair. */
export const SKIN_TONES = [
  0xf3d6c4, 0xe7b99a, 0xd5a17b, 0xba8059, 0x96613f, 0x75492f, 0x543323, 0x362219,
] as const;
export const HAIR_COLORS = [0x191719, 0x35251e, 0x68452e, 0xc7a15c, 0x984825, 0xaaa7a0] as const;
export const LENS_TINTS = [
  { top: 0x263444, bottom: 0x29262a, frame: 0x14141a },
  { top: 0x2868a0, bottom: 0x5089af, frame: 0x14141a },
  { top: 0xa56b64, bottom: 0x78513b, frame: 0x14141a },
  { top: 0xb3bcc1, bottom: 0x92999e, frame: 0x14141a },
] as const;
const WHITE = 0xf4f2ea;
const BLACK = 0x202126;
export const GLASSES_STYLES = ['shield', 'sport', 'rimless', 'retro'] as const;
export type GlassesStyle = (typeof GLASSES_STYLES)[number] | 'none';
export type FacialHair = 'none' | 'stubble' | 'beard' | 'chevron' | 'handlebar';
export interface RiderAppearance {
  readonly glasses: GlassesStyle;
  readonly frame: 'black' | 'white' | 'accent' | 'gray';
  readonly facialHair: FacialHair;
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
  const facial = pick('facial', 100);
  const facialHair: FacialHair =
    facial < 8
      ? 'chevron'
      : facial < 15
        ? 'handlebar'
        : facial < 23
          ? 'stubble'
          : facial < 30
            ? 'beard'
            : 'none';
  return {
    glasses: pick('bare-eyes', 10) === 0 ? 'none' : GLASSES_STYLES[pick('glasses', 4)]!,
    frame: (['black', 'white', 'accent', 'gray'] as const)[pick('frame', 4)]!,
    facialHair,
    skin: SKIN_TONES[pick('skin', SKIN_TONES.length)]!,
    hair: HAIR_COLORS[hair % HAIR_COLORS.length]!,
    hairShape: hair === 6 ? 'none' : pick('shape', 3) === 0 ? 'bun' : 'short',
    beard: facialHair === 'beard',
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
export function appearanceForField(
  ids: readonly string[],
  base?: ReadonlyMap<string, RiderAppearance>,
): ReadonlyMap<string, RiderAppearance> {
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
  const result = new Map<string, RiderAppearance>(
    unique.map((id) => {
      const existing = base?.get(id);
      if (existing) return [id, existing] as const;
      const look = base?.get(id) ?? appearanceFor(id);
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
          skin: base?.get(id)?.skin ?? SKIN_TONES[skin]!,
          hair: base?.get(id)?.hair ?? HAIR_COLORS[hair % 6]!,
          hairShape: hair === 6 ? 'none' : look.hairShape === 'none' ? 'short' : look.hairShape,
        },
      ];
    }),
  );
  if (unique.length >= 12) {
    // Accessory repairs use stable identity order, never grid order or race entropy.
    const counts = GLASSES_STYLES.map(
      (style) => [...result.values()].filter((l) => l.glasses === style).length,
    );
    for (let style = 0; counts.filter((n) => n > 0).length < 3; style++) {
      if (counts[style]) continue;
      const donor = unique.find((id) => {
        const g = result.get(id)!.glasses;
        return g === 'none' || counts[GLASSES_STYLES.indexOf(g)]! > 1;
      })!;
      const look = result.get(donor)!;
      if (look.glasses !== 'none') counts[GLASSES_STYLES.indexOf(look.glasses)]!--;
      result.set(donor, { ...look, glasses: GLASSES_STYLES[style]! });
      counts[style] = 1;
    }
    if (
      ![...result.values()].some((l) => l.facialHair === 'chevron' || l.facialHair === 'handlebar')
    ) {
      const id = unique[0]!;
      result.set(id, { ...result.get(id)!, facialHair: 'chevron', beard: false });
    }
    const seen = new Set<string>();
    for (const id of unique) {
      let look = result.get(id)!;
      for (let i = 0; seen.has(JSON.stringify(look)); i++)
        look = {
          ...look,
          lens: (look.lens + 1) % 4,
          frame: (['black', 'white', 'accent', 'gray'] as const)[Math.floor(i / 4) % 4]!,
        };
      result.set(id, look);
      seen.add(JSON.stringify(look));
    }
  }
  return result;
}

export const appearanceHelmet = (look: RiderAppearance, accent: number): number =>
  look.helmet === 'accent' ? accent : look.helmet === 'white' ? WHITE : BLACK;

export const appearanceFrame = (look: RiderAppearance, accent: number): number =>
  look.frame === 'accent'
    ? appearanceHelmet(look, accent)
    : look.frame === 'white'
      ? WHITE
      : look.frame === 'gray'
        ? 0x92989b
        : BLACK;
