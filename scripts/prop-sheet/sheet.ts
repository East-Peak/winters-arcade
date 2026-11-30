// Dev-only contact sheet for the prop library. Not part of the game bundle.
// Query: view=all | family:<name> | item:<id>, res=pixel|clean, labels=1, az=<degrees>, el=<degrees>
import {
  Box3,
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { PALETTE } from '../../src/render/palette';
import { PROP_LIBRARY, PropBuilder, type PropSpec } from '../../src/render/props/index';
import { SHIRTS } from '../../src/render/props/propPalette';
import { spectator } from '../../src/render/props/spectators';
import {
  bestRowWidth,
  packRows,
  ROAD_GAP,
  ROAD_WIDTH,
  type Footprint,
  type Layout,
} from '../../src/render/props/sheetLayout';

const query = new URLSearchParams(location.search);
const view = query.get('view') ?? 'all';
const pixel = query.get('res') === 'pixel';
const labels = query.get('labels') === '1';
const az = ((Number(query.get('az') ?? 28) * Math.PI) / 180) as number;
const el = ((Number(query.get('el') ?? 30) * Math.PI) / 180) as number;

const W = innerWidth;
const H = innerHeight;
const renderer = new WebGLRenderer({ antialias: !pixel });
renderer.setPixelRatio(1);
// The pixelated sheet renders at 540 lines and is scaled up unfiltered, as a small-screen console would.
const [bufW, bufH] = pixel ? [Math.round((540 * W) / H), 540] : [W, H];
renderer.setSize(bufW, bufH, false);
renderer.domElement.style.width = `${W}px`;
renderer.domElement.style.height = `${H}px`;
if (pixel) renderer.domElement.className = 'pixel';
document.body.appendChild(renderer.domElement);

const scene = new Scene();
scene.background = new Color(PALETTE.skyHorizon);
// The game's lights.
scene.add(new HemisphereLight(0xfff4d6, 0xa67c3c, 1.5));
const sun = new DirectionalLight(PALETTE.sun, 2.1);
sun.position.set(0.45, 1, 0.35);
scene.add(sun);

const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
const flat = (hex: number): MeshLambertMaterial => new MeshLambertMaterial({ color: hex });

interface Entry {
  id: string;
  family: string;
  geometry: BufferGeometry;
  triangles: number;
  box: Box3;
}

function entryOf(spec: PropSpec): Entry {
  const b = new PropBuilder();
  spec.build(b);
  const geometry = b.build();
  geometry.computeBoundingBox();
  return {
    id: spec.id,
    family: spec.family,
    geometry,
    triangles: b.triangleCount,
    box: geometry.boundingBox as Box3,
  };
}

const entries = PROP_LIBRARY.map(entryOf);
// Extra rows that are not single library props: the six shirt colors of the crowd.
SHIRTS.forEach((_, i) =>
  entries.push(
    entryOf({
      id: `spectator:shirt${i}`,
      family: 'spectator',
      budget: 90,
      size: [0, 0, 0],
      build: (b) => spectator(b, 'standing', i),
    }),
  ),
);

const humanBuilder = new PropBuilder();
spectator(humanBuilder, 'standing', 1);
const humanGeometry = humanBuilder.build();
const HUMAN_SCALE = 1.8 / 1.75;

const root = new Group();
scene.add(root);

function footprint(e: Entry): Footprint {
  const s = e.box.getSize(new Vector3());
  return { id: e.id, w: s.x, d: s.z, h: s.y };
}

/** Lay the entries out, add the ground, a road strip per row, and a reference figure by each prop. */
function build(list: Entry[], rowWidth: number): Layout {
  const feet = list.map(footprint);
  const layout = packRows(feet, rowWidth);
  const byId = new Map(list.map((e) => [e.id, e]));
  for (const placed of layout.items) {
    const e = byId.get(placed.id);
    if (!e) continue;
    const mesh = new Mesh(e.geometry, material);
    const c = e.box.getCenter(new Vector3());
    mesh.position.set(placed.x - c.x, 0, placed.z - c.z);
    root.add(mesh);
    const human = new Mesh(humanGeometry, material);
    human.scale.setScalar(HUMAN_SCALE);
    human.position.set(placed.x + placed.w / 2 + 1.1, 0, placed.z + placed.d / 2 + 1.2);
    root.add(human);
    if (labels) addLabel(`${e.id} ${e.triangles}`, placed.x, e.box.max.y, placed.z);
  }
  for (const row of layout.rows) {
    const road = new Mesh(new PlaneGeometry(layout.width + 20, ROAD_WIDTH), flat(PALETTE.asphalt));
    road.rotation.x = -Math.PI / 2;
    road.position.set(layout.width / 2, 0.02, row.front + ROAD_GAP + ROAD_WIDTH / 2);
    root.add(road);
    for (const dz of [-ROAD_WIDTH / 2 + 0.3, ROAD_WIDTH / 2 - 0.3]) {
      const line = new Mesh(new PlaneGeometry(layout.width + 20, 0.15), flat(PALETTE.edgeLine));
      line.rotation.x = -Math.PI / 2;
      line.position.set(layout.width / 2, 0.03, row.front + ROAD_GAP + ROAD_WIDTH / 2 + dz);
      root.add(line);
    }
  }
  const ground = new Mesh(new PlaneGeometry(2400, 2400), flat(PALETTE.grassGold));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(layout.width / 2, -0.02, layout.depth / 2);
  root.add(ground);
  return layout;
}

const labelNodes: { node: HTMLElement; at: Vector3 }[] = [];
function addLabel(text: string, x: number, y: number, z: number): void {
  const node = document.createElement('div');
  node.className = 'label';
  node.textContent = text;
  document.body.appendChild(node);
  labelNodes.push({ node, at: new Vector3(x, y + 0.4, z) });
}

function pick(): { list: Entry[]; rowWidth: number } {
  if (view.startsWith('item:')) {
    const list = entries.filter((e) => e.id === view.slice(5));
    return { list, rowWidth: 1e6 };
  }
  const list = view.startsWith('family:')
    ? entries.filter((e) => e.family === view.slice(7))
    : entries;
  return { list, rowWidth: view === 'all' ? 330 : bestRowWidth(list.map(footprint)) };
}

const { list, rowWidth } = pick();
const layout = build(list, rowWidth);

// A camera that fits the whole layout from front-right and above.
const camera = new PerspectiveCamera(36, W / H, 0.1, 4000);
// Frame the props themselves, not the road strips round them.
const min = new Vector3(
  Math.min(...layout.items.map((i) => i.x - i.w / 2)),
  0,
  Math.min(...layout.items.map((i) => i.z - i.d / 2)),
);
const max = new Vector3(
  Math.max(...layout.items.map((i) => i.x + i.w / 2)),
  layout.height,
  Math.max(...layout.items.map((i) => i.z + i.d / 2)) + 4,
);
const center = min.clone().add(max).multiplyScalar(0.5);
const radius = max.clone().sub(min).length() / 2;
const hfov = 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
const dist = (radius / Math.sin(Math.min((camera.fov * Math.PI) / 180, hfov) / 2)) * 0.62;
camera.position.set(
  center.x + Math.sin(az) * Math.cos(el) * dist,
  center.y * 0.9 + Math.sin(el) * dist,
  center.z + Math.cos(az) * Math.cos(el) * dist,
);
camera.lookAt(center.x, center.y * 0.9, center.z);
camera.updateMatrixWorld();

renderer.render(scene, camera);
for (const { node, at } of labelNodes) {
  const p = at.clone().project(camera);
  node.style.left = `${((p.x + 1) / 2) * W}px`;
  node.style.top = `${((1 - p.y) / 2) * H}px`;
}
(window as unknown as { __sheetReady: boolean }).__sheetReady = true;
