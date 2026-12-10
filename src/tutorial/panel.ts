import { isTouchDevice } from '../input/touch';
import type { SpotlightBox } from '../render/spotlight';
import { el } from '../ui/dom';
import { TUTORIAL_COPY as COPY } from '../ui/copy';
import { LESSONS, type LessonState } from './director';
import './panel.css';
import { briefingBox, panelBox, overlaps } from './layout';
export { panelBox } from './layout';
export function createPanel(
  command: () => void,
  quit: () => void,
  active: () => boolean,
  hold: (held: boolean) => void = () => undefined,
  road: (lesson: string) => SpotlightBox | null = () => null,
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
  let worldTarget: SpotlightBox | null = null;
  let lastState: LessonState | null = null;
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
    const stage = document.querySelector('#stage');
    stage?.setAttribute('data-tutorial', '');
    stage?.toggleAttribute('data-briefing', briefing);
    if (briefing) {
      const measure = (w: number) => {
        card.style.width = `${w}px`;
        card.style.maxHeight = 'none';
        return content.getBoundingClientRect().height + footer.getBoundingClientRect().height + 6;
      };
      let b = briefingBox(
        width,
        height,
        hudBottom,
        [...targets, ...(worldTarget ? [worldTarget] : [])],
        measure,
      );
      if (lastState?.id !== 'center-line' && b.maxHeight < measure(b.width)) {
        // A road cutout is optional on a small phone; the taught HUD is never optional.
        b = briefingBox(width, height, hudBottom, targets, measure);
      }
      if (
        lastState?.id !== 'center-line' &&
        worldTarget &&
        overlaps({ ...b, height: b.maxHeight }, worldTarget)
      )
        worldTarget = null;
      card.style.left = `${b.left}px`;
      card.style.top = `${b.top}px`;
      card.style.width = `${b.width}px`;
      card.style.maxHeight = `${b.maxHeight}px`;
      return;
    }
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
  const resize = () => {
    if (lastState) panel.paint(lastState);
    else fit();
  };
  window.addEventListener('resize', resize);
  fit();
  let highlight = '';
  const panel = {
    root,
    paint(state: LessonState) {
      lastState = state;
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
        ...(
          intro?.glyph[
            isTouchDevice(window) && !window.matchMedia?.('(pointer: fine)').matches
              ? 'touch'
              : 'keyboard'
          ] ?? ''
        )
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
      hint.hidden = briefing || (objective && !state.hint);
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
                : next === 'zone' || (next === 'road' && state.id !== 'center-line')
                  ? '.wr-tick-pad, .wr-pad'
                  : next === 'road'
                    ? ':not(*)'
                    : '.hud-legs-label';
      targets = visibleBoxes(selector);
      worldTarget = next === 'road' ? road(state.id) : null;
      if (worldTarget && state.id === 'center-line') {
        worldTarget = {
          left: worldTarget.left + worldTarget.width / 2 - 40,
          top: worldTarget.top + worldTarget.height / 2 - 32,
          width: 80,
          height: 64,
        };
      }
      if (objective) targets = [];
      frozenRoad = briefing && next === 'road';
      document.querySelector('#stage')?.toggleAttribute('data-training', state.id !== 'graduation');
      fit();
      if (briefing) {
        const holes: SpotlightBox[] = [...document.querySelectorAll(selector)]
          .map((node) => node.getBoundingClientRect())
          .filter((b) => b.width > 0 && b.height > 0);
        const world = worldTarget;
        const worldHole = world
          ? `<ellipse cx="${world.left + world.width / 2}" cy="${world.top + world.height / 2}" rx="${world.width / 2}" ry="${world.height / 2}" fill="black"/>`
          : '';
        spotlight.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
        spotlight.innerHTML = `<defs><mask id="tutorial-hole"><rect width="100%" height="100%" fill="white"/>${holes.map((b) => `<rect x="${b.left - 6}" y="${b.top - 6}" width="${b.width + 12}" height="${b.height + 12}" rx="6" fill="black"/>`).join('')}${worldHole}</mask></defs><rect width="100%" height="100%" fill="#080b18" fill-opacity=".78" mask="url(#tutorial-hole)"/>`;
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
      document.querySelector('#stage')?.removeAttribute('data-briefing');
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', resize);
    },
  };
  return panel;
}
