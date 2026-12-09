import { el } from './dom';

/** One row of boost pips (alight, in hand, empty) and the stack count. */
export function createPips() {
  const pips = el('div', 'hud-pips');
  const stack = el('b', 'hud-stack');
  // The time-left bar sits under the pips and is as wide as the row; it always takes its height.
  const left = el('i', 'hud-boostleft');
  const cell = el('div', 'hud-pipcell', pips, left);
  return {
    cell,
    stack,
    /** Shows the bar at `percent` (a whole number; 0 hides it), blinking when `ending`. */
    setLeft(percent: number, ending: boolean): void {
      left.style.transform = `scaleX(${percent / 100})`;
      left.classList.toggle('burning', percent > 0);
      left.classList.toggle('ending', percent > 0 && ending);
    },
    set(boosts: number, slots: number, burning: number): void {
      // Burning boosts sit at the head of the row, alight; then what is in hand; then empty slots.
      pips.replaceChildren(
        ...Array.from({ length: slots }, (_, i) =>
          el('u', i < burning ? 'lit' : i < burning + boosts ? '' : 'spent'),
        ),
      );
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
