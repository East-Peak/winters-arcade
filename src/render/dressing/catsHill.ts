import type { CourseDressing, DressingStretch } from '../courseDressing';

// Evidence/uncertainty: workspace docs/specs/cats-hill-lap-reference-2026-12-10.md.
// Original models only. Flags/bunting are owner art direction; no downtown frontage.
const homes = ['dressingVictorian', 'dressingSageVictorian', 'dressingBungalow'] as const;
const lower: Omit<DressingStretch, 'fromM' | 'toM'> = {
  confidence: 'high',
  houses: homes,
  fence: 'dressingPicket',
  tree: 'dressingBareTree',
  treeEveryM: 44,
  surface: 'concrete',
  flagsEveryM: 44,
  utilityEveryM: 88,
};
export const catsHillDressing: CourseDressing = {
  id: 'cats-hill-classic',
  stretches: [
    { ...lower, fromM: 0, toM: 216 },
    { ...lower, fromM: 216, toM: 311, tree: 'dressingTree' },
    { ...lower, fromM: 311, toM: 533 },
    {
      ...lower,
      fromM: 533,
      toM: 660,
      confidence: 'medium',
      surface: 'asphalt',
      wallSide: 1,
      treeEveryM: 66,
    },
    { ...lower, fromM: 660, toM: 735, confidence: 'low', surface: 'asphalt', tree: 'dressingTree' },
    {
      ...lower,
      fromM: 735,
      toM: 789,
      confidence: 'low',
      surface: 'asphalt',
      tree: 'dressingTree',
      fence: 'dressingWoodFence',
      treeEveryM: 22,
    },
    { ...lower, fromM: 789, toM: 996, confidence: 'medium', surface: 'asphalt', wallSide: -1 },
    {
      ...lower,
      fromM: 996,
      toM: 1120,
      confidence: 'medium',
      surface: 'asphalt',
      tree: 'dressingTree',
    },
    { ...lower, fromM: 1120, toM: 1321 },
    { ...lower, fromM: 1321, toM: 1469, flagsEveryM: 22 },
  ],
  banners: [
    { fromM: 8, toM: 65, sides: [-1, 1], everyM: 5.5 },
    { fromM: 1338, toM: 1460, sides: [-1, 1], everyM: 5.5 },
  ],
  crowds: [
    { fromM: 8, toM: 50, sides: [-1, 1], everyM: 30 },
    { fromM: 204, toM: 230, sides: [-1], everyM: 30 },
    { fromM: 512, toM: 545, sides: [1], everyM: 20 },
    { fromM: 560, toM: 635, sides: [1], everyM: 40 },
    { fromM: 646, toM: 675, sides: [-1, 1], everyM: 30 },
    { fromM: 1300, toM: 1335, sides: [-1], everyM: 30 },
    { fromM: 1430, toM: 1460, sides: [-1, 1], everyM: 25 },
  ],
  officialTents: [{ atM: 1450, side: -1, lateral: 10.5 }],
  marshals: [20, 216, 311, 533, 789, 996, 1321],
};
