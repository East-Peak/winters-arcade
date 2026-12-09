// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createPips } from './hudPresentation';
import { COPY, boostText, POPUPS } from './copy';
import { raceCraft } from './howToIllustrations';

describe('match presentation', () => {
  it('names the action and explains matchbooks without old pickup language', () => {
    expect(COPY.howToCard.boost).toBe('Burn a match');
    for (const course of ['slice', 'winters', 'berkeley', 'pescadero'] as const) {
      for (const touch of [false, true]) {
        expect(boostText(course, touch)).toContain('match');
        expect(boostText(course, touch)).not.toMatch(/boost|cups|espresso/i);
      }
    }
    expect(POPUPS.pickup).toBe('Matchbook · +1 match');
  });
  it('keeps existing burning nodes alive when another match lights or stock changes', () => {
    const row = createPips();
    row.set(3, 5, 0);
    const nodes = [...row.cell.querySelectorAll('u')];
    row.set(2, 5, 1);
    expect(row.cell.querySelector('u')).toBe(nodes[0]);
    expect(nodes[0]?.className).toBe('lit');
    row.set(1, 5, 2);
    expect(row.cell.querySelectorAll('u')[1]).toBe(nodes[1]);
    expect(row.cell.querySelectorAll('.lit')).toHaveLength(2);
    row.set(0, 5, 3);
    expect(row.cell.querySelectorAll('.lit')).toHaveLength(3);
    expect(row.cell.querySelectorAll('.spent')).toHaveLength(2);
    row.setLeft(40, false);
    expect(row.cell.style.getPropertyValue('--match-left')).toBe('0.4');
    expect(row.cell.getAttribute('aria-label')).toBe('Matches: 0 ready, 3 burning');
    row.set(0, 5, 0);
    expect(row.cell.querySelectorAll('.spent')).toHaveLength(5);
    row.set(1, 5, 0);
    expect(row.cell.querySelector('u')?.className).toBe('');
  });
  it('maps stacks to separate flames and clamps timer presentation', () => {
    const row = createPips();
    for (const n of [1, 2, 3]) {
      row.set(3 - n, 5, n);
      expect(row.cell.querySelectorAll('.lit .match-flame')).toHaveLength(n);
      expect(row.cell.querySelectorAll('.spent')).toHaveLength(2);
    }
    row.setLeft(-20, true);
    expect(row.cell.style.getPropertyValue('--match-left')).toBe('0');
    row.setLeft(120, false);
    expect(row.cell.style.getPropertyValue('--match-left')).toBe('1');
  });
  it('shows a matchbook reward on courses with road pickups', () => {
    expect(raceCraft('winters').querySelectorAll('.wr-matchbook')).toHaveLength(1);
  });
});
