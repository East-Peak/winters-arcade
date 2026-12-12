import { extrudeZ, panel, slab, tube, type PropBuilder } from './propKit';
import { goldPerson, GOLD } from './goldPeople';
import { pixelText } from './rangeSigns';
import { HILL_TOWN_SIZES } from './hillTownSizes';
import type { PropSpec } from './propHarness';
const wood = 0x967044,
  dark = 0x4d3829,
  iron = 0x343b3c;
export function storeGoods(b: PropBuilder) {
  for (const [x, z] of [
    [-0.55, 0],
    [0.55, 0.25],
  ]) {
    b.cone([x!, 0, z!], 0.4, 0.45, 0.9, 8, wood);
    for (const y of [0.12, 0.72]) b.cone([x!, y, z!], 0.45, 0.45, 0.06, 8, iron);
  }
  slab(b, [-0.4, 0.9, -0.3], [0.4, 1.6, 0.4], 0xb68a57, true);
  for (const x of [-0.32, 0.32]) slab(b, [x - 0.04, 0.9, 0.41], [x + 0.04, 1.6, 0.45], dark, true);
}
function panning(b: PropBuilder, variant = 0) {
  slab(b, [-2.3, 0, -0.6], [2.3, 0.62, 0.6], wood, true);
  slab(b, [-2.15, 0.63, -0.45], [2.15, 0.65, 0.45], 0x408eae, true);
  for (const z of [-0.58, 0.5]) slab(b, [-2.35, 0.6, z], [2.35, 0.85, z + 0.08], dark, true);
  for (const x of [-1.6, -0.8, 0, 0.8, 1.6])
    slab(b, [x, 0.66, -0.44], [x + 0.06, 0.72, 0.44], wood, true);
  for (const x of [-1.6, 0, 1.6]) b.at([x, 0, 1.6], Math.PI, () => goldPerson(b, 'crouch'));
  // Broad board turns toward approaching riders on either side of the road.
  b.at([0, 0, -0.8], variant ? Math.PI / 2 : -Math.PI / 2, () => {
    for (const x of [-2.7, 2.7]) tube(b, [x, 0, 0], [x, 3.8, 0], 0.1, dark);
    slab(b, [-3, 2.55, -0.08], [3, 3.8, 0.08], dark, true);
    pixelText(b, 'PAN FOR GOLD', 0, 2.83, 0.08, 0xffdf57, 0.09);
  });
}
function cart(b: PropBuilder) {
  for (const x of [-0.65, 0.65]) slab(b, [x - 0.045, 0, -2.2], [x + 0.045, 0.13, 2.2], iron, true);
  for (const z of [-1.9, -0.95, 0, 0.95, 1.9])
    slab(b, [-1, 0, z - 0.1], [1, 0.08, z + 0.1], dark, true);
  for (const x of [-0.7, 0.7])
    for (const z of [-0.7, 0.7]) {
      tube(b, [x - 0.1, 0.42, z], [x + 0.1, 0.42, z], 0.32, iron);
    }
  slab(b, [-0.9, 0.55, -1.1], [0.9, 1.5, 1.1], wood, true);
  for (const x of [-0.6, 0, 0.6])
    for (const z of [-0.65, 0, 0.65]) b.cone([x, 1.5, z], 0.3, 0.1, 0.35, 5, GOLD);
}
function wagon(b: PropBuilder) {
  for (const x of [-1.05, 1.05])
    for (const z of [-1.3, 1.3]) {
      tube(b, [x - 0.08, 0.65, z], [x + 0.08, 0.65, z], 0.65, dark);
      tube(b, [x - 0.1, 0.65, z], [x + 0.1, 0.65, z], 0.43, wood);
    }
  slab(b, [-1, 0.9, -1.9], [1, 1.4, 1.9], wood, true);
  // Open canvas ends, faceted curved cover, dark hoops.
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 6,
      c = ((i + 1) * Math.PI) / 6;
    const x0 = Math.cos(a),
      y0 = 1.6 + Math.sin(a) * 1.35,
      x1 = Math.cos(c),
      y1 = 1.6 + Math.sin(c) * 1.35;
    b.quad([x0, y0, -1.8], [x1, y1, -1.8], [x1, y1, 1.8], [x0, y0, 1.8], 0xf1e2bc);
    for (const z of [-1.8, 0, 1.8]) tube(b, [x0, y0, z], [x1, y1, z], 0.035, dark);
  }
  for (const x of [-0.7, 0.7]) tube(b, [x, 1, 1.8], [x, 0.7, 3], 0.06, wood);
}
function mule(b: PropBuilder) {
  // Deliberately chunky pack animal: long ears, dark muzzle, short mane and four boots.
  slab(b, [-0.48, 0.85, -0.9], [0.48, 1.5, 0.9], 0x8b7d69, true);
  for (const x of [-0.34, 0.34])
    for (const z of [-0.65, 0.65]) {
      tube(b, [x, 0.1, z], [x, 1.1, z], 0.12, 0x8b7d69);
      slab(b, [x - 0.14, 0, z - 0.15], [x + 0.14, 0.18, z + 0.15], iron, true);
    }
  tube(b, [0, 1.25, 0.6], [0, 1.9, 1.05], 0.28, 0x8b7d69);
  slab(b, [-0.23, 1.62, 0.95], [0.23, 1.99, 1.55], 0x8b7d69, true);
  slab(b, [-0.24, 1.6, 1.35], [0.24, 1.87, 1.64], 0x403c36, true);
  for (const x of [-0.15, 0.15]) tube(b, [x, 1.95, 1.06], [x * 1.4, 2.5, 1], 0.075, 0x8b7d69);
  tube(b, [0, 1.35, -0.8], [0, 0.7, -1.2], 0.045, 0x403c36);
  slab(b, [-0.5, 1.5, -0.5], [0.5, 1.6, 0.5], 0xa6523f, true);
  for (const x of [-0.65, 0.38]) slab(b, [x, 0.85, -0.55], [x + 0.27, 1.5, 0.5], 0x725334, true);
  for (const x of [-1.4, 1.4]) tube(b, [x, 0, 2.2], [x, 1.3, 2.2], 0.1, wood);
  tube(b, [-1.5, 1.15, 2.2], [1.5, 1.15, 2.2], 0.1, wood);
  tube(b, [0, 1.7, 1.6], [0.6, 1.15, 2.2], 0.025, 0xc7ac78);
}
function mine(b: PropBuilder) {
  // A shallow hillside wedge wraps the timber opening, without cutting the terrain mesh.
  extrudeZ(
    b,
    [
      [-3.6, 0],
      [3.6, 0],
      [2.4, 3.5],
      [0, 4.4],
      [-2.4, 3.5],
    ],
    -2,
    0,
    0x87765a,
  );
  panel(b, 'front', -1.65, 1.65, 0, 2.65, 0.02, 0x27251f);
  for (const x of [-1.9, 1.9]) slab(b, [x - 0.22, 0, 0.04], [x + 0.22, 2.9, 0.5], dark, true);
  slab(b, [-2.2, 2.7, 0], [2.2, 3.1, 0.55], wood, true);
  for (const x of [-0.65, 0.65]) slab(b, [x - 0.04, 0, 0.1], [x + 0.04, 0.07, 2], iron, true);
  for (const z of [0.4, 1, 1.6]) slab(b, [-0.9, 0, z - 0.07], [0.9, 0.04, z + 0.07], wood, true);
}
const builders = {
  goldPanning: panning,
  goldOreCart: cart,
  goldWagon: wagon,
  goldMule: mule,
  goldMine: mine,
  goldProspector: (b: PropBuilder, variant = 0) => goldPerson(b, variant % 2 ? 'pick' : 'pan'),
};
export const goldRushProps: PropSpec[] = Object.entries(builders).map(([id, build]) => ({
  id,
  family: 'town',
  budget: id === 'goldPanning' ? 6500 : 2000,
  size: HILL_TOWN_SIZES[id]!,
  build,
}));
