/**
 * Colors for the prop library, kept apart from the shared scene palette so the two can be graded
 * independently. Hex values come from the study of the real place (late August).
 */
export const PROP = {
  // wood and metal
  postWood: 0x8c7556,
  postWeathered: 0xa08f74,
  woodDark: 0x5e4a34,
  galvanized: 0xb4b9b6,
  steelDark: 0x6f7679,
  steelGray: 0x8f9695,
  wire: 0x3a3a3a,
  rust: 0x8a4a2c,
  concrete: 0xbdb7aa,
  concreteDark: 0x9a9488,
  stone: 0x8b8374,
  stoneDark: 0x6d665a,

  // road signs, plain colors only
  signYellow: 0xf2c418,
  signRed: 0xc4271f,
  signGreen: 0x1f6a3e,
  signWhite: 0xf1efe6,
  signBlack: 0x1b1b1d,
  signBack: 0x8a8d8a,
  reflector: 0xf5d56a,

  // farm and town
  brick: 0x9a5b45,
  brickDark: 0x7d4636,
  tan: 0xc9ac80,
  tanDark: 0xa98c64,
  barnRed: 0x9c3a2c,
  barnWhite: 0xe6e0d0,
  barnGray: 0xa49c8a,
  roofGray: 0x7b7f80,
  roofRust: 0x9a5a3c,
  roofGreen: 0x4d6a4a,
  trim: 0xefe9da,
  glass: 0x5d7480,
  door: 0x4f3b2b,
  awningRed: 0xb53d31,
  awningCream: 0xefe6cf,
  awningGreen: 0x2f6a49,
  lampBlack: 0x1d1d20,
  lampGlow: 0xf2d98a,
  planterClay: 0xb06a45,
  leaf: 0x4a6a2a,
  hay: 0xd9b45a,
  hayDark: 0xb8913f,
  tractorGreen: 0x3f7a3a,
  tractorOrange: 0xd8741c,
  wagonRed: 0xb02a22,
  tireBlack: 0x1c1b1e,
  truckBlue: 0x2f5f96,
  truckWhite: 0xeae6dc,
  wool: 0xe8e2d0,
  woolDark: 0xd0c8b2,
  sheepFace: 0x3d352f,
  water: 0x4f7f86,
  ditch: 0x1f2912,
  bank: 0x9a8a62,
  bankDark: 0x7a6c4a,
  road: 0x4e5c54,
  /** Highway asphalt: neutral gray, the same on the overpass and on the highway that meets it. */
  asphalt: 0x55585c,

  // nature and people
  rockLight: 0xb9a98f,
  rockMid: 0x9d8c72,
  rockDark: 0x7a6c58,
  cutTan: 0xc4a77c,
  cutDark: 0x9a7f58,
  /** Dry grass gold, the top of a cut bank, the same as the dry pasture ground. */
  grassTop: 0xcfa857,
  snag: 0xb4aa98,
  snagDark: 0x8a8070,
  vulture: 0x2a2623,
  skin: 0xe0ac84,
  skinDark: 0xb98260,
  hair: 0x3c2c20,
  jeans: 0x3b4a66,
  shorts: 0xb8aa8a,
} as const;

/** Six shirt colors for the crowd. */
export const SHIRTS = [0xd8432e, 0x2f6fb5, 0xf2c418, 0x2f6a49, 0xefe6cf, 0x8a4f9a] as const;
