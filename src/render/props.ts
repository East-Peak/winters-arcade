import { buildNevadaForest } from './nevadaForest';
import { goldFinishBunting } from './props/goldBunting';
import { paintAt, setbackAt } from './widthPlacement';
import { roadWidthAt } from '../track/roadWidth';
import { frontageBuilding, parkFacility } from './props/residential';
import { ARCH_POST, archPosts } from './archPosts';
import { urbanStyle } from './defaultLook';
import {
  Vector3,
  BufferGeometry,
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
import { addFurniture, addHandlers, planFeedZone } from './feedZone';
import { addLine } from './lineMesh';
import { buildTraffic, type Traffic } from './traffic';
import { addLakes } from './lakes';
import { addCanal, addCreek } from './waterways';
import { addPowerWires } from './wires';
import { addStrip } from './strips';
import { addVultureRing, VULTURE_SPIN, vultureRing } from './vultures';
import { MeshBuilder } from './meshBuilder';
import { PROP_LIBRARY } from './props/index';
import { spectator, type SpectatorPose } from './props/spectators';
import { plantSmooth, SCALED_FLAT, SMOOTH_PROPS, standDriver } from './props/smoothProps';
import { PERSON_SCALE } from './personBody';
import { Bakery, type BakeJob } from './bakery';
import { lazyPair } from './props/lazyPair';
import { roadClosedBarrier } from './props/fences';
import { tractorDiscLump } from './props/farmKit';
import { treeDistantLump, treeLump } from './props/treeKit';
import { TREE_SHAPES } from './trees';
import { groundColorAt } from './groundPalettes';
import { surfaceAt } from './terrainMesh';
import { hash2 } from './noise';
import { zoneAt, type SceneryTable } from './sceneryZones';
import type { Vec3 } from './meshBuilder';
import type { TreeKind } from './sceneryZones';
import { DEFAULT_STYLE } from './look';
import {
  crowdBounds,
  peopleNearAt,
  DENSE_NEAR_AT,
  DENSE_TRIANGLES,
  probeItems,
  tally,
  type PersonLod,
} from './personLod';
import { buildMoments, pickDogRun } from './moments';
import { flatProbeItems } from './flatProbe';
import { groundDetailJobs } from './groundDetail';
import { MAST_TOP } from './props/landmarks';
import { usePhoto } from './photoMaterial';
import { useMotion } from './motionMaterial';
import { material as riderMaterial } from './riderRound';
import { vertexLit } from './vertexLit';
import { type Figure, PropBuilder, slab } from './props/propKit';
import { markerStations, type Placement } from './roadside';
import { drawsNothing, seenFromStart } from './cull';
import { PALETTE } from './palette';
import { rosterFor } from '../track/courses/sponsors';
import { archFaces, archLines, planSigns } from './sponsorPlan';
import { buildSponsorSigns, sponsorAtlas, stripMesh, type SponsorAtlas } from './sponsorMesh';
import type { RowKey } from './sponsorAtlas';
import { planWorld } from './worldPlan';
import { addCrop, planCrops } from './crops';
import type { PlannedTree } from './treePlan';
import type { TerrainField } from './terrainField';

/** Metres a side of one tile of trees and props. Small enough that a frame draws little it cannot see (a tile is drawn whole or not at all); the calls this costs are bought back by merging the riders' meshes. */
const OAK_TILE = 96;
/** People are cut into cells of this side, metres, each its own near/far crowd. */
const PEOPLE_CELL = 32;
/** A person is near until his cell's edge is this far from the camera, metres (a generous distance: he is still 20 px tall). */
const PEOPLE_NEAR_AT = 110;
/** How far a figure reaches from its place: a prop or tree, a person. */
const TILE_MARGIN = 20;
/** Buildings, machines, barriers and lamps are near until the edge of their group is this far from the camera, metres. */
const THINGS_NEAR_AT = 140;
const PERSON_MARGIN = 3;
/** A tile this far from the start has its far models baked after the first frame (the fog hides it until then), metres. */
const FAR_BAKE_AT = 700;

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
  const p = toWorld(track, s, lateral === 0 ? paintAt(track, s, 0) : setbackAt(track, s, lateral));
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
    if (p.prop === 'vulture' || p.prop === 'tractorDisc') continue;
    const tile = tileOf(p.x, p.z);
    if (p.prop.startsWith('spectator:')) {
      const pose = p.prop.slice('spectator:'.length) as SpectatorPose;
      tile.at([p.x, p.y, p.z], p.yaw, () => spectator(tile, pose, p.variant ?? 0, p.lowDetail));
      continue;
    }
    if (p.prop === 'roadClosedBarrier') {
      // As wide as the road it closes (the placement carries the width), at the riders' height.
      tile.at([p.x, p.y, p.z], p.yaw, () =>
        roadClosedBarrier(tile, p.variant ?? 6.4, PERSON_SCALE),
      );
      continue;
    }
    if (p.lotPad) {
      const { width, depth, drop } = p.lotPad;
      tile.at([p.x, p.y, p.z], p.yaw, () =>
        slab(tile, [-width / 2, -drop, -depth / 2], [width / 2, 0, depth / 2], 0x969386, true),
      );
    }
    if (p.building) {
      const b = p.building;
      tile.at([p.x, p.y, p.z], p.yaw, () =>
        b.facility
          ? parkFacility(tile, b.width, b.depth, b.facility === 'parkPond')
          : frontageBuilding(
              tile,
              b.width,
              b.depth,
              b.height,
              b.home,
              false,
              b.frontage,
              p.variant,
            ),
      );
      continue;
    }
    if (p.prop in SMOOTH_PROPS) {
      tile.at([p.x, p.y, p.z], p.yaw, () => {
        plantSmooth(tile, p, placements);
      });
      continue;
    }
    const spec = specs.get(p.prop);
    if (!spec) throw new RangeError(`no prop ${p.prop} in the library`);
    tile.at(
      [p.x, p.y, p.z],
      p.yaw,
      () => spec.build(tile, p.variant),
      SCALED_FLAT.has(p.prop) ? PERSON_SCALE : 1,
    );
  }
}

/** Plants every planned tree into the tile of country it stands in. */
function plant(
  tileOf: (x: number, z: number) => MeshBuilder,
  trees: readonly PlannedTree[],
  field: TerrainField,
  zones: SceneryTable,
): void {
  for (const t of trees) {
    const tile = tileOf(t.x, t.z) as PropBuilder;
    // One tree everywhere: the same smooth tree, near (smooth) or far (coarse, the same shape and colours),
    // swapped by the camera's distance. Only trees close to the road have the near model to swap to (the
    // orchard: its first rows); the rest are the far one at any distance, so the cost stays down.
    const reach = NEAR_TREE_REACH[t.kind] ?? 0;
    const close = field.probe(t.x, t.z).distance < reach;
    const seed = 1 + (Math.floor(Math.abs(t.yaw) * 1000) % 3);
    // A zone in spring leaf has its oaks in the fresher green; the key gains a mark only then.
    const spring = zoneAt(zones, t.s).recipe.trees.spring === true;
    const mark = spring ? '|spring' : '';
    const { near, far } = lazyPair(`tree|${t.kind}|${t.variant}|${seed}${mark}`, (isNear) =>
      treeLump(t.kind, t.variant, seed, isNear, spring),
    );
    const { near: distant } = lazyPair(`treeDistant|${t.kind}|${t.variant}|${seed}${mark}`, () =>
      treeDistantLump(t.kind, t.variant, seed, spring),
    );
    const sw = t.scale * (t.stretch?.width ?? 1);
    const sh = t.scale * (t.stretch?.height ?? 1);
    const y = surfaceAt(field, t.x, t.z) - 0.04;
    tile.at([t.x, y, t.z], t.yaw, () => {
      tile.tag = `trees ${t.kind}`;
      tile.placeObject(close ? near : far, [sw, sh, sw], far, [0, 0], distant);
    });
    if (close) addTreeShadow(tile, field, zones, t, TREE_SHAPES[t.kind].crown * sw * 0.85);
  }
}

/**
 * A shadow under a tree, on the ground: an irregular rounded blob about the crown's width, centered on the
 * trunk, its rim points set on the drawn ground (so it lies on the slope), in two rings of the ground's own
 * colour darkened (a multiply: the inner darker, the outer halfway).
 */
export function addTreeShadow(
  tile: PropBuilder,
  field: TerrainField,
  zones: SceneryTable,
  t: PlannedTree,
  radius: number,
): void {
  const sides = 8;
  const lift = 0.07;
  const at = (rx: number, a: number): Vec3 => {
    const x = t.x + Math.cos(a) * rx;
    const z = t.z + Math.sin(a) * rx;
    return [x, surfaceAt(field, x, z) + lift, z];
  };
  const ground = groundColorAt(zones, t.s, t.x, t.z, 0.95);
  const darker = (k: number): number => {
    const ch = (shift: number): number => Math.round(((ground >> shift) & 255) * k);
    return (ch(16) << 16) | (ch(8) << 8) | ch(0);
  };
  const [dark, half] = [darker(0.58), darker(0.78)];
  const centre = at(0, 0);
  const inner: Vec3[] = [];
  const outer: Vec3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + t.yaw;
    // Irregular: each rim point reaches a different share of the radius.
    const wob = 0.82 + 0.3 * hash2(i, Math.round(t.x + t.z), 53);
    inner.push(at(radius * 0.55 * wob, a));
    outer.push(at(radius * wob, a));
  }
  // The blob's faces up whichever way the points wind.
  const up = (a: Vec3, b: Vec3, c: Vec3, color: number): void => {
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    if (ny >= 0) tile.tri(a, b, c, color);
    else tile.tri(a, c, b, color);
  };
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    up(centre, inner[i]!, inner[j]!, dark);
    up(inner[i]!, outer[i]!, outer[j]!, half);
    up(inner[i]!, outer[j]!, inner[j]!, half);
  }
}

/** How far from the road a kind of tree still gets its near model, metres (the orchard: only its first rows). */
export const NEAR_TREE_REACH: Readonly<Partial<Record<TreeKind, number>>> = {
  orchard: 11,
  almond: 11,
  valleyOak: 35,
  foothillOak: 35,
  grayPine: 35,
  redwood: 35,
  riparian: 35,
  windbreak: 35,
  silverSnag: 35,
  burntSnag: 35,
};

function arch(
  group: Group,
  b: MeshBuilder,
  track: Track,
  s: number,
  text: string,
  bg: number,
  font: string,
): void {
  for (const p of archPosts(track, s)) {
    b.box(
      [p.x, p.y + ARCH_POST.height / 2, p.z],
      [ARCH_POST.width, ARCH_POST.height, ARCH_POST.width],
      track.course.id === 'nevada-city' && text === 'FINISH' ? 0x967044 : PALETTE.post,
    );
  }
  if (track.course.id === 'nevada-city' && text === 'FINISH') {
    goldFinishBunting(b, track, s);
    return;
  }
  // One board a side, back to back, so the lettering reads the right way from both directions.
  const front = placeBoard(
    makeBoard(
      text,
      track.widthProfile ? roadWidthAt(track, s).width + 2.5 : 9.5,
      1.5,
      bg,
      PALETTE.tentWhite,
      font,
    ),
    track,
    s,
    0,
    5.2,
  );
  const back = placeBoard(
    makeBoard(
      text,
      track.widthProfile ? roadWidthAt(track, s).width + 2.5 : 9.5,
      1.5,
      bg,
      PALETTE.tentWhite,
      font,
    ),
    track,
    s,
    0,
    5.2,
  );
  back.rotation.y += Math.PI;
  const heading = toWorld(track, s, 0).heading;
  const [dx, dz] = [Math.sin(heading) * 0.04, -Math.cos(heading) * 0.04];
  front.position.x -= dx;
  front.position.z -= dz;
  back.position.x += dx;
  back.position.z += dz;
  group.add(front, back);
}

/**
 * A lone lettered arch over the road at `s` (the kite, and the surprise prime's banner, put up at its bell),
 * with a sponsor's "presented by" strip under it when it is given one (a row of the shared sponsor atlas).
 */
export function buildBanner(
  track: Track,
  s: number,
  text: string,
  bg: number,
  font: string,
  line?: { readonly row: RowKey; readonly atlas: SponsorAtlas },
): Group {
  const group = new Group();
  group.name = 'banner';
  const b = new MeshBuilder();
  arch(group, b, track, s, text, bg, font);
  if (line) group.add(stripMesh(archFaces(track, s, line.row, line.atlas.layout), line.atlas));
  group.add(
    new Mesh(b.build(), new MeshLambertMaterial({ vertexColors: true, flatShading: true })),
  );
  return group;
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
  /** The near models are made before the first frame within this many metres ahead of the start (the rest later). */
  nearAround: number;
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
  const start = toWorld(track, 0, 0);
  const late: BakeJob[] = [];
  const centres = new Map<PropBuilder, [number, number]>();

  // The trees are tiled: one mesh to a square of country, so what is behind you is not drawn.
  // What grows where comes from the course's scenery zones.
  const tiles = new Map<number, PropBuilder>();
  const tileOf = (x: number, z: number): PropBuilder => {
    const key = Math.floor(z / OAK_TILE) * 4096 + Math.floor(x / OAK_TILE);
    let tile = tiles.get(key);
    if (!tile) {
      tile = new PropBuilder();
      tiles.set(key, tile);
      centres.set(tile, [
        (Math.floor(x / OAK_TILE) + 0.5) * OAK_TILE,
        (Math.floor(z / OAK_TILE) + 0.5) * OAK_TILE,
      ]);
    }
    return tile;
  };
  let traffic: Traffic | null = null;
  // The props of the library first: the trees keep out of the ground they stand on.
  const { zones, roadside, clear, treeLists } = planWorld(track, field, options.bales.lateral);
  group.userData.footprints = roadside.footprints;
  plantProps(tileOf, roadside.placements);
  const memorial = roadside.placements.find((p) => p.prop === 'dedicationPlinth');
  if (memorial && course.labels.card.dedication) {
    const plaque = makeBoard(
      course.labels.card.dedication,
      3.6,
      0.42,
      0x777872,
      0xf5f3e9,
      options.font,
    );
    plaque.name = 'dedication-plaque';
    plaque.rotation.y = memorial.yaw;
    plaque.position.set(
      memorial.x + Math.sin(memorial.yaw) * 0.51,
      memorial.y + 0.65,
      memorial.z + Math.cos(memorial.yaw) * 0.51,
    );
    group.add(plaque);
  }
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
  addLakes(tileOf, track);
  for (const junction of roadside.junctions)
    addArm(tileOf, field, track, junction.road, junction.mouth);
  for (const end of roadside.deadEnds) addArm(tileOf, field, track, end.road, end.mouth);
  for (const strip of roadside.strips) {
    const mid = toWorld(track, strip.s, strip.side * strip.from);
    addStrip(tileOf(mid.x, mid.z), field, track, strip);
  }
  for (const trees of treeLists) {
    if (course.id === 'nevada-city') {
      const forest = trees.filter((t) => t.kind === 'sierraConifer');
      if (forest.length) group.add(buildNevadaForest(forest, field));
      plant(
        tileOf,
        trees.filter((t) => t.kind !== 'sierraConifer'),
        field,
        zones,
      );
    } else plant(tileOf, trees, field, zones);
  }
  for (const crop of planCrops(field, zones, track, clear)) addCrop(tileOf(crop.x, crop.z), crop);

  // Feed zones: tents and soigneurs on the right, where the hand-up happens.
  for (const { handUp } of feeds) {
    const dressed = planFeedZone(track, field, zones, handUp);
    addFurniture(tileOf, field, track, dressed);
    addHandlers(tileOf, field, track, dressed);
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
      const p = toWorld(track, s, setbackAt(track, s, 5.6));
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
  // It stands on the final lap only (the scene shows and hides it), so it is a thing of its own.
  const roster = rosterFor(course.id);
  const atlas = roster ? sponsorAtlas(roster, options.font) : null;
  const lines = roster ? archLines(course, roster) : [];
  for (const { at } of pieces(course, 'kite')) {
    const row = lines.find((l) => l.kind === 'kite' && l.at === at)?.row;
    const kite = buildBanner(
      track,
      at,
      '1 KM TO GO',
      PALETTE.redKite,
      options.font,
      atlas && row ? { row, atlas } : undefined,
    );
    kite.name = 'kite';
    kite.userData.finalLapOnly = true;
    group.add(kite);
  }

  // Hay bales on the outside of the two big descent sweeps: they draw the corner.
  addBaleRows(tileOf, planBaleRows(track, zones, options.bales.wall));

  // And, behind the bales on the outside of the descent's hardest left bend, a rider with a broken bike.
  addBrokenBike(tileOf, track, field, zones, options.bales.wall);

  // The tractor and its disc harrow, where the plan parked them, the smooth kit one, with its driver.
  for (const p of roadside.placements.filter((q) => q.prop === 'tractorDisc')) {
    const tile = tileOf(p.x, p.z) as PropBuilder;
    const { near, far } = lazyPair('tractorDisc', (isNear) => tractorDiscLump(isNear));
    tile.at([p.x, p.y, p.z], p.yaw, () => {
      tile.tag = 'farm machines';
      tile.placeObject(near, PERSON_SCALE, far);
      standDriver(tile);
    });
  }

  // Marker posts every 20 m, on and round the bends only: the fences and poles do the work elsewhere.
  for (const s of markerStations(track)) {
    for (const side of [-1, 1] as const) {
      const p = toWorld(track, s, setbackAt(track, s, side * 4.3));
      b.box([p.x, p.y + 0.3, p.z], [0.14, 0.9, 0.14], PALETTE.post);
    }
  }

  const material = vertexLit(new MeshLambertMaterial({ vertexColors: true }));
  group.add(new Mesh(b.build(), material));
  // The sponsors' names: one mesh for every board and strip of the lap, one texture, and the parked van.
  if (roster && atlas) {
    const signs = planSigns({
      track,
      roster,
      placements: roadside.placements,
      strips: roadside.strips,
      footprints: roadside.footprints,
      roadGaps: roadside.roadGaps,
      trees: treeLists.flat(),
      groundAt: (x, z) => surfaceAt(field, x, z) - 0.05,
    });
    group.add(buildSponsorSigns(signs, atlas, PERSON_SCALE));
  }
  // The verge, the tufts, the flowers and the furrows: laid over the ground after the first frame.
  late.push(
    ...groundDetailJobs(
      { track, field, table: zones, strips: roadside.strips, clear },
      group,
      material,
    ),
  );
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
  const meshOfTile = new Map<PropBuilder, Mesh>();
  // Every person on the course, to tell where two crowds stand together.
  const everyone: { x: number; z: number }[] = [];
  for (const tile of tiles.values()) {
    for (const f of tile.figures) {
      if (f.tag === 'people')
        everyone.push({ x: f.matrix.elements[12]!, z: f.matrix.elements[14]! });
    }
  }
  for (const tile of tiles.values()) {
    const mesh = new Mesh(tile.buildBase(), material);
    // A tile of trees and people only has nothing flat in it: its base is never drawn.
    if (drawsNothing(mesh.geometry)) mesh.visible = false;
    else mesh.userData.far = true;
    meshOfTile.set(tile, mesh);
    group.add(mesh);
    // The smooth things in this tile (people, tents, posts, bales...): the riders' own material, in two
    // versions the scene swaps by distance. The far one is made now, everywhere; the near one now only
    // close to the start, and for the rest after the first frame, in thin slices (the bakery).
    if (tile.figures.length > 0) {
      // The people stand apart from the rest of the tile in small cells of their own: each is a crowd with
      // its own near and far version, so a person is near for as long as he is near to the camera (not as
      // long as the far edge of a 96 m tile is), and a crowd is placed where its people are, height included.
      const cells = new Map<string, Figure[]>();
      const rest: Figure[] = [];
      // The figures with the friend's photographs on them (his own material) are a crowd of their own.
      const photos: Figure[] = [];
      for (const f of tile.figures) {
        if (f.tag === 'photo') {
          photos.push(f);
          continue;
        }
        if (f.tag !== 'people') {
          rest.push(f);
          continue;
        }
        const key = `${Math.floor(f.matrix.elements[12]! / PEOPLE_CELL)}|${Math.floor(f.matrix.elements[14]! / PEOPLE_CELL)}`;
        const cell = cells.get(key) ?? [];
        cell.push(f);
        cells.set(key, cell);
      }
      const addCrowd = (figs: readonly Figure[], margin: number, nearAt?: number): void => {
        if (figs.length === 0) return;
        const bounds = crowdBounds(figs, margin);
        const centre = new Vector3(bounds.x, bounds.y, bounds.z);
        const d = Math.hypot(bounds.x - start.x, bounds.z - start.z);
        // A crowd past the fog at the start waits for after the first frame for its far model too (it is
        // not drawn before the camera comes near); the near models wait further.
        const farNow = d < FAR_BAKE_AT;
        const nearMesh = new Mesh(new BufferGeometry(), riderMaterial(DEFAULT_STYLE));
        const farMesh = new Mesh(
          farNow ? tile.bakeFigures(true, false, figs)! : new BufferGeometry(),
          riderMaterial(DEFAULT_STYLE),
        );
        // Crowds with trees also get the cheapest version, for past ~200 m.
        const hasDistant = figs.some((f) => f.tag.startsWith('trees'));
        const distantMesh = hasDistant
          ? new Mesh(new BufferGeometry(), riderMaterial(DEFAULT_STYLE))
          : undefined;
        if (distantMesh) {
          distantMesh.name = 'people-distant';
          distantMesh.visible = false;
        }
        nearMesh.name = 'people';
        farMesh.name = 'people-far';
        farMesh.visible = false;
        const lod: PersonLod = {
          items: probeItems(figs),
          near: nearMesh,
          far: farMesh,
          distant: distantMesh,
          centre,
          radius: bounds.radius,
          edge: bounds.edge,
          isFar: false,
          ready: false,
          ...(nearAt === undefined ? {} : { nearAt }),
        };
        const bakeDistant = (): void => {
          if (!distantMesh) return;
          distantMesh.geometry = tile.bakeFigures(true, true, figs)!;
          if (lod.counts) lod.counts.distant = tally(figs, 'distant');
        };
        if (farNow) {
          lod.counts = { near: {}, far: tally(figs, 'far') };
          bakeDistant();
        } else {
          late.push({
            centre,
            early: true,
            units: figs.map((f) => () => void f.far),
            finish: () => {
              farMesh.geometry = tile.bakeFigures(true, false, figs)!;
              lod.counts = {
                ...lod.counts,
                near: lod.counts?.near ?? {},
                far: tally(figs, 'far'),
              };
              bakeDistant();
            },
          });
        }
        const bake = (): void => {
          nearMesh.geometry = tile.bakeFigures(false, false, figs)!;
          // Spectators, handlers and cloth here move on the GPU: their material has the motion.
          if (nearMesh.geometry.hasAttribute('photoPos')) usePhoto(nearMesh);
          else if (nearMesh.geometry.hasAttribute('motion')) useMotion(nearMesh);
          const near = tally(figs, 'near');
          lod.counts = { ...lod.counts, near, far: lod.counts?.far ?? {} };
          // A dense tile (a lot to draw near) goes far sooner; a crowd of people has its own distance.
          if (
            nearAt === undefined &&
            Object.values(near).reduce((a, b) => a + b, 0) > DENSE_TRIANGLES
          )
            lod.nearAt = DENSE_NEAR_AT;
          lod.ready = true;
        };
        if (seenFromStart(start, bounds.x, bounds.z, options.nearAround)) bake();
        else {
          late.push({
            centre,
            units: figs.filter((f) => !f.nearBuilt).map((f) => () => void f.geometry),
            finish: bake,
          });
        }
        nearMesh.userData.personLod = lod;
        group.add(nearMesh, farMesh);
        if (distantMesh) group.add(distantMesh);
      };
      // Trees and the things people look at (buildings, machines, barriers, lamps, gantries) are crowds of
      // their own: a crowded orchard must not pull a farmhouse or a tractor down to its far model.
      addCrowd(
        rest.filter((f) => f.tag.startsWith('trees')),
        TILE_MARGIN,
      );
      const things = rest.filter((f) => !f.tag.startsWith('trees'));
      if (urbanStyle(course)) {
        // Dense streets get smaller batches: a distant block cannot pull a whole 96 m tile near.
        const streets = new Map<string, Figure[]>();
        for (const f of things) {
          const key = `${Math.floor(f.matrix.elements[12]! / 48)}|${Math.floor(f.matrix.elements[14]! / 48)}`;
          const row = streets.get(key) ?? [];
          row.push(f);
          streets.set(key, row);
        }
        for (const row of streets.values()) addCrowd(row, TILE_MARGIN, 55);
      } else addCrowd(things, TILE_MARGIN, THINGS_NEAR_AT);
      for (const cell of cells.values()) {
        const b = crowdBounds(cell, PERSON_MARGIN);
        addCrowd(cell, PERSON_MARGIN, peopleNearAt(b, everyone, PEOPLE_NEAR_AT));
      }
      addCrowd(photos, PERSON_MARGIN, PEOPLE_NEAR_AT);
    }
  }
  // What the pop-out probe follows among the flat props: each item with the tile mesh that draws it.
  group.userData.flatProbe = flatProbeItems(roadside.placements).flatMap((item) => {
    const mesh = meshOfTile.get(tileOf(item.x, item.z));
    return mesh ? [{ mesh, item }] : [];
  });
  // The two things that move along the road: a windmill's wheel and a dog (each one small mesh).
  const moments = buildMoments(
    track,
    field,
    roadside.placements
      .filter((p) => p.prop === 'windmill')
      .map((p) => ({ x: p.x, y: p.y, z: p.z, yaw: p.yaw })),
    pickDogRun(roadside.lines),
    roadside.placements
      .filter((p) => p.prop === 'radioMast')
      .map((p) => ({ x: p.x, y: p.y + MAST_TOP, z: p.z })),
  );
  if (moments) {
    group.add(moments.group);
    group.userData.moments = moments;
  }
  if (late.length > 0) group.userData.bakery = new Bakery(late);
  return group;
}
