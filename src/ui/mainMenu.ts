import { openRacerScreen } from './racerScreen';
import { uiSound, type UiSound } from '../seasonPicker/navigation';
import { createMenu, menuItems, reduceMenu, type MenuAction } from '../seasonPicker/menu';
import { sponsorRail } from './clubSponsors';
import { overlayOpen } from './overlay';
import { el } from './dom';
import { menuCopy } from './menuCopy.placeholder';
import './mainMenu.css';

/** Shares the title frame and footer, retaining the picker DOM and its session state. */
export function mountMainMenu(
  screen: HTMLElement,
  onOpen: (keyboard: boolean) => void,
  onSound?: (sound: UiSound) => void,
  onBack?: () => void,
  entry: 'menu' | 'picker' = 'menu',
  onView?: (view: 'menu' | 'picker') => void,
  onTutorial?: () => void,
  tutorialNew = true,
): void {
  let state = createMenu();
  if (entry === 'picker') state = { ...state, view: 'picker', selected: 1 };
  const card = screen.querySelector<HTMLElement>('.season-card')!;
  const pickerParts = [...card.children].filter((child) =>
    child.matches('.race-stage,.race-navigation,.race-ticks,.race-key-hint'),
  ) as HTMLElement[];
  const status = el('p', 'menu-status');
  status.setAttribute('aria-live', 'polite');
  const items = menuItems.map((item, index) => {
    const b = el(
      'button',
      'main-menu-item',
      el('span', 'menu-label', item.label),
      el(
        'span',
        'menu-copy',
        item.id === 'single-race' ? 'Pick any race on the calendar' : menuCopy[item.id],
      ),
    );
    if (item.id === 'tutorial' && tutorialNew)
      b.querySelector('.menu-label')!.append(el('span', 'menu-new', 'NEW'));
    b.type = 'button';
    b.dataset['menuId'] = item.id;
    if (!item.enabled) {
      b.setAttribute('aria-disabled', 'true');
      b.append(el('span', 'menu-soon', 'COMING SOON'));
    }
    b.addEventListener('focus', () => act({ type: 'highlight', index }));
    b.addEventListener('click', () => {
      act({ type: 'highlight', index });
      act({ type: 'select' });
    });
    return b;
  });
  const menu = el('nav', 'main-menu', el('h2', 'main-menu-heading', 'MAIN MENU'), ...items, status);
  menu.setAttribute('aria-label', 'Main menu');
  card.insertBefore(menu, card.querySelector('.race-stage'));
  card.append(sponsorRail());
  const back = el('button', 'race-menu', '◀ MENU');
  back.type = 'button';
  back.addEventListener('click', () => act({ type: 'back' }));
  card.querySelector('.race-navigation')!.prepend(back);
  function paint(): void {
    const showing = state.view !== 'picker';
    screen.classList.toggle('menu-visible', showing);
    menu.hidden = !showing;
    for (const part of pickerParts) part.hidden = showing;
    items.forEach((item, i) => item.setAttribute('aria-current', String(i === state.selected)));
    status.textContent = state.status;
    // RACER is an overlay on the menu; keep its title music/view underneath.
    onView?.(state.view === 'picker' ? 'picker' : 'menu');
  }
  function act(action: MenuAction, keyboard = false): void {
    const before = state.view;
    const selected = state.selected;
    state = reduceMenu(state, action);
    const sound =
      action.type === 'select'
        ? uiSound('confirm', state.view !== 'menu')
        : action.type === 'move'
          ? uiSound('move', selected !== state.selected)
          : action.type === 'back' && before === 'picker'
            ? uiSound('back', true)
            : null;
    if (sound) onSound?.(sound);
    if (state.view === 'tutorial') {
      state = reduceMenu(state, { type: 'back' });
      onTutorial?.();
    }
    if (action.type === 'back' && before === 'picker') onBack?.();
    paint();
    if (state.view !== before) {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if (state.view === 'racer') openRacerScreen(screen, () => act({ type: 'back' }));
      else if (state.view === 'picker') onOpen(keyboard);
      else items[state.selected]?.focus({ preventScroll: true });
    }
  }
  const onKey = (e: KeyboardEvent): void => {
    if (
      !screen.isConnected ||
      overlayOpen() ||
      screen.querySelector('[role="dialog"]') ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('input,select,textarea,[contenteditable="true"]')) return;
    if (state.view === 'picker') {
      if (e.key === 'Escape') {
        e.preventDefault();
        act({ type: 'back' });
      }
      return;
    }
    if (target?.closest('a,button,summary') && !target.closest('.main-menu')) return;
    const key = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'w', 's'].includes(key)) {
      e.preventDefault();
      act({ type: 'move', step: key === 'arrowup' || key === 'w' ? -1 : 1 });
      items[state.selected]?.focus({ preventScroll: true });
    } else if ((key === 'enter' || key === ' ') && !e.repeat) {
      e.preventDefault();
      act({ type: 'select' }, true);
    }
  };
  window.addEventListener('keydown', onKey);
  const observer = new MutationObserver(() => {
    if (screen.isConnected) return;
    window.removeEventListener('keydown', onKey);
    observer.disconnect();
  });
  queueMicrotask(() => {
    if (screen.isConnected) observer.observe(screen.parentNode!, { childList: true });
    else window.removeEventListener('keydown', onKey);
  });
  paint();
  if (entry === 'picker')
    queueMicrotask(() => {
      if (screen.isConnected) onOpen(true);
    });
}
