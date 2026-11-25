import { describe, expect, it } from 'vitest';
import { HOLD_MS, holdKey, type Held } from './hold';

const empty: Held<string> = { shown: null, pending: null, since: 0 };

describe('holdKey', () => {
  it('shows the first value at once', () => {
    expect(holdKey(empty, 'a', 0).shown).toBe('a');
  });

  it('keeps the shown value until a different one has held for a full second', () => {
    let st = holdKey(empty, 'a', 0);
    st = holdKey(st, 'b', 100);
    expect(st.shown).toBe('a');
    st = holdKey(st, 'b', 100 + HOLD_MS - 1);
    expect(st.shown).toBe('a');
    st = holdKey(st, 'b', 100 + HOLD_MS);
    expect(st.shown).toBe('b');
    expect(st.pending).toBeNull();
  });

  it('a flicker back to the shown value cancels the change', () => {
    let st = holdKey(empty, 'a', 0);
    st = holdKey(st, 'b', 100);
    st = holdKey(st, 'a', 600);
    st = holdKey(st, 'b', 700);
    st = holdKey(st, 'b', 700 + HOLD_MS - 1);
    expect(st.shown).toBe('a');
  });

  it('a different challenger restarts the clock', () => {
    let st = holdKey(empty, 'a', 0);
    st = holdKey(st, 'b', 100);
    st = holdKey(st, 'c', 900);
    st = holdKey(st, 'c', 900 + HOLD_MS - 1);
    expect(st.shown).toBe('a');
    st = holdKey(st, 'c', 900 + HOLD_MS);
    expect(st.shown).toBe('c');
  });

  it('takes a custom hold time', () => {
    let st = holdKey(empty, 'a', 0, 500);
    st = holdKey(st, 'b', 100, 500);
    st = holdKey(st, 'b', 599, 500);
    expect(st.shown).toBe('a');
    st = holdKey(st, 'b', 600, 500);
    expect(st.shown).toBe('b');
  });
});
