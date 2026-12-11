/** A handful of navigation-clock marks; diagnostics must never prevent play. */
export function startupMark(milestone: string): void {
  try {
    globalThis.performance?.mark(`startup:${milestone}`);
  } catch {
    // Timing can be unavailable in embedded browsers.
  }
}
