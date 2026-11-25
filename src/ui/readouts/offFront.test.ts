import { describe, expect, it } from 'vitest';
import { HOLD_MS, holdOffFront, type HeldOffFront } from './offFront';

const lead = { id: 'a', name: 'Ana', kit: 2, seconds: 3.4 };
const none: HeldOffFront = { shown: null, absentSince: null };

describe('holdOffFront', () => {
  it('shows as soon as the readout reports it', () => {
    expect(holdOffFront(none, lead, 0).shown).toEqual(lead);
  });

  it('stays hidden when nothing is reported', () => {
    const next = holdOffFront(none, null, 500);
    expect(next.shown).toBeNull();
    expect(next.absentSince).toBeNull();
  });

  it('keeps showing for a second after the gap drops, then hides', () => {
    let st = holdOffFront(none, lead, 0);
    st = holdOffFront(st, null, 100);
    expect(st.shown).toEqual(lead);
    st = holdOffFront(st, null, 100 + HOLD_MS - 1);
    expect(st.shown).toEqual(lead);
    st = holdOffFront(st, null, 100 + HOLD_MS);
    expect(st.shown).toBeNull();
    expect(st.absentSince).toBeNull();
  });

  it('a gap that flickers back over the threshold restarts the hold', () => {
    let st = holdOffFront(none, lead, 0);
    st = holdOffFront(st, null, 100);
    st = holdOffFront(st, { ...lead, seconds: 2.1 }, 600);
    expect(st.absentSince).toBeNull();
    st = holdOffFront(st, null, 700);
    st = holdOffFront(st, null, 700 + HOLD_MS - 1);
    expect(st.shown).not.toBeNull();
    expect(st.shown?.seconds).toBe(2.1);
  });

  it('follows a change of leader while shown', () => {
    const other = { id: 'b', name: 'Bo', kit: 3, seconds: 5 };
    expect(holdOffFront(holdOffFront(none, lead, 0), other, 10).shown).toEqual(other);
  });

  it('does not mutate its input', () => {
    const st = holdOffFront(none, lead, 0);
    const frozen = Object.freeze({ ...st });
    expect(() => holdOffFront(frozen, null, 5)).not.toThrow();
  });
});
