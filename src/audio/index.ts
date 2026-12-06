/**
 * Winters Arcade audio. Original FM-synth music and effects, built on Tone but
 * loaded lazily: nothing here touches the AudioContext until `start()`.
 */
import { loadToneBackend, nudgeContext } from './toneBackend';
import { TUNES, type TuneId } from './tune';
import { createEngine, type AudioEngine, type Visibility } from './engine';

export type { AudioEngine } from './engine';
export type { AudioEventName } from './oneshots';

const documentVisibility: Visibility = {
  hidden: () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  subscribe(cb) {
    document.addEventListener('visibilitychange', cb);
    return () => document.removeEventListener('visibilitychange', cb);
  },
};

export function createAudioEngine(tune: TuneId = 'a'): AudioEngine {
  return createEngine({
    tune: TUNES[tune],
    // Runs synchronously inside the tap-to-start gesture; tone itself is imported lazily within.
    loadBackend: () => loadToneBackend(TUNES[tune]),
    nudge: nudgeContext,
    visibility: documentVisibility,
  });
}
