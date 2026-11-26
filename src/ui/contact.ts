/**
 * Clear riding needed before the same kind of contact is news again, in race seconds.
 * A rider scraping along a hay-bale wall bounces off every few steps; that is one
 * contact, not fifty. A second or two of clean road is a new one.
 */
export const CONTACT_REARM_SECONDS = 1.5;

export interface ContactLatch {
  /** Call every step; true only when `inContact` starts a contact worth announcing. */
  step(inContact: boolean, now: number): boolean;
  reset(): void;
}

/**
 * Edge detection for the pop-ups. The race rules report what is true each step ("the
 * rider is in the bales"); how often to say so is a presentation choice, so it lives here
 * in the pop-up layer rather than in the rules. The sound goes with the pop-up.
 */
export function createContactLatch(rearm: number = CONTACT_REARM_SECONDS): ContactLatch {
  let lastContact = -Infinity;
  return {
    step(inContact, now) {
      if (!inContact) return false;
      const fresh = now - lastContact >= rearm;
      lastContact = now;
      return fresh;
    },
    reset() {
      lastContact = -Infinity;
    },
  };
}
