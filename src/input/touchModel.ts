import { approachSteer, createEdgeLatch, type InputState } from './core';
import type { Region } from './touchLayout';

/** Inside this many px of where the thumb came down, steering is neutral. */
export const DEAD_PX = 6;
/** Full lock this many px from where the thumb came down. */
export const FULL_PX = 40;
/** In the two-button mode a thumb rocks to the other arrow only this far past the split. */
const BUTTON_FLIP_PX = 8;

/** Steering for a drag of `dx` px from the fixed origin: a dead centre, then linear to full lock. */
export function dragSteer(dx: number): number {
  const off = Math.abs(dx) - DEAD_PX;
  if (off <= 0) return 0;
  return Math.sign(dx) * Math.min(1, off / (FULL_PX - DEAD_PX));
}

export type SteerMode = 'drag' | 'buttons';

/** What one finger is doing. It is decided on the way down and never changes until the finger lifts. */
type Hold =
  | { kind: 'steer'; x0: number; x: number; split: number; side: -1 | 1 }
  | { kind: 'push' }
  | { kind: 'ease' }
  | { kind: 'action' }
  /** Came down in a dead area, or on a control someone else already holds: does nothing. */
  | { kind: 'dead' };

export interface TouchView {
  /** The steering thumb: where it came down, where it is, and (buttons) which arrow. */
  readonly steer: { readonly x0: number; readonly x: number; readonly side: -1 | 1 } | null;
  readonly push: boolean;
  readonly ease: boolean;
  readonly action: boolean;
}

export interface TouchModel {
  /** A finger comes down at x in `region` (null: a dead area). `split`: the middle of the steering region. */
  down(id: number, x: number, region: Region | null, split: number): void;
  move(id: number, x: number): void;
  /** Up or cancel: the finger is gone. */
  end(id: number): void;
  /** Every finger, the pending press and the smoothed steering, gone at once. */
  clear(): void;
  setActionEnabled(enabled: boolean): void;
  poll(dt: number): InputState;
  view(): TouchView;
}

/**
 * The touch controls' state, free of the page: which finger owns which job, and what that adds
 * up to each frame. The first finger on the steering region owns steering until it lifts; one
 * finger per effort control; the action fires on the way down only if it is enabled then.
 */
export function createTouchModel(mode: SteerMode): TouchModel {
  const held = new Map<number, Hold>();
  const action = createEdgeLatch();
  let enabled = false;
  let steer = 0;
  const owner = (kind: Hold['kind']) => [...held.values()].find((h) => h.kind === kind);
  const steering = () => owner('steer') as Extract<Hold, { kind: 'steer' }> | undefined;

  return {
    down(id, x, region, split) {
      if (held.has(id)) return;
      if (region === null || (region !== 'action' && owner(region))) {
        held.set(id, { kind: 'dead' });
        return;
      }
      if (region === 'steer') {
        held.set(id, { kind: 'steer', x0: x, x, split, side: x < split ? -1 : 1 });
      } else if (region === 'action') {
        if (!enabled || owner('action')) return void held.set(id, { kind: 'dead' });
        held.set(id, { kind: 'action' });
        action.set(true);
        action.set(false);
      } else {
        held.set(id, { kind: region });
      }
    },
    move(id, x) {
      const h = held.get(id);
      if (h?.kind !== 'steer') return;
      h.x = x;
      const offset = x - h.split;
      if (h.side < 0 && offset > BUTTON_FLIP_PX) h.side = 1;
      else if (h.side > 0 && offset < -BUTTON_FLIP_PX) h.side = -1;
    },
    end(id) {
      held.delete(id);
    },
    clear() {
      held.clear();
      action.reset();
      steer = 0;
    },
    setActionEnabled(next) {
      enabled = next;
    },
    poll(dt) {
      const s = steering();
      const target = !s ? 0 : mode === 'drag' ? dragSteer(s.x - s.x0) : s.side;
      steer = approachSteer(steer, target, dt);
      const ease = !!owner('ease');
      return { steer, actionPressed: action.consume(), ease, push: !!owner('push') && !ease };
    },
    view() {
      const s = steering();
      return {
        steer: s ? { x0: s.x0, x: s.x, side: s.side } : null,
        push: !!owner('push'),
        ease: !!owner('ease'),
        action: !!owner('action'),
      };
    },
  };
}
