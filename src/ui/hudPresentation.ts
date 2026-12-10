import { el } from './dom';

/** One row of matches (burning, ready, spent) and the stack count. */
export function createPips() {
  const pips = el('div', 'hud-pips');
  const stack = el('b', 'hud-stack');
  // The time-left bar sits under the pips and is as wide as the row; it always takes its height.
  const left = el('i', 'hud-boostleft');
  const cell = el('div', 'hud-pipcell', pips, left);
  cell.setAttribute('role', 'img');
  cell.title = 'Matches';
  return {
    cell,
    stack,
    /** Shows the bar at `percent` (a whole number; 0 hides it), blinking when `ending`. */
    setLeft(percent: number, ending: boolean): void {
      percent = Math.min(100, Math.max(0, percent));
      cell.style.setProperty('--match-left', String(percent / 100));
      left.style.transform = `scaleX(${percent / 100})`;
      left.classList.toggle('burning', percent > 0);
      left.classList.toggle('ending', percent > 0 && ending);
    },
    set(boosts: number, slots: number, burning: number): void {
      // Keep nodes stable: stacking lights only the new match, without replaying old strikes.
      while (pips.children.length < slots) pips.append(el('u', '', el('i', 'match-flame')));
      while (pips.children.length > slots) pips.lastElementChild?.remove();
      [...pips.children].forEach((match, i) => {
        const state = i < burning ? 'lit' : i < burning + boosts ? '' : 'spent';
        if (match.className !== state) match.className = state;
      });
      cell.setAttribute('aria-label', `Matches: ${boosts} ready, ${burning} burning`);
      stack.textContent = burning > 1 ? `×${burning}` : '';
    },
  };
}

/** One Legs readout: the label, the chase word, what the Legs are doing, and the bar. */
export function createLegs() {
  const fill = el('i');
  const state = el('span', 'hud-legs-state');
  const chase = el('span', 'hud-chase');
  chase.hidden = true;
  const bar = el('div', 'hud-bar', fill);
  const root = el(
    'div',
    'hud-legs',
    el('div', 'hud-legs-label', el('span', '', 'LEGS'), chase, state),
    bar,
  );
  return { root, fill, state, chase, bar };
}
