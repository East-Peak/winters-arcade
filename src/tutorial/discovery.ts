import type { Progress } from './progress';

/** Tutorial discovery is separate from race choice and never writes player history. */
export function tutorialDiscovery(
  progress: Progress,
  storage: Pick<Storage, 'length' | 'key' | 'getItem'>,
): { tutorialNew: boolean; trainingNew: boolean } {
  const tutorialNew =
    progress.current === 'line' &&
    progress.completed.length === 0 &&
    progress.skipped.length === 0 &&
    !progress.graduation;
  let hasBests = false;
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || !/^winters-arcade\.bests(?:\.|$)/.test(key)) continue;
      try {
        const value: unknown = JSON.parse(storage.getItem(key) ?? 'null');
        if (value && typeof value === 'object' && !Array.isArray(value))
          hasBests ||= Object.values(value).some(
            (time: unknown) => typeof time === 'number' && Number.isFinite(time) && time > 0,
          );
      } catch {
        // A malformed record is not a best time.
      }
    }
  } catch {
    // Unknown history must not move a returning player's selection.
    hasBests = true;
  }
  return { tutorialNew, trainingNew: tutorialNew && !hasBests };
}
