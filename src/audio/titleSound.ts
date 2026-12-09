import type { AudioPort } from '../audioPort';
import type { UiSound } from '../seasonPicker/navigation';

/** Called only by title interactions; never warms audio during mounting or painting. */
export function createTitleSound(audio: Pick<AudioPort, 'start' | 'event' | 'muted' | 'silenced'>) {
  let latest = 0;
  let loaded = false;
  return (name: UiSound): void => {
    const request = ++latest;
    const alreadyLoaded = loaded;
    if (audio.muted || audio.silenced) return;
    try {
      // start() nudges WebAudio synchronously in the gesture; loading Tone may be asynchronous.
      void audio
        .start()
        .then((ready) => {
          loaded = ready;
          if (ready && (alreadyLoaded || request === latest) && !audio.muted && !audio.silenced)
            audio.event(name);
        })
        .catch(() => {});
    } catch {
      // Unsupported or unavailable audio must never interfere with navigation.
    }
  };
}
