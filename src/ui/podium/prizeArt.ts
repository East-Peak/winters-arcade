import { PODIUM_COPY } from '../copy';

/** The skin colors the game uses: none of them belongs in a picture of a sock. */
export const SKIN_TONES = ['#f2b98c', '#e6b188', '#f0b48a', '#d9a077'] as const;

const INK = '#1d1b22';
const PAPER = '#fff6dd';
const STROKE = `stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

/** One cycling sock seen from the side: ribbed cuff with two stripes, a leg, a heel cup and a toe cap. */
const SOCK_BODY =
  'M12 4 H38 V38 C38 44 42 46 48 46 H56 C63 46 66 52 66 58 C66 67 60 72 52 72 H22 C13 72 8 66 10 57 C11 51 12 46 12 38 Z';

let sockCount = 0;

function sock(transform: string): string {
  const id = `wp-sock-clip-${sockCount++}`;
  return `<g class="sock" transform="${transform}">
    <clipPath id="${id}"><path d="${SOCK_BODY}"/></clipPath>
    <path d="${SOCK_BODY}" fill="${PAPER}"/>
    <g clip-path="url(#${id})">
      <rect class="cuff" x="10" y="3" width="30" height="14" fill="#ffffff"/>
      <rect class="cuff-stripe" x="10" y="6" width="30" height="3.4" fill="#ff3d6e"/>
      <rect class="cuff-stripe" x="10" y="11.2" width="30" height="3.4" fill="#1fa6a0"/>
      <path d="M12 17 H38" fill="none" stroke="${INK}" stroke-width="1.6" opacity=".55"/>
      <rect class="heel" x="6" y="52" width="18" height="22" fill="#ff3d6e"/>
      <rect class="toe" x="52" y="44" width="16" height="30" fill="#ff3d6e"/>
      <rect x="6" y="64" width="64" height="10" fill="#1d1b22" opacity=".16"/>
      <path d="M28 24 V42" fill="none" stroke="${INK}" stroke-width="1.4" opacity=".28"/>
    </g>
    <path d="${SOCK_BODY}" fill="none" ${STROKE}/>
  </g>`;
}

function walnut(x: number, y: number, r: number, turn: number): string {
  return `<g class="nut" transform="translate(${x} ${y}) rotate(${turn})">
    <ellipse rx="${r}" ry="${r * 0.86}" fill="#a8723b" ${STROKE}/>
    <path d="M0 ${-r * 0.8} C${r * 0.35} ${-r * 0.3} ${r * 0.35} ${r * 0.3} 0 ${r * 0.8}" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M${-r * 0.55} ${-r * 0.2} q${r * 0.12} ${r * 0.2} 0 ${r * 0.4} M${r * 0.55} ${-r * 0.2} q${-r * 0.12} ${r * 0.2} 0 ${r * 0.4}" fill="none" stroke="#6b4421" stroke-width="2" stroke-linecap="round"/>
  </g>`;
}

const BURLAP = '#d6a867';

function bag(): string {
  return `<g class="bag">
    <path d="M40 30 C26 44 24 70 30 86 C34 94 46 96 70 96 C94 96 106 94 110 86 C116 70 114 44 100 30 Z" fill="${BURLAP}" ${STROKE}/>
    <path d="M34 78 C50 84 90 84 106 78" fill="none" stroke="${INK}" stroke-width="2" opacity=".3"/>
    <path d="M44 30 C40 20 46 8 58 6 L52 22 L70 18 L88 22 L82 6 C94 8 100 20 96 30 Z" fill="${BURLAP}" ${STROKE}/>
    <path d="M52 28 C62 33 78 33 88 28" fill="none" stroke="#b91f45" stroke-width="5" stroke-linecap="round"/>
    <rect x="42" y="48" width="56" height="24" rx="2" fill="${PAPER}" ${STROKE}/>
    <text x="70" y="65.5" text-anchor="middle" class="art-label">${PODIUM_COPY.walnutsLabel}</text>
  </g>`;
}

/**
 * The picture of a prize, as SVG markup: flat colors under a heavy ink outline, like the rest of
 * the game's flat parts. A pair of socks is two socks standing side by side; walnuts are a
 * burlap bag with the nuts out in front of it.
 */
export function prizeArtMarkup(kind: 'socks' | 'sock' | 'walnuts'): string {
  if (kind === 'socks') {
    return `<svg viewBox="0 0 160 84" role="img" aria-label="A pair of cycling socks" xmlns="http://www.w3.org/2000/svg">${sock('translate(8 6) rotate(-6 36 40)')}${sock('translate(84 8) rotate(5 36 40)')}</svg>`;
  }
  if (kind === 'sock') {
    return `<svg viewBox="0 0 80 84" role="img" aria-label="One cycling sock" xmlns="http://www.w3.org/2000/svg">${sock('translate(6 6) rotate(-4 36 40)')}</svg>`;
  }
  return `<svg viewBox="0 0 160 104" role="img" aria-label="A bag of walnuts" xmlns="http://www.w3.org/2000/svg"><g transform="translate(10 0)">${bag()}</g>${walnut(18, 90, 13, -20)}${walnut(146, 92, 12, 25)}${walnut(130, 98, 9, 70)}</svg>`;
}
