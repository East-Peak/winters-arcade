export const menuItems = [
  { id: 'tutorial', label: 'TUTORIAL', enabled: true },
  { id: 'single-race', label: 'SINGLE RACE', enabled: true },
  { id: 'racer', label: 'RACER', enabled: true },
  { id: 'campaign', label: 'CAMPAIGN', enabled: false },
  { id: 'cal-cup', label: 'CAL CUP', enabled: false },
  { id: 'season-ranking', label: 'SEASON RANKING', enabled: false },
  { id: 'bike-shop', label: 'BIKE SHOP', enabled: false },
] as const;
export interface MenuState {
  readonly view: 'menu' | 'picker' | 'racer' | 'tutorial';
  readonly selected: number;
  readonly status: string;
}
export type MenuAction =
  | { type: 'move'; step: -1 | 1 }
  | { type: 'highlight'; index: number }
  | { type: 'select' | 'back' };
export const createMenu = (): MenuState => ({ view: 'menu', selected: 0, status: '' });
export function reduceMenu(state: MenuState, action: MenuAction): MenuState {
  if (action.type === 'back') return { ...state, view: 'menu', status: '' };
  if (state.view !== 'menu') return state;
  switch (action.type) {
    case 'move':
      return {
        ...state,
        selected: (state.selected + action.step + menuItems.length) % menuItems.length,
        status: '',
      };
    case 'highlight':
      return Number.isInteger(action.index) && menuItems[action.index]
        ? { ...state, selected: action.index, status: '' }
        : state;
    case 'select':
      return menuItems[state.selected]?.enabled
        ? {
            ...state,
            view:
              menuItems[state.selected]?.id === 'tutorial'
                ? 'tutorial'
                : menuItems[state.selected]?.id === 'racer'
                  ? 'racer'
                  : 'picker',
            status: '',
          }
        : { ...state, status: 'Coming soon' };
  }
}
