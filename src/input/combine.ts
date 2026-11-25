import type { InputSource, InputState } from './core';

/** Merge sources: strongest steer wins, any action press counts. */
export function combineInputs(...sources: InputSource[]): InputSource {
  return {
    poll(dt) {
      const out: InputState = { steer: 0, actionPressed: false };
      for (const source of sources) {
        const s = source.poll(dt);
        if (Math.abs(s.steer) > Math.abs(out.steer)) out.steer = s.steer;
        if (s.actionPressed) out.actionPressed = true;
      }
      return out;
    },
    dispose() {
      for (const source of sources) source.dispose();
    },
  };
}
