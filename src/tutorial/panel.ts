import type { SpotlightBox } from '../render/spotlight';
import { el } from '../ui/dom';
import { TUTORIAL_COPY as COPY } from '../ui/copy';
import { LESSONS, type LessonState } from './director';
import './panel.css';
import { panelBox } from './layout';
export { panelBox } from './layout';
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
  const glyph = el('div', 'tutorial-glyph');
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
  const content = el(
    'div',
    'tutorial-content',
    el('header', '', heading),
    ordinal,
    goal,
    glyph,
    el('div', 'tutorial-progress', meter, count),
    hint,
  );
  const body = el('div', 'tutorial-body', content);
  const footer = el('footer', '', button, menu);
  const card = el('section', 'tutorial-panel', body, footer);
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
  let targets: SpotlightBox[] = [];
  let frozenRoad = false;
  let objective = false;
  const visibleBoxes = (selector: string): SpotlightBox[] =>
    [...document.querySelectorAll(selector)]
      .map((node) => node.getBoundingClientRect())
      .filter((b) => b.width > 0 && b.height > 0);
  const fit = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const controls = visibleBoxes('.wa-steer, .wa-action, .wa-push, .wa-ease');
    const controlsTop = controls.length
      ? Math.min(...controls.map((b) => b.top))
      : height - (width < 600 ? 100 : 0);
    const hud = visibleBoxes('.hud-you, .hud-effort, .wr-road');
    const hudBottom = hud.length
      ? Math.max(...hud.map((b) => b.top + b.height))
      : width < 600
        ? 116
        : 180;
    const pips = visibleBoxes('.hud-pad');
    const initial = panelBox(
      width,
      height,
      [...targets, ...pips],
      controlsTop,
      hudBottom,
      frozenRoad,
      objective,
    );
    document.querySelector('#stage')?.setAttribute('data-tutorial', '');
    (document.querySelector('#stage') as HTMLElement | null)?.style.setProperty(
      '--tutorial-sheet-top',
      `${initial.top}px`,
    );
    const b = panelBox(
      width,
      height,
      [...hud, ...pips, ...visibleBoxes('.wr-radar, .wr-map'), ...targets],
      controlsTop,
      hudBottom,
      frozenRoad,
      objective,
    );
    card.style.left = `${b.left}px`;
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
      objective = state.phase === 'live' || state.phase === 'demo';
      card.classList.toggle('tutorial-objective', objective);
      footer.hidden = objective;
      heading.parentElement!.hidden = objective;
      ordinal.hidden = objective;
      meter.parentElement!.hidden = briefing;
      setHeld(briefing || state.phase === 'retry' || state.phase === 'done');
      const intro = words.cards[state.card];
      ordinal.textContent = COPY.lesson(LESSONS.indexOf(lesson) + 1, LESSONS.length);
      if (card.dataset['phase'] !== state.phase) body.scrollTop = 0;
      card.dataset['phase'] = state.phase;
      glyph.replaceChildren(
        ...(intro?.glyph ?? '')
          .split(/(\s+|[/·])/)
          .filter(Boolean)
          .map((token) =>
            /^(←|→|↑|↓|↔|A|D|W|S|SPACE|DRAG|PUSH|MATCH)$/.test(token)
              ? el('kbd', '', token)
              : document.createTextNode(token),
          ),
      );

      glyph.hidden = !briefing;
      spotlight.toggleAttribute('hidden', !briefing);
      heading.textContent =
        state.phase === 'nice' ? COPY.nice : state.phase === 'done' ? COPY.complete : COPY.title;
      goal.textContent = state.phase === 'done' ? COPY.more : briefing ? intro!.text : words.goal;
      if (state.phase === 'demo') goal.textContent = COPY.lessons['center-line'].watch;
      if (
        state.id === 'graduation' &&
        state.memory.finishPlace !== undefined &&
        (state.phase === 'nice' || state.phase === 'done')
      )
        goal.textContent = COPY.result(state.memory.finishPlace, state.memory.finishTime!);
      hint.textContent =
        state.phase === 'retry' ? ('retry' in words ? words.retry : COPY.retryHint) : words.hint;
      hint.hidden = objective || briefing || (state.phase === 'live' && !state.hint);
      if (state.phase === 'live' && state.memory.earned === 1 && lesson.id === 'matches')
        hint.textContent = `${COPY.earned} · ${words.hint}`;
      if (state.id === 'center-line' && (state.memory.warning ?? 0) > state.last) {
        if (objective) goal.textContent = COPY.lessons['center-line'].warning;
        else {
          hint.hidden = false;
          hint.textContent = COPY.lessons['center-line'].warning;
        }
      }
      meter.value = state.progress;
      meter.setAttribute('aria-label', words.goal);
      count.textContent = COPY.progress(state.progress);
      button.textContent =
        state.phase === 'live' ? COPY.skip : state.phase === 'retry' ? COPY.retry : COPY.start;
      button.disabled =
        objective || state.phase === 'demo' || state.phase === 'nice' || state.phase === 'done';
      const next =
        state.phase === 'done' ? '' : briefing ? lesson.cards[state.card]! : lesson.highlight;
      const selector =
        next === 'steer'
          ? '.wa-steer'
          : next === 'place'
            ? '.hud-place'
            : next === 'legs'
              ? '.hud-legs'
              : next === 'matches'
                ? '.hud-pips'
                : next === 'zone' || next === 'road'
                  ? '.wr-tick-pad, .wr-pad'
                  : '.hud-legs-label';
      targets = visibleBoxes(selector);
      const projected = next === 'road' ? road() : null;
      if (projected) targets.push(projected);
      if (objective) targets = [];
      frozenRoad = briefing && next === 'road';
      document.querySelector('#stage')?.toggleAttribute('data-training', state.id !== 'graduation');
      fit();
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
      document.querySelector('#stage')?.removeAttribute('data-tutorial');
      document.querySelector('#stage')?.removeAttribute('data-training');
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', fit);
    },
  };
}
