import type { AudioPort } from '../audioPort';
import type { OffChoice } from '../ui/offChoice';
import type { TuneId } from './tune';

export const TITLE_MUSIC_DB = -8;
const SETTLE_MS = 350;
const FADE_SECONDS = 0.15;
type TitleView = 'menu' | 'picker';

/** Title previews follow the course, independent of the race's optional tune override. */
export function titleTune(view: TitleView, own: TuneId | undefined, off: boolean): TuneId | null {
  return off ? null : view === 'picker' ? (own ?? 'a') : 'a';
}

/** Owns only title playback. Leaving invalidates timers and loads before racing takes the engine. */
export function createTitleMusic(audio: AudioPort, choice: OffChoice) {
  let active = false;
  let unlocked = false;
  let view: TitleView = 'menu';
  let own: TuneId | undefined;
  let playing: TuneId | null = null;
  let pending: TuneId | null = null;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wanted = () => titleTune(view, own, choice.off());
  const cancel = () => {
    generation++;
    clearTimeout(timer);
    pending = null;
  };
  const start = (tune: TuneId, token: number) => {
    pending = tune;
    audio.setTune(tune);
    // This call stays synchronous on the first pointer/key gesture.
    const ready = audio.start();
    void ready
      .then((ok) => {
        if (token !== generation || !active) return;
        pending = null;
        if (!ok) return;
        audio.setTerrain(0);
        audio.setHurry(false);
        audio.setMusicLevel?.(-Infinity, 0);
        audio.startMusic();
        audio.setMusicLevel?.(TITLE_MUSIC_DB, FADE_SECONDS);
        playing = tune;
      })
      .catch(() => {
        if (token === generation) pending = null;
      });
  };
  const sync = (settle: boolean) => {
    if (!active || !unlocked) return;
    const tune = wanted();
    if (pending !== null && tune === pending) return;
    cancel();
    if (tune === playing) {
      if (tune) audio.setMusicLevel?.(TITLE_MUSIC_DB, FADE_SECONDS);
      return;
    }
    if (!tune) {
      audio.stopMusic();
      playing = null;
      return;
    }
    const token = generation;
    pending = tune;
    const swap = () => {
      if (playing) {
        audio.setMusicLevel?.(-Infinity, FADE_SECONDS);
        timer = setTimeout(() => {
          audio.stopMusic();
          playing = null;
          start(tune, token);
        }, FADE_SECONDS * 1000);
      } else start(tune, token);
    };
    if (settle) timer = setTimeout(swap, SETTLE_MS);
    else swap();
  };
  choice.onChange(() => sync(false));
  return {
    choice,
    select(next: TitleView, tune?: TuneId) {
      const entering = !active;
      active = true;
      view = next;
      own = tune;
      sync(!entering);
    },
    gesture() {
      if (!active) return;
      audio.setPaused(false);
      unlocked = true;
      sync(false);
    },
    suspend() {
      if (active) audio.setPaused(true);
    },
    leave() {
      active = false;
      cancel();
      playing = null;
      audio.stopMusic();
      audio.setMusicLevel?.(0, 0);
    },
  };
}
export type TitleMusic = ReturnType<typeof createTitleMusic>;
