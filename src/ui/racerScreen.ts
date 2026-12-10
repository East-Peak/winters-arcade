import { createRacerPreview } from '../render/racerPreview';
import {
  chooseRacer,
  currentRacer,
  cycleRacer,
  RACER_ROWS,
  randomizeRacer,
} from '../render/playerAppearance';
import { el } from './dom';
import './racerScreen.css';

/** The title menu owns this screen; all input and preview resources leave with it. */
export function openRacerScreen(host: HTMLElement, onClose: () => void): () => void {
  let racer = currentRacer();
  let selected = 0;
  let closed = false;
  let rear = false;
  const heading = el('h2', '', 'RACER');
  heading.id = 'racer-heading';
  const canvas = el('canvas', 'racer-canvas');
  canvas.setAttribute('aria-label', 'Your racer on the bike');
  const status = el('p', 'racer-status');
  status.setAttribute('aria-live', 'polite');
  const button = (label: string, action: () => void): HTMLButtonElement => {
    const b = el('button', 'plate', label);
    b.type = 'button';
    b.addEventListener('click', action);
    return b;
  };
  const view = button('VIEW: FRONT', () => {
    rear = !rear;
    view.textContent = rear ? 'VIEW: REAR' : 'VIEW: FRONT';
    preview?.view(rear ? 'rear' : 'front');
  });
  view.dataset['action'] = 'view';
  const rows = RACER_ROWS.map((row, index) => {
    const value = el('span', 'racer-value');
    value.setAttribute('aria-live', 'polite');
    const change = (step: -1 | 1): void => {
      selected = index;
      racer = cycleRacer(racer, row.key, step);
      paint();
    };
    const previous = button('◀', () => change(-1));
    previous.setAttribute('aria-label', `Previous ${row.label}`);
    const next = button('▶', () => change(1));
    next.setAttribute('aria-label', `Next ${row.label}`);
    const node = el(
      'div',
      'racer-row',
      el('span', 'racer-label', row.label),
      previous,
      value,
      next,
    );
    node.dataset['row'] = row.key;
    node.tabIndex = 0;
    node.setAttribute('role', 'group');
    node.setAttribute('aria-label', row.label);
    node.addEventListener('focusin', () => {
      selected = index;
      mark();
    });
    return node;
  });
  const randomize = button('RANDOMIZE', () => {
    racer = randomizeRacer(crypto.getRandomValues(new Uint32Array(1))[0]!);
    paint();
  });
  randomize.dataset['action'] = 'randomize';
  const done = button('DONE', () => close());
  done.dataset['action'] = 'done';
  const panel = el(
    'section',
    'racer-panel',
    heading,
    el('div', 'racer-preview', canvas, view),
    el('p', 'racer-note', 'Winters: Dolce Vita Racing kit'),
    ...rows,
    el('div', 'racer-actions', randomize, done),
    status,
    el('p', 'racer-hint', '↑ ↓ ROW · ← → CHANGE · ENTER / ESC DONE'),
  );
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', heading.id);
  const layer = el('div', 'racer-screen', panel);
  const siblings = [...host.children] as HTMLElement[];
  const inert = siblings.map((n) => n.inert);
  siblings.forEach((n) => {
    n.inert = true;
  });
  host.append(layer);
  let preview: ReturnType<typeof createRacerPreview> | undefined;
  try {
    preview = createRacerPreview(canvas);
  } catch {
    status.textContent = 'Preview unavailable';
  }
  const observer = new MutationObserver(() => {
    if (!layer.isConnected) close(false);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  function close(save = true): void {
    if (closed) return;
    closed = true;
    if (save) chooseRacer(racer);
    observer.disconnect();
    preview?.dispose();
    layer.remove();
    siblings.forEach((n, i) => {
      n.inert = inert[i]!;
    });
    onClose();
  }
  const targets: HTMLElement[] = [...rows, randomize, done];
  function mark(): void {
    targets.forEach((n, i) => n.classList.toggle('racer-selected', selected === i));
  }
  randomize.addEventListener('focus', () => {
    selected = rows.length;
    mark();
  });
  done.addEventListener('focus', () => {
    selected = rows.length + 1;
    mark();
  });
  function paint(): void {
    rows.forEach((node, i) => {
      const row = RACER_ROWS[i]!;
      node.querySelector('.racer-value')!.textContent = row.options.find(
        (o) => o.value === racer[row.key],
      )!.label;
    });
    preview?.update(racer);
    const saved = chooseRacer(racer);
    status.textContent = [
      preview ? '' : 'Preview unavailable',
      saved ? '' : 'Saved for this visit only',
    ]
      .filter(Boolean)
      .join(' · ');
    mark();
  }
  layer.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Tab') {
      const focusable = [...panel.querySelectorAll<HTMLElement>('button,[tabindex="0"]')];
      const index = focusable.indexOf(document.activeElement as HTMLElement);
      focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length]?.focus();
      event.preventDefault();
      return;
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      selected = (selected + (event.key === 'ArrowUp' ? -1 : 1) + targets.length) % targets.length;
      targets[selected]!.focus();
      mark();
      event.preventDefault();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const row = RACER_ROWS[selected];
      if (row) {
        racer = cycleRacer(racer, row.key, event.key === 'ArrowLeft' ? -1 : 1);
        paint();
      }
      event.preventDefault();
    } else if (event.key === 'Escape' || event.key === 'Enter') {
      event.preventDefault();
      if (event.repeat) return;
      if (event.key === 'Enter' && document.activeElement === randomize) randomize.click();
      else if (event.key === 'Enter' && document.activeElement === view) view.click();
      else close();
    }
  });
  paint();
  rows[0]!.focus({ preventScroll: true });
  return close;
}
