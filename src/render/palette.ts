/**
 * Orchard Gold: late-August Winters. Dry golden hills, dark valley oaks,
 * walnut orchards on the flats, a hot pale sky that hazes to cream at the horizon.
 * Every scene color lives here so the look can be re-graded in one place.
 */
export const PALETTE = {
  skyTop: 0x4f9fd6,
  skyHorizon: 0xf6dfae,
  skyWash: 0xbfe3ea,
  fog: 0xf1d9a6,
  sun: 0xfff3c4,

  grassGold: 0xdcab4a,
  grassPale: 0xe9c56a,
  grassDeep: 0xb98a34,
  grassShadow: 0x9a7030,
  dirt: 0xb48a56,
  soil: 0x8f6b42,

  asphalt: 0x58545a,
  asphaltAlt: 0x524e54,
  yellowLine: 0xf7c81e,
  edgeLine: 0xf2ead8,
  /** The tarmac where the soigneurs can reach you: a cool tint, felt more than read. */
  catchWindow: 0x4f7f86,
  /** The chevrons of a launch pad: hot orange, the one loud colour on the tarmac. */
  padPaint: 0xff6a1f,
  /** The line across the road at a prime: teal, to read apart from the pads' orange and the yellow line. */
  primePaint: 0x1fc6b4,

  oak: 0x41602c,
  oakDark: 0x30491f,
  orchard: 0x5f8236,
  orchardDark: 0x4a6a2a,
  trunk: 0x5b4028,

  tentWhite: 0xf4efe4,
  tentRed: 0xd8432e,
  tentBlue: 0x2f6fb5,
  bannerKom: 0xd8432e,
  bannerPrime: 0x178f83,
  bannerFinish: 0x1d1b22,
  redKite: 0xd3202a,
  post: 0xe9e4d8,
  fence: 0x8a6a44,
  hay: 0xe2bb55,

  skin: 0xe6b188,
  bike: 0x24222a,
  tire: 0x17161b,
  motoBody: 0xf4efe4,
  motoTrim: 0x1d1b22,
  beacon: 0xffb300,
  wake: 0x39d5ff,
  wakeHot: 0xfff2a0,
  shadow: 0x2a2018,
} as const;

/** A colour as CSS: `0xff3d6e` is `#ff3d6e`. */
export const cssColor = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;

/**
 * Kit colors by roster index (0 is always the player). An alliance shares one jersey color, so
 * you can see who rides for whom: you and the Metronome in rose, the Diesel and the Limpet in
 * teal, the Featherweight and the Rookie in amber. The trim (shorts and helmet) keeps the two of
 * a pair tellable apart, and the six looks all differ. `src/game/alliances.test.ts` holds the
 * kits to the roster's alliances.
 */
export const KITS: readonly { jersey: number; shorts: number; helmet: number }[] = [
  { jersey: 0xff3d6e, shorts: 0x1d1b22, helmet: 0xffffff },
  { jersey: 0x1fa6a0, shorts: 0x12343a, helmet: 0xf7c81e },
  { jersey: 0xf08a1c, shorts: 0x2a1c12, helmet: 0x2a1c12 },
  { jersey: 0xff3d6e, shorts: 0xf4efe4, helmet: 0x1d1b22 },
  { jersey: 0x1fa6a0, shorts: 0xf7c81e, helmet: 0x12343a },
  { jersey: 0xf08a1c, shorts: 0x8a4a0c, helmet: 0xf4efe4 },
];
