import { courseDefinition, pieces, type CourseId } from '../track';
import { TUNING } from '../sim/tuning';
import { COPY } from './copy';
import { el } from './dom';
import { createLegs, createPips } from './hudPresentation';
import { bottleIcon, komIcon, matchbookIcon } from './readouts/icons';

const words = COPY.howToCard;
const dot = () => el('i', 'howto-rider');
const chevrons = () => el('i', 'howto-chevrons');
function row(
  kind: 'legs' | 'draft' | 'boost' | 'rewards' | 'yellow',
  picture: HTMLElement,
  ...labels: string[]
): HTMLElement {
  picture.classList.add('howto-picture');
  picture.setAttribute('role', 'img');
  picture.setAttribute('aria-label', `${labels.join('; ')}: ${words.diagrams[kind]}`);
  return el(
    'li',
    `howto-lesson howto-${kind}`,
    picture,
    el('div', 'howto-labels', ...labels.map((label, i) => el(i ? 'span' : 'strong', '', label))),
  );
}

/** Static samples share the HUD's presentation, without its live state or timers. */
export function raceCraft(course?: CourseId): HTMLElement {
  const legs = el('div', 'howto-legs-pair');
  for (const [label, state, percent] of [
    [words.push, 'pushing', 28],
    [words.recover, 'easing', 85],
  ] as const) {
    const sample = createLegs();
    sample.root.querySelector('.hud-legs-label')!.remove();
    sample.bar.classList.add(state);
    sample.fill.style.width = `${percent}%`;
    legs.append(el('div', '', el('span', '', label), sample.root));
  }
  const inventory = createPips();
  inventory.set(0, TUNING.effort.maxMatches, TUNING.effort.maxStack);
  const boost = el('div', '', el('div', 'howto-inventory', inventory.cell, inventory.stack));
  const has = (kind: 'pad' | 'feed' | 'prime' | 'kom' | 'cup') =>
    course !== undefined && pieces(courseDefinition(course), kind).length > 0;
  if (has('pad'))
    boost.append(
      el(
        'div',
        'howto-pad howto-road',
        chevrons(),
        el('span', '', words.padGain),
        el('i', 'hud-boostleft burning'),
      ),
    );
  boost.setAttribute('aria-description', has('pad') ? words.diagrams.pad : words.diagrams.boost);
  const rewards = el('div', 'howto-reward-icons');
  const rewardLabels: string[] = [];
  if (has('feed')) {
    rewards.append(bottleIcon());
    rewardLabels.push(words.feed);
  }
  if (has('prime')) {
    rewards.append(el('span', 'wr-prime', el('b', 'wr-prime-tag')));
    rewardLabels.push(words.primes);
  }
  if (has('kom')) {
    rewards.append(komIcon());
    rewardLabels.push(words.kom);
  }
  if (has('cup')) {
    rewards.append(matchbookIcon());
    rewardLabels.push('Matchbooks');
  }
  rewards.append(el('span', 'howto-feed-arrow', '→'), el('div', 'hud-pips', el('u')));
  const lessons = [
    row('legs', legs, words.legs, `${words.push} / ${words.recover}`),
    row('draft', el('div', 'howto-road', dot(), chevrons(), dot()), words.draft, words.saveLegs),
    row('boost', boost, words.boost, words.stack),
    ...(rewardLabels.length ? [row('rewards', rewards, ...rewardLabels)] : []),
    row(
      'yellow',
      el('div', 'howto-road', el('i', 'howto-yellow-line'), dot(), el('i', 'howto-beacon')),
      words.yellowLine,
      words.refWatching,
    ),
  ];
  return el(
    'section',
    'howto-craft',
    el('h3', '', words.raceCraft),
    el('ul', 'howto-lessons', ...lessons),
  );
}
