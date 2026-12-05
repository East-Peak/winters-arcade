import { describe, expect, it } from 'vitest';
import { claimPlayback } from './session';

describe('the iOS audio session', () => {
  it('asks for playback, so the game is heard with the ringer switch on silent', () => {
    const nav = { audioSession: { type: 'auto' } };
    claimPlayback(nav);
    expect(nav.audioSession.type).toBe('playback');
  });

  it('does nothing where the browser has no audio session', () => {
    expect(() => claimPlayback({})).not.toThrow();
  });

  it('carries on when the browser refuses the type', () => {
    const nav = {
      audioSession: Object.defineProperty({}, 'type', {
        set() {
          throw new Error('refused');
        },
      }),
    };
    expect(() => claimPlayback(nav)).not.toThrow();
  });
});
