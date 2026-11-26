import { describe, expect, it } from 'vitest';
import { buttonAction } from './buttonAction';

describe('what the one button says', () => {
  it('argues while the ref has you, boosts when it can, otherwise nothing', () => {
    expect(buttonAction('racing', true, 'attack')).toBe('argue');
    expect(buttonAction('racing', false, 'attack')).toBe('attack');
    expect(buttonAction('racing', false, 'none')).toBe('none');
  });

  it('says nothing once the player’s race is over: Space does nothing then', () => {
    expect(buttonAction('over', true, 'attack')).toBe('none');
    expect(buttonAction('over', false, 'attack')).toBe('none');
  });
});
