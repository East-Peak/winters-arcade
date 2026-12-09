export interface Selection {
  list: boolean;
  profile?: string;
  only?: string;
  shard?: { index: number; count: number };
}
export function parseSelection(args: string[]): Selection;
export function selectProfiles(names: string[], selection: Selection): string[];
export function parseGateArgs(args: string[]): { concurrency: number; since: string | undefined };
export const ALL_CHECKS: string[];
export function chooseChecks(paths: string[]): string[];
export function runPool<T, R>(
  jobs: T[],
  concurrency: number,
  run: (job: T, index: number) => Promise<R>,
): Promise<(R | Error)[]>;
export function mergeSummaries(logs: string[]): { pass: number; fail: number; warn: number };
export const SCREEN_PROFILES: string[];
export function screenCommand(profile: string): string[];

export function mobileUnitNames(
  phones: string[],
  layouts: string[],
  options: {
    playthrough?: boolean;
    pauseOnly?: boolean;
    bubbleOnly?: boolean;
    touchOnly?: boolean;
  },
): string[];
