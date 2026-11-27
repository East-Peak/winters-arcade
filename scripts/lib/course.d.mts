export interface ProbeCourse {
  laps: number;
  lapLength: number;
  raceDistance: number;
  feeds: { id: string; start: number; handUp: number; end: number }[];
  koms: { id: string; at: number }[];
  kites: { id: string; at: number }[];
  finish: { id: string; at: number };
}
export function courseFromProbe(probe: unknown): ProbeCourse;
export function climbSampleFrom(course: ProbeCourse): number;
export function climbCardSeekAt(course: ProbeCourse): number;
export function firstKomAt(course: ProbeCourse): number;
export function expectedDistanceLabel(course: ProbeCourse, s: number): 'KOM' | 'FINISH' | null;
