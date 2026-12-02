import {
  CanvasTexture,
  FrontSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { pieces } from '../track/course';
import { toWorld } from '../track/query';
import { type Track } from '../track/types';
import { addBrokenBike } from './brokenBike';
import { addArm } from './armMesh';
import { addHighway } from './bank';
import { addBaleRows, planBaleRows } from './baleRows';
import { addLine } from './lineMesh';
import { buildTraffic, type Traffic } from './traffic';
import { addCanal, addCreek } from './waterways';
import { addPowerWires } from './wires';
import { addStrip } from './strips';
import { addVultureRing, VULTURE_SPIN, vultureRing } from './vultures';
import { MeshBuilder } from './meshBuilder';
import { PROP_LIBRARY } from './props/index';
import { spectator, type SpectatorPose } from './props/spectators';
import { PropBuilder } from './props/propKit';
import { markerStations, planRoadside, type Placement } from './roadside';
import { PALETTE } from './palette';
import { sceneryFor } from './sceneryRecipes';
import { addCrop, planCrops } from './crops';
import {
  planCreekTrees,
  planOrchard,
  planScatter,
  planScrub,
  planWindbreaks,
  type PlannedTree,
} from './treePlan';
import { addTree } from './trees';
import type { TerrainField } from './terrainField';

/** Metres a side of one tile of trees and props. Small enough that a frame draws little it cannot see (a tile is drawn whole or not at all); the calls this costs are bought back by merging the riders' meshes. */
const OAK_TILE = 96;

const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;

/** A chunky painted board. Text is drawn once to a small canvas and sampled unfiltered. */
function makeBoard(
  text: string,
  width: number,
  height: number,
  bg: number,
  fg: number,
  font: string,
): Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = Math.max(32, Math.round((256 * height) / width));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = css(bg);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = css(fg);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = canvas.height * 0.62;
    ctx.font = `${size}px ${font}`;
    const fit = (canvas.width * 0.9) / Math.max(1, ctx.measureText(text).width);
    if (fit < 1) {
      size *= fit;
      ctx.font = `${size}px ${font}`;
    }
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + size * 0.04);
  }
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  texture.colorSpace = SRGBColorSpace;
  const mesh = new Mesh(
    new PlaneGeometry(width, height),
    new MeshBasicMaterial({ map: texture, side: FrontSide }),
  );
  return mesh;
}

/** Faces a board back down the road so approaching riders read it. */
function placeBoard(board: Mesh, track: Track, s: number, lateral: number, height: number): Mesh {
  const p = toWorld(track, s, lateral);
  board.position.set(p.x, p.y + height, p.z);
  board.rotation.y = -p.heading;
  return board;
}

/** Stands every placed prop of the library in the tile it falls in. */
function plantProps(
  tileOf: (x: number, z: number) => PropBuilder,
  placements: readonly Placement[],
): void {
  const specs = new Map(PROP_LIBRARY.map((p) => [p.id, p]));
  for (const p of placements) {
    // The vultures are not in a tile: they circle, so the scene turns them (see buildProps).
    if (p.prop === 'vulture') continue;
    const tile = tileOf(p.x, p.z);
    if (p.prop.startsWith('spectator:')) {
      const pose = p.prop.slice('spectator:'.length) as SpectatorPose;
      tile.at([p.x, p.y, p.z], p.yaw, () => spectator(tile, pose, p.variant ?? 0));
      continue;
    }
    const spec = specs.get(p.prop);
    if (!spec) throw new RangeError(`no prop ${p.prop} in the library`);
    tile.at([p.x, p.y, p.z], p.yaw, () => spec.build(tile));
  }
}

/** Plants every planned tree into the tile of country it stands in. */
function plant(tileOf: (x: number, z: number) => MeshBuilder, trees: readonly PlannedTree[]): void {
  for (const t of trees) {
    addTree(tileOf(t.x, t.z), t.kind, [t.x, t.y, t.z], t.scale, t.yaw, t.variant, t.stretch);
  }
}

function tent(b: MeshBuilder, track: Track, s: number, lateral: number, color: number): void {
  const c = toWorld(track, s, lateral);
  const yaw = -c.heading;
  for (const [dx, dz] of [
    [-1.6, -1.6],
    [1.6, -1.6],
    [1.6, 1.6],
    [-1.6, 1.6],
  ] as const) {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    b.box(
      [c.x + dx * cos + dz * sin, c.y + 1.2, c.z - dx * sin + dz * cos],
      [0.14, 2.4, 0.14],
      PALETTE.post,
    );
  }
  b.cone([c.x, c.y + 2.4, c.z], 2.7, 0, 1.4, 4, color, yaw + Math.PI / 4);
  b.box([c.x, c.y + 0.55, c.z], [2.2, 0.12, 0.9], PALETTE.tentWhite, yaw);
  b.box([c.x, c.y + 0.28, c.z], [2.0, 0.5, 0.7], PALETTE.fence, yaw);
}

/** A blocky bystander: soigneur, marshal or spectator, depending on the shirt. */
function figure(
  b: MeshBuilder,
  track: Track,
  s: number,
  lateral: number,
  shirt: number,
  armOut: boolean,
): void {
  const p = toWorld(track, s, lateral);
  const yaw = -p.heading;
  b.box([p.x, p.y + 0.45, p.z], [0.42, 0.9, 0.32], PALETTE.bike, yaw);
  b.box([p.x, p.y + 1.25, p.z], [0.52, 0.75, 0.36], shirt, yaw, 0.85);
  b.box([p.x, p.y + 1.85, p.z], [0.36, 0.38, 0.36], PALETTE.skin, yaw);
  if (armOut) {
    // Arm reaching toward the road, bottle in hand: the hand-up.
    const reach = toWorld(track, s, lateral - 0.55);
    b.box([reach.x, p.y + 1.42, reach.z], [0.7, 0.14, 0.14], PALETTE.skin, yaw);
    const hand = toWorld(track, s, lateral - 0.95);
    b.box([hand.x, p.y + 1.5, hand.z], [0.14, 0.34, 0.14], PALETTE.tentWhite, yaw);
  }
}

function arch(
  group: Group,
  b: MeshBuilder,
  track: Track,
  s: number,
  text: string,
  bg: number,
  font: string,
): void {
  for (const side of [-1, 1] as const) {
    const p = toWorld(track, s, side * 4.6);
    b.box([p.x, p.y + 2.6, p.z], [0.3, 5.2, 0.3], PALETTE.post);
  }
  // One board a side, back to back, so the lettering reads the right way from both directions.
  const front = placeBoard(
    makeBoard(text, 9.5, 1.5, bg, PALETTE.tentWhite, font),
    track,
    s,
    0,
    5.2,
  );
  const back = placeBoard(makeBoard(text, 9.5, 1.5, bg, PALETTE.tentWhite, font), track, s, 0, 5.2);
  back.rotation.y += Math.PI;
  const heading = toWorld(track, s, 0).heading;
  const [dx, dz] = [Math.sin(heading) * 0.04, -Math.cos(heading) * 0.04];
  front.position.x -= dx;
  front.position.z -= dz;
  back.position.x += dx;
  back.position.z += dz;
  group.add(front, back);
}

/** A lone lettered arch over the road at `s` (the surprise prime's banner, put up at its bell). */
export function buildBanner(
  track: Track,
  s: number,
  text: string,
  bg: number,
  font: string,
): Group {
  const group = new Group();
  group.name = 'banner';
  const b = new MeshBuilder();
  arch(group, b, track, s, text, bg, font);
  group.add(
    new Mesh(b.build(), new MeshLambertMaterial({ vertexColors: true, flatShading: true })),
  );
  return group;
}

function tractor(
  b: MeshBuilder,
  track: Track,
  field: TerrainField,
  s: number,
  lateral: number,
): void {
  const p = toWorld(track, s, lateral);
  const y = field.heightAt(p.x, p.z);
  const yaw = -p.heading + 0.9;
  const green = 0x2f7d3a;
  b.box([p.x, y + 1.3, p.z], [1.5, 1.0, 3.4], green, yaw);
  b.box(
    [p.x - Math.sin(yaw) * 0.9, y + 2.3, p.z - Math.cos(yaw) * -0.9],
    [1.4, 1.3, 1.4],
    0xf2ead8,
    yaw,
    0.85,
  );
  for (const [dx, dz, r] of [
    [-1.0, 1.0, 1.0],
    [1.0, 1.0, 1.0],
    [-0.9, -1.2, 0.6],
    [0.9, -1.2, 0.6],
  ] as const) {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    b.box(
      [p.x + dx * cos + dz * sin, y + r, p.z - dx * sin + dz * cos],
      [0.5, r * 2, r * 2],
      PALETTE.tire,
      yaw,
    );
  }
}

/** How the hay bales stand: the rules own this, the scenery draws it (the course says where). */
export interface BaleLook {
  readonly lateral: number;
  readonly spacing: number;
  /** The rules' wall: metres from the centerline at which a rider hits the row (the rail is drawn there). */
  readonly wall: number;
}

export interface PropOptions {
  /** CSS font-family used for banner lettering. */
  font: string;
  bales: BaleLook;
}

/**
 * Everything beside the road. Static, merged into one mesh plus a handful of lettered
 * boards, so the scenery costs a couple of draw calls.
 */
export function buildProps(track: Track, field: TerrainField, options: PropOptions): Group {
  const { course } = track;
  const feeds = pieces(course, 'feed');
  const b = new MeshBuilder();
  const group = new Group();
  group.name = 'props';

  // The trees are tiled: one mesh to a square of country, so what is behind you is not drawn.
  // What grows where comes from the course's scenery zones.
  const tiles = new Map<number, PropBuilder>();
  const tileOf = (x: number, z: number): PropBuilder => {
    const key = Math.floor(z / OAK_TILE) * 4096 + Math.floor(x / OAK_TILE);
    let tile = tiles.get(key);
    if (!tile) {
      tile = new PropBuilder();
      tiles.set(key, tile);
    }
    return tile;
  };
  let traffic: Traffic | null = null;
  const zones = sceneryFor(course);
  // The props of the library first: the trees keep out of the ground they stand on.
  const roadside = planRoadside(track, field, zones, options.bales.lateral);
  const clear = (x: number, z: number): boolean =>
    roadside.footprints.some((f) => (x - f.x) ** 2 + (z - f.z) ** 2 < f.r * f.r);
  plantProps(tileOf, roadside.placements);
  if (roadside.highway) {
    addHighway(tileOf, field, roadside.highway);
    addArm(tileOf, field, track, roadside.highway.crossRoad);
    traffic = buildTraffic(roadside.highway.points);
  }
  for (const crossing of roadside.crossings) {
    const mid = toWorld(track, crossing.s, 0);
    addPowerWires(tileOf(mid.x, mid.z), track, field, crossing);
  }
  for (const line of roadside.lines) addLine(tileOf, line);
  for (const creek of roadside.creeks) addCreek(tileOf, field, track, creek);
  for (const canal of roadside.canals) addCanal(tileOf, field, track, canal);
  for (const junction of roadside.junctions)
    addArm(tileOf, field, track, junction.road, junction.mouth);
  for (const strip of roadside.strips) {
    const mid = toWorld(track, strip.s, strip.side * strip.from);
    addStrip(tileOf(mid.x, mid.z), field, track, strip);
  }
  plant(tileOf, planScatter(field, zones, track, clear));
  // Where no zone plants orchard rows, they still stand along the first feed zone, as they always did.
  const feed = feeds[0];
  const orchardSpan = feed ? { from: feed.start - 40, to: feed.end + 150 } : null;
  plant(tileOf, planOrchard(track, field, zones, orchardSpan, clear));
  plant(tileOf, planWindbreaks(track, field, zones, clear));
  plant(tileOf, planCreekTrees(track, field, zones, clear));
  plant(tileOf, planScrub(field, zones, track, clear));
  for (const crop of planCrops(field, zones, track, clear)) addCrop(tileOf(crop.x, crop.z), crop);
  const firstFeedEnd = feed?.end ?? 0;

  // Feed zones: tents and soigneurs on the right, where the hand-up happens.
  for (const { handUp } of feeds) {
    tent(b, track, handUp - 34, 7.2, PALETTE.tentRed);
    tent(b, track, handUp - 6, 7.2, PALETTE.tentWhite);
    tent(b, track, handUp + 24, 7.2, PALETTE.tentBlue);
    figure(b, track, handUp, 4.3, PALETTE.tentRed, true);
    figure(b, track, handUp - 18, 4.4, PALETTE.tentBlue, true);
    figure(b, track, handUp + 16, 4.4, PALETTE.tentWhite, true);
    group.add(
      placeBoard(
        makeBoard('FEED ZONE', 5, 1.2, PALETTE.tentBlue, PALETTE.tentWhite, options.font),
        track,
        handUp - 90,
        5.6,
        2.6,
      ),
    );
    group.add(
      placeBoard(
        makeBoard('LITTER ZONE', 5, 1.2, 0x2f7d3a, PALETTE.tentWhite, options.font),
        track,
        handUp + 70,
        5.6,
        2.6,
      ),
    );
    for (const s of [handUp - 90, handUp + 70]) {
      const p = toWorld(track, s, 5.6);
      b.box([p.x, p.y + 1.0, p.z], [0.16, 2.0, 0.16], PALETTE.post);
    }
  }

  for (const { at, label } of pieces(course, 'kom')) {
    arch(group, b, track, at, label, PALETTE.bannerKom, options.font);
  }
  // A prime's banner stands over its painted line (the line itself is road paint).
  for (const { at } of pieces(course, 'prime')) {
    arch(group, b, track, at, 'PRIME', PALETTE.bannerPrime, options.font);
  }
  for (const { at } of pieces(course, 'finish')) {
    arch(group, b, track, at, 'FINISH', PALETTE.bannerFinish, options.font);
  }
  // The flamme rouge: a red arch with the kite hanging under it.
  for (const { at } of pieces(course, 'kite')) {
    arch(group, b, track, at, '1 KM TO GO', PALETTE.redKite, options.font);
  }

  // Hay bales on the outside of the two big descent sweeps: they draw the corner.
  addBaleRows(tileOf, planBaleRows(track, zones, options.bales.wall));

  // And, behind the bales on the outside of the descent's hardest left bend, a rider with a broken bike.
  addBrokenBike(b, track, field);

  tractor(b, track, field, firstFeedEnd + 130, -26);

  // Marker posts every 20 m, on and round the bends only: the fences and poles do the work elsewhere.
  for (const s of markerStations(track)) {
    for (const side of [-1, 1] as const) {
      const p = toWorld(track, s, side * 4.3);
      b.box([p.x, p.y + 0.3, p.z], [0.14, 0.9, 0.14], PALETTE.post);
    }
  }

  const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  group.add(new Mesh(b.build(), material));
  // The vultures: one small mesh moved to the middle of their circle, turned each frame by the scene.
  const ring = vultureRing(roadside.placements.filter((p) => p.prop === 'vulture'));
  if (ring.items.length > 0) {
    const birds = new PropBuilder();
    addVultureRing(birds, ring);
    const mesh = new Mesh(birds.build(), material);
    mesh.name = 'vultures';
    mesh.position.set(...ring.centre);
    mesh.userData.far = true;
    mesh.userData.spin = VULTURE_SPIN;
    group.add(mesh);
  }
  // The roads that join the race road leave its edge line broken: the road mesh reads these.
  group.userData.roadGaps = roadside.roadGaps;
  if (traffic) {
    group.add(traffic.group);
    group.userData.traffic = traffic;
  }
  for (const tile of tiles.values()) {
    const mesh = new Mesh(tile.build(), material);
    mesh.userData.far = true;
    group.add(mesh);
  }
  return group;
}
