/** Serializable page timing, with the same non-blank canvas cutoff as the budget. */
export function startupSnapshot(entries, firstFrame) {
  return {
    firstFrame,
    milestones: Object.fromEntries(
      entries
        .filter((e) => e.entryType === 'mark' && e.name.startsWith('startup:'))
        .map((e) => [e.name.slice('startup:'.length), e.startTime]),
    ),
    requests: entries
      .filter(
        (e) =>
          (e.entryType === 'resource' || e.entryType === 'navigation') &&
          e.responseEnd > 0 &&
          e.responseEnd <= firstFrame,
      )
      .sort((a, b) => a.startTime - b.startTime)
      .map((e) => ({
        name: e.name,
        transferSize: e.transferSize,
        start: e.startTime,
        end: e.responseEnd,
      })),
  };
}
