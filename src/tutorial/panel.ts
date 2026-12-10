import type { SpotlightBox } from '../render/spotlight';
import { el } from '../ui/dom';
import { TUTORIAL_COPY as COPY } from '../ui/copy';
import { LESSONS, type LessonState } from './director';
import './panel.css';
export function panelBox(width: number, height: number) {
  const top = height <= 420 ? 48 : 106;
  return { width: Math.min(440, width - 24), top, maxHeight: Math.min(180, height - top - 100) };
}
export function createPanel(
  command: () => void,
  quit: () => void,
  active: () => boolean,
  hold: (held: boolean) => void = () => undefined,
  road: () => SpotlightBox | null = () => null,
) {
  let briefing = false;
  let held = false;
  const setHeld = (next: boolean) => {
    if (held !== next) {
      held = next;
      hold(next);
    }
  };
  const heading = el('strong', '', COPY.title);
  const ordinal = el('small');
  const glyph = el('kbd', 'tutorial-glyph');
  const acknowledge = el('small', '', COPY.acknowledge);
  const spotlight = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  spotlight.classList.add('tutorial-spotlight');
  spotlight.setAttribute('aria-hidden', 'true');
  const goal = el('p', 'tutorial-goal');
  const hint = el('p', 'tutorial-hint');
  const meter = document.createElement('progress');
  meter.max = 1;
  const count = el('span');
  const button = el('button', '', COPY.start);
  button.dataset['command'] = '';
  const menu = el('button', '', COPY.quit);
  const card = el(
    'section',
    'tutorial-panel',
    el('header', '', heading, el('small', '', COPY.draft)),
    ordinal,
    goal,
    glyph,
    acknowledge,
    el('div', 'tutorial-progress', meter, count),
    hint,
    el('footer', '', button, menu),
  );
  const root = el('div', 'tutorial-layer', card);
  root.prepend(spotlight);
  card.setAttribute('aria-label', COPY.title);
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
    if (!root.isConnected || !active() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (briefing && e.target === button && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) command();
      return;
    }
    if (e.repeat) return;
    if (
      e.target instanceof Element &&
      e.target.closest('input,textarea,select,button,a,[contenteditable]')
    )
      return;
    if ((e.key === 'Enter' || (briefing && e.key === ' ')) && !button.disabled) {
      e.preventDefault();
      e.stopImmediatePropagation();
      command();
    }
  };
  const fit = () => {
    const b = panelBox(window.innerWidth, window.innerHeight);
    card.style.width = `${b.width}px`;
    card.style.top = `${b.top}px`;
    card.style.maxHeight = `${b.maxHeight}px`;
  };
  window.addEventListener('keydown', key, true);
  window.addEventListener('resize', fit);
  fit();
  let highlight = '';
  return {
    root,
    paint(state: LessonState) {
      const lesson = LESSONS.find((l) => l.id === state.id)!;
      const words = COPY.lessons[lesson.goal];
      if (briefing && state.phase !== 'card' && document.activeElement === button) button.blur();
      briefing = state.phase === 'card';
      setHeld(briefing || state.phase === 'retry' || state.phase === 'done');
      const intro = words.cards[state.card];
      ordinal.textContent = COPY.lesson(LESSONS.indexOf(lesson) + 1, LESSONS.length);
      glyph.textContent = intro?.glyph ?? '';
      glyph.hidden = !briefing;
      acknowledge.hidden = !briefing;
      spotlight.toggleAttribute('hidden', !briefing);
      heading.textContent =
        state.phase === 'nice' ? COPY.nice : state.phase === 'done' ? COPY.complete : COPY.title;
      goal.textContent = state.phase === 'done' ? COPY.more : briefing ? intro!.text : words.goal;
      hint.textContent =
        state.phase === 'retry' ? ('retry' in words ? words.retry : COPY.retryHint) : words.hint;
      hint.hidden = briefing || (state.phase === 'live' && !state.hint);
      if (state.phase === 'live' && state.memory.earned === 1 && lesson.id === 'matches')
        hint.textContent = `${COPY.earned} · ${words.hint}`;
      meter.value = state.progress;
      meter.setAttribute('aria-label', words.goal);
      count.textContent = COPY.progress(state.progress);
      button.textContent =
        state.phase === 'live' ? COPY.skip : state.phase === 'retry' ? COPY.retry : COPY.start;
      button.disabled = state.phase === 'nice' || state.phase === 'done';
      const next =
        state.phase === 'done' ? '' : briefing ? lesson.cards[state.card]! : lesson.highlight;
      const selector =
        next === 'steer'
          ? '.wa-steer, .tutorial-glyph'
          : next === 'place'
            ? '.hud-place'
            : next === 'legs'
              ? '.hud-legs'
              : next === 'matches'
                ? '.hud-pips'
                : next === 'zone' || next === 'road'
                  ? '.wr-tick-pad, .wr-pad'
                  : '.hud-legs-label';
      if (briefing) {
        const holes: SpotlightBox[] = [...document.querySelectorAll(selector)]
          .map((node) => node.getBoundingClientRect())
          .filter((b) => b.width > 0 && b.height > 0);
        const world = next === 'road' ? road() : null;
        if (world) holes.push(world);
        spotlight.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
        spotlight.innerHTML = `<defs><mask id="tutorial-hole"><rect width="100%" height="100%" fill="white"/>${holes.map((b) => `<rect x="${b.left - 6}" y="${b.top - 6}" width="${b.width + 12}" height="${b.height + 12}" rx="6" fill="black"/>`).join('')}</mask></defs><rect width="100%" height="100%" fill="#080b18" fill-opacity=".78" mask="url(#tutorial-hole)"/>`;
      }
      if (next !== highlight) {
        clear();
        highlight = next;
        if (next)
          document.querySelectorAll(selector).forEach((e) => e.classList.add('tutorial-highlight'));
      }
    },
    dispose() {
      setHeld(false);
      clear();
      root.hidden = true;
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', fit);
    },
  };
}
