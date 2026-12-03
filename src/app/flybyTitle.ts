import { COPY } from '../ui/copy';

/**
 * The title screen as the flyby wears it (?flyby only): a lower-third, with the scene showing
 * through. The page's own title DOM and handlers are untouched, so the keyboard and touch pick
 * work exactly as on the normal title; this adds a HOW TO PLAY button that opens the existing
 * how-to list as a panel (closed by default; the same button or Esc closes it) and marks the
 * stage so the layout CSS applies.
 */
export function installFlybyTitle(stage: HTMLElement): void {
  stage.classList.add('flyby-title');

  const decorate = (card: Element): void => {
    if (card.querySelector('.howto-toggle')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn howto-toggle';
    button.textContent = COPY.howToPlay;
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => {
      const open = card.classList.toggle('howto-open');
      button.setAttribute('aria-expanded', String(open));
    });
    const choices = card.querySelector('.choices');
    if (choices) choices.after(button);
    else card.append(button);
  };

  const scan = (root: ParentNode): void => {
    root.querySelectorAll('.title-card').forEach(decorate);
  };
  scan(stage);
  new MutationObserver((records) => {
    for (const record of records) {
      record.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (node.classList.contains('title-card')) decorate(node);
        else scan(node);
      });
    }
  }).observe(stage, { childList: true, subtree: true });

  // Registered before the page's own key handlers, and it does not stop the key: Esc still
  // does whatever it did, and also closes the panel.
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return;
      stage.querySelectorAll('.title-card.howto-open').forEach((card) => {
        card.classList.remove('howto-open');
        card.querySelector('.howto-toggle')?.setAttribute('aria-expanded', 'false');
      });
    },
    true,
  );
}
