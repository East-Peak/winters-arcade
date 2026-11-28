import {
  CanvasTexture,
  DoubleSide,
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
import { MeshBuilder, type Vec3 } from './meshBuilder';
import { hash2, valueNoise } from './noise';
import { PALETTE } from './palette';
import type { TerrainField } from './terrainField';

/** Metres a side of one tile of oaks. */
const OAK_TILE = 240;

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
    new MeshBasicMaterial({ map: texture, side: DoubleSide }),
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

function oak(b: MeshBuilder, base: Vec3, scale: number, spin: number, dark: boolean): void {
  const canopy = dark ? PALETTE.oakDark : PALETTE.oak;
  b.cone(base, 0.45 * scale, 0.35 * scale, 2.2 * scale, 5, PALETTE.trunk, spin);
  const crown: Vec3 = [base[0], base[1] + 1.8 * scale, base[2]];
  b.cone(crown, 1.9 * scale, 3.6 * scale, 1.7 * scale, 6, canopy, spin);
  b.cone(
    [crown[0], crown[1] + 1.7 * scale, crown[2]],
    3.6 * scale,
    0,
    3.1 * scale,
    6,
    canopy,
    spin + 0.5,
  );
}

function orchardTree(b: MeshBuilder, base: Vec3, scale: number, alt: boolean): void {
  const leaf = alt ? PALETTE.orchardDark : PALETTE.orchard;
  b.cone(base, 0.22 * scale, 0.18 * scale, 1.5 * scale, 4, PALETTE.trunk);
  const crown: Vec3 = [base[0], base[1] + 1.3 * scale, base[2]];
  b.cone(crown, 1.0 * scale, 2.1 * scale, 1.2 * scale, 6, leaf);
  b.cone([crown[0], crown[1] + 1.2 * scale, crown[2]], 2.1 * scale, 0, 1.9 * scale, 6, leaf, 0.5);
}

/** Valley oaks scattered over the hills, thinning out toward the crowns. */
function scatterOaks(tileOf: (x: number, z: number) => MeshBuilder, field: TerrainField): void {
  const { minX, maxX, minZ, maxZ } = field.bounds;
  const spacing = 30;
  for (let gz = minZ; gz < maxZ; gz += spacing) {
    for (let gx = minX; gx < maxX; gx += spacing) {
      const i = Math.round(gx / spacing);
      const j = Math.round(gz / spacing);
      if (valueNoise(gx / 210, gz / 210, 9) < 0.42 || hash2(i, j, 3) < 0.4) continue;
      const x = gx + (hash2(i, j, 1) - 0.5) * spacing;
      const z = gz + (hash2(i, j, 2) - 0.5) * spacing;
      const probe = field.probe(x, z);
      if (probe.distance < 13 || probe.distance > 300) continue;
      const scale = 0.9 + hash2(i, j, 4) * 0.9;
      oak(
        tileOf(x, z),
        [x, field.heightAt(x, z) - 0.3, z],
        scale,
        hash2(i, j, 5) * 6.28,
        hash2(i, j, 6) > 0.6,
      );
    }
  }
}

/** Walnut rows on the flats either side of the feed zone: the "orchard" in Orchard Gold. */
function plantOrchard(
  b: MeshBuilder,
  track: Track,
  field: TerrainField,
  fromS: number,
  toS: number,
): void {
  const rowGap = 9;
  for (let s = fromS; s <= toS; s += rowGap) {
    for (const side of [-1, 1] as const) {
      for (let row = 0; row < 7; row++) {
        const lateral = side * (15 + row * rowGap);
        const p = toWorld(track, s, lateral);
        if (field.probe(p.x, p.z).distance < 12) continue;
        const k = Math.round(s / rowGap) * 31 + row * side;
        orchardTree(
          b,
          [p.x, field.heightAt(p.x, p.z) - 0.2, p.z],
          1.15 + hash2(k, row, 7) * 0.4,
          (row + Math.round(s / rowGap)) % 2 === 0,
        );
      }
    }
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
  group.add(placeBoard(makeBoard(text, 9.5, 1.5, bg, PALETTE.tentWhite, font), track, s, 0, 5.2));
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

function hayBales(b: MeshBuilder, track: Track, bales: BaleLook): void {
  for (const row of pieces(track.course, 'bales')) {
    for (let s = row.from; s <= row.to; s += bales.spacing) {
      const p = toWorld(track, s, row.side * bales.lateral);
      b.box([p.x, p.y + 0.1, p.z], [1.5, 1.0, 1.0], PALETTE.hay, -p.heading + Math.PI / 2);
    }
  }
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

  // The oaks are tiled: one mesh to a square of country, so what is behind you is not drawn.
  const oaks = new Map<number, MeshBuilder>();
  scatterOaks((x, z) => {
    const key = Math.floor(z / OAK_TILE) * 4096 + Math.floor(x / OAK_TILE);
    let tile = oaks.get(key);
    if (!tile) {
      tile = new MeshBuilder();
      oaks.set(key, tile);
    }
    return tile;
  }, field);
  // The orchard and the tractor dress the first feed zone.
  const firstFeedEnd = feeds[0]?.end ?? 0;
  // The walnut rows stand along the feed zone, a little before it and a little past it.
  plantOrchard(b, track, field, (feeds[0]?.start ?? 0) - 40, firstFeedEnd + 150);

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
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      figure(
        b,
        track,
        at - 14 + i * 5,
        side * (5.4 + (i % 3) * 0.5),
        [0xf7c81e, 0x1fa6a0, 0xf4efe4][i % 3] ?? 0xf4efe4,
        false,
      );
    }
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
    const kite = toWorld(track, at, 0);
    b.box(
      [kite.x, kite.y + 3.6, kite.z],
      [0.12, 1.3, 1.3],
      PALETTE.redKite,
      -kite.heading + Math.PI / 2,
    );
  }

  // Hay bales on the outside of the two big descent sweeps: they draw the corner.
  hayBales(b, track, options.bales);

  // And, behind the bales on the outside of the descent's hardest left bend, a rider with a broken bike.
  addBrokenBike(b, track, field);

  tractor(b, track, field, firstFeedEnd + 130, -26);

  // Marker posts every 20 m: the cheapest speed cue there is.
  for (let s = 0; s <= track.length; s += 20) {
    for (const side of [-1, 1] as const) {
      const p = toWorld(track, s, side * 4.3);
      b.box([p.x, p.y + 0.3, p.z], [0.14, 0.9, 0.14], PALETTE.post);
    }
  }

  const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  group.add(new Mesh(b.build(), material));
  for (const tile of oaks.values()) {
    const mesh = new Mesh(tile.build(), material);
    mesh.userData.far = true;
    group.add(mesh);
  }
  return group;
}
