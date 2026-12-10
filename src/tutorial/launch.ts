/** The scene, HUD, and simulation must agree before any riders are built. */
export function tutorialLaunch(entry: string | null) {
  return entry === null
    ? null
    : entry === 'graduation'
      ? { field: 12, laps: 3, paced: false }
      : { field: 6, laps: 1, paced: true };
}
/** Graduation reloads the normal world instead of carrying training scenery or AI into it. */
export function graduationTransition(before: string, after: string): string | null {
  return before !== 'graduation' && after === 'graduation' ? '?tutorial=graduation' : null;
}
