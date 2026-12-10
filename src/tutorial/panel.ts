import { el } from '../ui/dom';
import { TUTORIAL_COPY as COPY } from '../ui/copy';
import { LESSONS, type LessonState } from './director';
import './panel.css';
export function panelBox(width: number, height: number) {
  const top = height <= 420 ? 48 : 106;
  return { width: Math.min(440, width - 24), top, maxHeight: Math.min(180, height - top - 100) };
}
export function createPanel(command: () => void, quit: () => void, active: () => boolean) {
  const heading = el('strong', '', COPY.title);
  const goal = el('p', 'tutorial-goal');
  const hint = el('p', 'tutorial-hint');
  const meter = document.createElement('progress');
  meter.max = 1;
  const count = el('span');
  const button = el('button', '', COPY.start);
  button.dataset['command'] = '';
  const menu = el('button', '', COPY.quit);
  const root = el(
    'section',
    'tutorial-panel',
    el('header', '', heading, el('small', '', COPY.draft)),
    goal,
    el('div', 'tutorial-progress', meter, count),
    hint,
    el('footer', '', button, menu),
  );
  root.setAttribute('aria-label', COPY.title);
  goal.setAttribute('aria-live', 'polite');
  const clear = () =>
    document
      .querySelectorAll('.tutorial-highlight')
      .forEach((e) => e.classList.remove('tutorial-highlight'));
  button.addEventListener('click', () => {
    if (active()) command();
  });
  menu.addEventListener('click', quit);
  const key = (e: KeyboardEvent) => {
    if (!root.isConnected || !active() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (
      e.target instanceof Element &&
      e.target.closest('input,textarea,select,button,a,[contenteditable]')
    )
      return;
    if (e.key === 'Enter' && !button.disabled) {
      e.preventDefault();
      command();
    }
  };
  const fit = () => {
    const b = panelBox(window.innerWidth, window.innerHeight);
    root.style.width = `${b.width}px`;
    root.style.top = `${b.top}px`;
    root.style.maxHeight = `${b.maxHeight}px`;
  };
  window.addEventListener('keydown', key);
  window.addEventListener('resize', fit);
  fit();
  let highlight = '';
  return {
    root,
    paint(state: LessonState) {
      const lesson = LESSONS.find((l) => l.id === state.id)!;
      const words = COPY.lessons[lesson.goal];
      heading.textContent =
        state.phase === 'nice' ? COPY.nice : state.phase === 'done' ? COPY.complete : COPY.title;
      goal.textContent = state.phase === 'done' ? COPY.more : words.goal;
      hint.textContent =
        state.phase === 'retry' ? ('retry' in words ? words.retry : COPY.retryHint) : words.hint;
      hint.hidden = state.phase === 'live' && !state.hint;
      meter.value = state.progress;
      meter.setAttribute('aria-label', words.goal);
      count.textContent = COPY.progress(state.progress);
      button.textContent =
        state.phase === 'live' ? COPY.skip : state.phase === 'retry' ? COPY.retry : COPY.start;
      button.disabled = state.phase === 'nice' || state.phase === 'done';
      const next = state.phase === 'done' ? '' : lesson.highlight;
      if (next !== highlight) {
        clear();
        highlight = next;
        const selector =
          next === 'place' ? '.hud-place' : next === 'legs' ? '.hud-legs' : '.hud-legs-label';
        if (next)
          document.querySelectorAll(selector).forEach((e) => e.classList.add('tutorial-highlight'));
      }
    },
    dispose() {
      clear();
      root.hidden = true;
      window.removeEventListener('keydown', key);
      window.removeEventListener('resize', fit);
    },
  };
}
