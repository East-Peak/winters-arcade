import { expect, it } from 'vitest';
import { boostPopup } from './ui/copy';
import {
  MATCH_ACTION,
  MATCH_POPUP,
  DOUBLE_MATCH_POPUP,
  roadHeadlineValid,
} from '../scripts/lib/matchChecks.mjs';

it('checks the match action and both actual popup variants without accepting old boost copy', () => {
  expect(MATCH_ACTION).toBe('BURN A MATCH');
  for (const zone of [false, true]) {
    for (const count of [1, 2, 3]) expect(MATCH_POPUP.test(boostPopup(count, zone))).toBe(true);
    expect(DOUBLE_MATCH_POPUP.test(boostPopup(2, zone))).toBe(true);
    expect(DOUBLE_MATCH_POPUP.test(boostPopup(1, zone))).toBe(false);
  }
  expect(MATCH_POPUP.test('Boost!')).toBe(false);
});

it('keeps KOM/finish validation while recognizing the intended attack-zone override', () => {
  expect(roadHeadlineValid('ATTACK ZONE 30 m', 'KOM')).toBe(true);
  expect(roadHeadlineValid('BURN A MATCH LASTS 1.5x', 'KOM')).toBe(true);
  expect(roadHeadlineValid('KOM IN 400 m', 'KOM')).toBe(true);
  expect(roadHeadlineValid('FINISH IN 400 m', 'KOM')).toBe(false);
  expect(roadHeadlineValid('ATTACK ZONE nonsense', 'KOM')).toBe(false);
  expect(roadHeadlineValid('PRIME IN 100 m', 'FINISH')).toBe(true);
});
