import type { FrontageClass } from '../courseSheet/character';
import catsHillDressing from '../../courses-src/cats-hill-classic/out/dressing.json';

/** Render-only meters on the existing compiled course. No simulation/route overrides. */
export interface FrontageInterval {
  fromM: number;
  toM: number;
  class: FrontageClass;
}
export interface DressingStretch {
  frontage?: FrontageInterval[];
  frontageOverride?: boolean;
  id?: string;
  side?: -1 | 1;
  fromM: number;
  toM: number;
  confidence: 'high' | 'medium' | 'low';
  houses: readonly (
    | 'dressingVictorian'
    | 'dressingSageVictorian'
    | 'dressingBungalow'
    | 'dressingBayHouse'
    | 'dressingCottage'
    | 'dressingTurret'
  )[];
  fence: 'dressingPicket' | 'dressingWoodFence' | null;
  tree: 'dressingTree' | 'dressingBareTree' | null;
  treeEveryM: number;
  surface: 'concrete' | 'asphalt' | null;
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
  fixtures: readonly {
    id: string;
    critical?: boolean;
    stretch: string;
    prop: string;
    atM: number;
    side: -1 | 1;
    lateral: number;
  }[];
}
export function dressingFor(id: string): CourseDressing | undefined {
  return id === catsHillDressing.id ? (catsHillDressing as CourseDressing) : undefined;
}
export function dressingAt(data: CourseDressing | undefined, s: number, side = -1) {
  return data?.stretches.find(
    (r) => s >= r.fromM && s < r.toM && (r.side === undefined || r.side === side),
  );
}
export function inDressingRun(runs: readonly DressingRun[], s: number, side: number): boolean {
  return runs.some((r) => s >= r.fromM && s < r.toM && r.sides.some((v) => v === Math.sign(side)));
}
