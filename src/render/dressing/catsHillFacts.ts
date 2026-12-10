/** Sanitized output of the external lap sheet, f001–175, reviewed 2026-12-10.
 * Capture seconds are frame indices, not verified race elapsed time. No source pixels/text. */
// prettier-ignore
const rows = [
  ['lower-straight',40,64,'high','concrete','bare-tree'],
  ['first-link',64,74,'high','concrete','broadleaf'],
  ['hill-approach',74,91,'high','concrete','bare-tree'],
  ['hill-wall',91,103,'medium','asphalt','bare-tree'],
  ['crest',103,113,'low','asphalt','broadleaf'],
  ['wooded-link',113,125,'low','asphalt','broadleaf'],
  ['upper-avenue',125,142,'medium','asphalt','bare-tree'],
  ['upper-descent',142,151,'medium','asphalt','broadleaf'],
  ['lower-descent',151,164,'high','concrete','bare-tree'],
  ['finish',164,174,'high','concrete','bare-tree'],
] as const;
export const catsHillFacts = rows.flatMap(([stretch, from, to, confidence, surface, tree]) =>
  (['left', 'right'] as const).map((side) => ({
    stretch,
    frames: [from, to],
    confidence,
    side,
    architecture:
      stretch === 'upper-avenue' && side === 'right'
        ? []
        : stretch === 'hill-wall' && side === 'right'
          ? ['retaining-wall']
          : ['porch', 'gable', 'picket'],
    materials: [surface, stretch === 'hill-wall' && side === 'right' ? 'stone' : 'wood'],
    vegetation: stretch === 'upper-avenue' && side === 'right' ? ['grass', 'broadleaf'] : [tree],
  })),
);
