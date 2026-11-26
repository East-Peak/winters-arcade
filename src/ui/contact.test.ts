import { describe, expect, it } from 'vitest';
import { CONTACT_REARM_SECONDS, createContactLatch } from './contact';

/** Feeds one step per 1/60 s: true while in contact. */
function run(latch: ReturnType<typeof createContactLatch>, pattern: readonly boolean[], t0 = 0) {
  return pattern.map((inContact, i) => latch.step(inContact, t0 + i / 60));
}

describe('a contact says its piece once', () => {
  it('fires on the first step of contact and not while it goes on', () => {
    const fired = run(createContactLatch(), [false, true, true, true, true]);
    expect(fired).toEqual([false, true, false, false, false]);
  });

  it('stays quiet through a bounce along a wall: brief gaps are the same contact', () => {
    const latch = createContactLatch();
    const pattern = Array.from({ length: 600 }, (_, i) => i % 7 !== 0);
    expect(run(latch, pattern).filter(Boolean)).toHaveLength(1);
  });

  it('re-arms only after a whole spell of clear riding', () => {
    const latch = createContactLatch();
    expect(latch.step(true, 0)).toBe(true);
    expect(latch.step(true, CONTACT_REARM_SECONDS - 0.01)).toBe(false);
    // The last contact was at REARM - 0.01: clear for less than REARM since is still the same one.
    expect(latch.step(true, 2 * CONTACT_REARM_SECONDS - 0.02)).toBe(false);
    expect(latch.step(true, 3 * CONTACT_REARM_SECONDS + 0.1)).toBe(true);
  });

  it('fires again for a fresh contact after clear riding', () => {
    const latch = createContactLatch();
    expect(latch.step(true, 0)).toBe(true);
    for (let t = 0.05; t < CONTACT_REARM_SECONDS + 0.5; t += 0.05) latch.step(false, t);
    expect(latch.step(true, CONTACT_REARM_SECONDS + 1)).toBe(true);
  });

  it('forgets everything on reset (a new race)', () => {
    const latch = createContactLatch();
    latch.step(true, 0);
    latch.reset();
    expect(latch.step(true, 0)).toBe(true);
  });
});
