interface TimingEntry {
  entryType: string;
  name: string;
  startTime: number;
  responseEnd?: number;
  transferSize?: number;
}
export function startupSnapshot(
  entries: TimingEntry[],
  firstFrame: number,
): {
  firstFrame: number;
  milestones: Record<string, number>;
  requests: { name: string; transferSize: number; start: number; end: number }[];
};
