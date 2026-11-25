import { svg } from './svg';

/** Bottle glyph for the feed hand-up. */
export function bottleIcon(): SVGSVGElement {
  return svg(
    'svg',
    { viewBox: '0 0 16 16', class: 'wr-glyph' },
    svg('rect', {
      x: 6,
      y: 1,
      width: 4,
      height: 3,
      fill: '#f7c81e',
      stroke: '#1d1b22',
      'stroke-width': 1.5,
    }),
    svg('rect', {
      x: 4,
      y: 4,
      width: 8,
      height: 11,
      fill: '#2f6fb5',
      stroke: '#1d1b22',
      'stroke-width': 1.5,
    }),
    svg('rect', { x: 6, y: 7, width: 4, height: 3, fill: '#fff6dd' }),
  );
}

/** Polka-dot flag for the KOM: red dots on white. */
export function komIcon(): SVGSVGElement {
  const dot = (cx: number, cy: number): SVGElement =>
    svg('circle', { cx, cy, r: 1.7, fill: '#d8432e' });
  return svg(
    'svg',
    { viewBox: '0 0 16 16', class: 'wr-glyph' },
    svg('rect', { x: 2, y: 1, width: 1.8, height: 15, fill: '#1d1b22' }),
    svg('rect', {
      x: 3.8,
      y: 2,
      width: 11,
      height: 8,
      fill: '#ffffff',
      stroke: '#1d1b22',
      'stroke-width': 1.5,
    }),
    dot(7, 4.8),
    dot(11.6, 4.8),
    dot(9.3, 8),
  );
}

/** Checkered flag for the finish. */
export function finishIcon(): SVGSVGElement {
  const cells: SVGElement[] = [];
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 4; col++)
      cells.push(
        svg('rect', {
          x: 3.8 + col * 2.75,
          y: 2 + row * 2.75,
          width: 2.75,
          height: 2.75,
          fill: (row + col) % 2 === 0 ? '#1d1b22' : '#ffffff',
        }),
      );
  return svg(
    'svg',
    { viewBox: '0 0 16 16', class: 'wr-glyph' },
    svg('rect', { x: 2, y: 1, width: 1.8, height: 15, fill: '#1d1b22' }),
    ...cells,
    svg('rect', {
      x: 3.8,
      y: 2,
      width: 11,
      height: 8.25,
      fill: 'none',
      stroke: '#1d1b22',
      'stroke-width': 1.2,
    }),
  );
}

/** The moto: a small black-and-white striped block. */
export function motoIcon(): SVGSVGElement {
  const stripes: SVGElement[] = [];
  for (let i = 0; i < 4; i++)
    stripes.push(
      svg('rect', { x: i * 4, y: 0, width: 4, height: 8, fill: i % 2 ? '#ffffff' : '#1d1b22' }),
    );
  return svg(
    'svg',
    { viewBox: '0 0 16 8', class: 'wr-moto-body', preserveAspectRatio: 'none' },
    ...stripes,
    svg('rect', {
      x: 0.5,
      y: 0.5,
      width: 15,
      height: 7,
      fill: 'none',
      stroke: '#1d1b22',
      'stroke-width': 1,
    }),
  );
}

const flame =
  'M8 1c1 3 4 4.5 4 8.2A4 4 0 0 1 8 14a4 4 0 0 1-4-4.8c0-1.6.8-2.6 1.6-3.4.2 1.2.7 1.8 1.4 2C7 5.8 7 3.4 8 1z';

/** Effort icons: all three are built once and CSS shows the one the row's data-effort names. */
export function effortIcons(): SVGSVGElement[] {
  const base = { viewBox: '0 0 16 16' };
  const cruising = svg(
    'svg',
    { ...base, class: 'wr-ico wr-ico-cruising' },
    svg('rect', {
      x: 2,
      y: 6,
      width: 12,
      height: 4,
      fill: '#fff6dd',
      stroke: '#1d1b22',
      'stroke-width': 1.5,
    }),
  );
  const chevron = (y: number): SVGElement =>
    svg('polyline', {
      points: `3,${y + 5} 8,${y} 13,${y + 5}`,
      fill: 'none',
      stroke: '#f7c81e',
      'stroke-width': 2.6,
      'stroke-linejoin': 'miter',
    });
  const working = svg('svg', { ...base, class: 'wr-ico wr-ico-working' }, chevron(2), chevron(8));
  const rivet = svg(
    'svg',
    { ...base, class: 'wr-ico wr-ico-rivet' },
    svg('path', {
      d: flame,
      fill: '#ff3d6e',
      stroke: '#1d1b22',
      'stroke-width': 1.4,
      'stroke-linejoin': 'round',
    }),
  );
  return [cruising, working, rivet];
}
