import { freezePresenter, type Presenter } from '../course';

/**
 * Dolce Vita Cycling, the club that puts on the Winters Road Race, with the ten partners of its
 * partner slide. The colors are the club site's own. Each name is a key of the podium atlas
 * (`render/podiumAtlas.ts` checks that every one of them has artwork).
 */
export const DOLCE_VITA: Presenter = freezePresenter({
  name: 'Dolce Vita Cycling',
  event: 'Winters Road Race',
  palette: {
    deep: '#00210f',
    forest: '#034424',
    green: '#036a3b',
    cream: '#f5f0e6',
    pink: '#ff96d3',
    lemon: '#fbdf12',
  },
  mark: 'lockup',
  credit: 'Presented by',
  partners: [
    'letrigo',
    'pink-puffin-bicycles',
    'one-wealth-advisors',
    'achieve-training-coaching',
    'reserve',
    'hummingbird-fuels',
    'cassette-fit-studio',
    'clubhouse-velo',
    'stromm-cycles',
    'redwood-cycle-house',
  ],
});
