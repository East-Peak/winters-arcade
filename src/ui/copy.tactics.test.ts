import { describe, expect, it } from 'vitest';
import { allyBlockPopup, tacticsText } from './copy';

describe('the words for the move', () => {
  it('names each state of the line in capitals, with the count for a chase', () => {
    expect(tacticsText({ kind: 'hesitating', working: 0 })).toBe('BUNCH HESITATING');
    expect(tacticsText({ kind: 'chase', working: 2 })).toBe('CHASE ON \u00b7 2');
    expect(tacticsText({ kind: 'blocking', working: 1 })).toBe('BLOCKING');
    expect(tacticsText({ kind: 'gone', working: 0 })).toBe('MOVE HAS GONE');
  });

  it('says one working rider without a count that reads as a crowd', () => {
    expect(tacticsText({ kind: 'chase', working: 1 })).toBe('CHASE ON \u00b7 1');
  });

  it('names the ally who blocks for the player', () => {
    expect(allyBlockPopup('Metronome')).toBe('Metronome is blocking for you');
  });
});
