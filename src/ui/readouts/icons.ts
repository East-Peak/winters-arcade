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

/** Open matchbook: paper cover, striker, three red-headed matches. */
export function matchbookIcon(): SVGSVGElement {
  return svg(
    'svg',
    { viewBox: '0 0 16 16', class: 'wr-glyph wr-matchbook' },
    svg('rect', { x: 1, y: 1, width: 14, height: 14, rx: 1, fill: '#fff6dd', stroke: '#1d1b22' }),
    ...[4, 8, 12].flatMap((x) => [
      svg('path', { d: `M${x - 1} 12l2-8`, stroke: '#ac804e', 'stroke-width': 1.5 }),
      svg('circle', { cx: x + 1, cy: 4, r: 1.6, fill: '#d8432e' }),
    ]),
    svg('rect', { x: 1, y: 12, width: 14, height: 3, fill: '#3a3742' }),
  );
}
