import { touchLayout, type Region } from '../input/touchLayout';
import { COPY } from './copy';
import { el } from './dom';

const words = COPY.howToCard;
const keys = words.keys;
const cap = (key: string, cls = '') => el('kbd', cls, key);
function pair(letter: string, arrow: string, label: string, cls: string) {
  return el(
    'div',
    `howto-key-pair ${cls}`,
    el('span', 'howto-key-label', label),
    el('div', 'howto-caps', cap(letter, 'howto-primary'), cap(arrow, 'howto-twin')),
  );
}
export function keyboardControls(): HTMLElement {
  const cluster = el(
    'div',
    'howto-key-cluster',
    pair(keys.push, keys.up, words.push, 'howto-push'),
    pair(keys.left, keys.leftArrow, words.steer, 'howto-left'),
    pair(keys.ease, keys.down, words.ease, 'howto-ease'),
    pair(keys.right, keys.rightArrow, words.steer, 'howto-right'),
  );
  const rows = el('dl', 'howto-key-rows');
  for (const [label, bindings] of [
    [words.lookBack, [keys.shift, keys.look]],
    [words.sound, [keys.sound]],
    [words.pause, [keys.escape, keys.pause]],
  ] as const) {
    rows.append(
      el('dt', '', label),
      el(
        'dd',
        '',
        ...bindings.map((k) => cap(k)),
        ...(label === words.lookBack ? [el('span', '', words.hold)] : []),
      ),
    );
  }
  return el(
    'div',
    'howto-keyboard',
    el('span', 'howto-hold', words.hold),
    cluster,
    el('div', 'howto-space', cap(keys.space), el('span', '', `${words.press} · ${words.boost}`)),
    rows,
  );
}

/** Draw the current stage geometry, then keep the labels outside its scale. */
export function touchControls(insets: {
  top: number;
  right: number;
  bottom: number;
  left: number;
}): HTMLElement {
  const params = new URLSearchParams(location.search);
  const stage = document.querySelector('#stage')?.getBoundingClientRect();
  const width = stage?.width || window.innerWidth;
  const height = stage?.height || window.innerHeight;
  const layout = touchLayout(
    width,
    height,
    insets,
    params.get('hand') === 'left' ? 'left' : 'right',
  );
  const buttons = params.get('steer') === 'buttons';
  const screen = el('div', 'howto-mini-screen');
  screen.setAttribute('role', 'img');
  screen.setAttribute('aria-label', words.diagrams.touch);
  screen.style.aspectRatio = `${width} / ${height}`;
  const labels: Record<Region, string> = {
    steer: buttons ? words.holdSteer : words.dragSteer,
    push: words.holdPush,
    ease: words.holdEase,
    action: words.tapBoost,
  };
  screen.setAttribute('aria-description', Object.values(labels).join('; '));
  const steeringMark = buttons ? '← →' : '↔';
  for (const region of ['steer', 'push', 'ease', 'action'] as const) {
    const rect = layout[region];
    const node = el(
      'div',
      `howto-region howto-region-${region}`,
      region === 'steer' ? steeringMark : '',
    );
    node.dataset['region'] = region;
    node.setAttribute('aria-label', labels[region]);
    Object.assign(node.style, {
      left: `${(rect.l / width) * 100}%`,
      top: `${(rect.t / height) * 100}%`,
      width: `${((rect.r - rect.l) / width) * 100}%`,
      height: `${((rect.b - rect.t) / height) * 100}%`,
    });
    screen.append(node);
  }
  screen.append(
    el('span', 'howto-mini-sound', words.sound),
    el('span', 'howto-mini-pause', words.pause),
  );
  return el(
    'div',
    'howto-touch',
    screen,
    el(
      'div',
      'howto-touch-labels',
      ...(['steer', 'push', 'ease', 'action'] as const).map((region) =>
        el('span', `howto-label-${region}`, labels[region]),
      ),
    ),
  );
}
