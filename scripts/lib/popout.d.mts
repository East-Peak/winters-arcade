export type Model = 'near' | 'far' | 'distant' | 'hidden';
/** A screen box in pixels (x0, y0, x1, y1), y down; null when the object is behind the camera. */
export type Box = readonly [number, number, number, number] | null;
export interface Obj {
  id: string;
  kind: string;
  model: Model;
  box: Box;
}
export interface Frame {
  s: number;
  objects: readonly Obj[];
}
export interface Screen {
  width: number;
  height: number;
}
export interface Violation {
  rule: 'vanished' | 'far-but-tall' | 'flicker';
  s: number;
  id: string;
  kind: string;
  detail: string;
}
export const FAR_PX: Readonly<Record<string, number>>;
export const FLICKER_KINDS: readonly string[];
export function farLimit(kind: string): number;
export function pixelHeight(box: Box): number;
export function onScreen(box: Box, screen: Screen): boolean;
export function inside(box: Box, screen: Screen): boolean;
export function vanished(prev: Frame, cur: Frame, screen: Screen): Violation[];
export function farButTall(frame: Frame, screen: Screen): Violation[];
export function flickers(frames: readonly Frame[], window?: number): Violation[];
export function violations(frames: readonly Frame[], screen: Screen, window?: number): Violation[];
export interface KindSummary {
  objects: number;
  near: number;
  far: number;
  hidden: number;
  tallestFar: number;
}
export function summary(frames: readonly Frame[], screen: Screen): Map<string, KindSummary>;
