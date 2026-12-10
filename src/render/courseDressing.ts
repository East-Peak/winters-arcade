import { catsHillDressing } from './dressing/catsHill';

/** Render-only meters on the existing compiled course. No simulation/route overrides. */
export interface DressingStretch {
  fromM: number;
  toM: number;
  confidence: 'high' | 'medium' | 'low';
  houses: readonly ('dressingVictorian' | 'dressingSageVictorian' | 'dressingBungalow')[];
  fence: 'dressingPicket' | 'dressingWoodFence';
  tree: 'dressingTree' | 'dressingBareTree';
  treeEveryM: number;
  surface: 'concrete' | 'asphalt';
  flagsEveryM: number;
  utilityEveryM: number;
  wallSide?: -1 | 1;
}
export interface DressingRun {
  fromM: number;
  toM: number;
  sides: readonly (-1 | 1)[];
  everyM: number;
}
export interface CourseDressing {
  id: string;
  stretches: readonly DressingStretch[];
  banners: readonly DressingRun[];
  crowds: readonly DressingRun[];
  marshals: readonly number[];
  officialTents: readonly { atM: number; side: -1 | 1; lateral: number }[];
}
export function dressingFor(id: string): CourseDressing | undefined {
  return id === catsHillDressing.id ? catsHillDressing : undefined;
}
export function dressingAt(data: CourseDressing | undefined, s: number) {
  return data?.stretches.find((r) => s >= r.fromM && s < r.toM);
}
export function inDressingRun(runs: readonly DressingRun[], s: number, side: number): boolean {
  return runs.some((r) => s >= r.fromM && s < r.toM && r.sides.some((v) => v === Math.sign(side)));
}
