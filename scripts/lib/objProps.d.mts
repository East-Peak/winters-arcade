export type Vec = [number, number, number];
export interface ObjFace {
  material: string | null;
  ids: number[];
}
export interface Target {
  length?: number;
  height?: number;
}
export interface BuiltAnimal {
  positions: number[];
  tris: number[];
  triColor: number[];
  colors: number[];
  size: Vec;
  flipped: boolean;
  scale: number;
  far?: Mesh & { cell: number };
}
export interface Mesh {
  positions: number[];
  tris: number[];
  triColor: number[];
}
export interface Range {
  min: number;
  max: number;
}
export function simplify(model: Mesh, range: Range): Mesh & { cell: number };
export function parseMtl(text: string): Record<string, Vec>;
export function parseObj(text: string): { vertices: Vec[]; faces: ObjFace[] };
export function triangulate(faces: ObjFace[]): ObjFace[];
export function srgbHex(rgb: readonly number[]): number;
export function headDirection(vertices: readonly (readonly number[])[]): 1 | -1;
export function normalizeVertices(
  vertices: readonly (readonly number[])[],
  target: Target,
): { vertices: number[][]; flipped: boolean; scale: number };
export function buildAnimal(
  objText: string,
  mtlText: string,
  target: Target,
  farRange?: Range,
): BuiltAnimal;
export function emitModule(animals: Record<string, BuiltAnimal>, source: string): string;
