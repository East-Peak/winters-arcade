export interface Shot {
  name: string;
  query: string;
  viewport:
    | 'desktop'
    | 'phone'
    | 'phone-small'
    | 'phone-landscape'
    | 'phone-bars'
    | 'phone-bars-landscape'
    | 'phone-short-landscape';
  unavailable?: string;
  click?: string[];
  waitFor?: string;
  scrollTo?: string;
}
export interface Pack {
  shots: Shot[];
}
export const PACKS: string[];
export const VIEWPORTS: Record<Shot['viewport'], { width: number; height: number }>;
export function buildUrl(base: string, query: string): string;
export function changedPacks(paths: string[]): string[];
export function selectPacks(requested: string[], available: string[], paths: string[]): string[];
export function validatePack(pack: unknown): Pack;
export function sheetLayout(count: number): {
  width: number;
  height: number;
  tiles: {
    index: number;
    x: number;
    y: number;
    width: number;
    imageHeight: number;
    captionHeight: number;
  }[];
}[];
export interface Sample {
  ms: number;
  calls: number;
  triangles: number;
}
export function summarizeFrames(frames: Sample[]): {
  frames: number;
  fps: number;
  frameMs: { mean: number; p95: number; max: number };
  calls: { mean: number; p95: number; max: number };
  triangles: { mean: number; p95: number; max: number };
};

export function verifyCourse(query: string, actual: string): void;

export function prepareShot(
  page: {
    locator(selector: string): {
      click(): Promise<void>;
      waitFor(options: { state: 'visible'; timeout: number }): Promise<void>;
      scrollIntoViewIfNeeded(): Promise<void>;
    };
  },
  shot: Pick<Shot, 'click' | 'waitFor' | 'scrollTo'>,
): Promise<void>;

export function resolveShotQuery(
  query: string,
  game: { length: number; corners: { gameM: number }[] },
): string;
