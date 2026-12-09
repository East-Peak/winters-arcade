import type { AudioPort } from '../audioPort';
import type { UiSound } from '../seasonPicker/navigation';

/** Called only by title interactions; start stays synchronous within the gesture. */
export function createTitleSound(audio: Pick<AudioPort, 'start' | 'event' | 'muted' | 'silenced'>) {
  let latest = 0;
  let lifetime = 0;
  let loaded = false;
  let lastMove = -Infinity;
  const sound = (name: UiSound): void => {
    if (audio.muted || audio.silenced) return;
    const now = performance.now();
    if (name === 'uiTap') {
      if (now - lastMove < 50) return;
      lastMove = now;
    }
    const request = ++latest;
    const token = lifetime;
    try {
      const starting = audio.start();
      if (loaded) {
        audio.event(name);
        void starting.catch(() => {});
        return;
      }
      void starting
        .then((ready) => {
          if (token !== lifetime) return;
          loaded = ready;
          if (ready && request === latest && !audio.muted && !audio.silenced) audio.event(name);
        })
        .catch(() => {});
    } catch {
      // Unavailable audio must never interfere with navigation.
    }
  };
  sound.cancel = (): void => {
    lifetime += 1;
    lastMove = -Infinity;
  };
  return sound;
}
