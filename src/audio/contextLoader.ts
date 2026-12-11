import { claimPlayback } from './session';
import type { Backend } from './engine';
import { TUNES, type Tune } from './tune';

let attempt = 0;
let pending: AudioContext | null = null;

/** Re-wake the context of an attempt still in flight; called on every tap. */
export function nudgeContext(): void {
  pending?.resume().catch(() => {});
}

/**
 * Build the Tone backend. Everything before the first `await` runs inside the
 * caller's user gesture: the AudioContext is created and nudged awake there,
 * because iOS will not unlock one created or resumed after an await.
 */
export async function loadToneBackend(tune: Tune = TUNES.a): Promise<Backend> {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error('Web Audio is not available');
  claimPlayback(navigator);
  const mine = ++attempt;
  const ctx = new Ctor({ latencyHint: 'interactive' });
  pending = ctx;
  ctx.resume().catch(() => {});
  const unlock = ctx.createBufferSource();
  unlock.buffer = ctx.createBuffer(1, 1, 22050);
  unlock.connect(ctx.destination);
  unlock.start(0);

  try {
    const [{ createToneBackend }, Tone] = await Promise.all([
      import('./toneBackend'),
      import('tone'),
    ]);
    if (mine !== attempt) throw new Error('superseded');
    return await createToneBackend(Tone, ctx, tune, () => mine === attempt);
  } catch (err) {
    ctx.close().catch(() => {});
    throw err;
  } finally {
    if (pending === ctx) pending = null;
  }
}
