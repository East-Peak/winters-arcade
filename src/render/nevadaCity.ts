import { sampleAt, toWorld } from '../track/query';
import { edgeAt } from './widthPlacement';
import type { Track } from '../track/types';
import { pieces } from '../track/course';
import { PlacementLedger } from './placementLedger';
import { dressingBox } from './dressingPlan';
import { HILL_TOWN_SIZES } from './props/hillTownSizes';
import { archPosts, ARCH_POST } from './archPosts';
import { nevadaBlock, nevadaDowntown } from './nevadaCityLayout';
import { PERSON_SCALE } from './personBody';
import type { StreetBox, StreetCorner } from './urbanPlan';

/** Art direction, not mapped storefront claims. All anchors follow the current compiled lap. */
export function planNevadaCity(
  track: Track,
  corners: readonly StreetCorner[],
  existing: readonly StreetBox[] = [],
) {
  const occupied: StreetBox[] = [...existing],
    placements: StreetBox[] = [],
    buildings: StreetBox[] = [];
  const ledger = new PlacementLedger(track, occupied);
  const wrap = (s: number) => ((s % track.length) + track.length) % track.length;
  const finish = pieces(track.course, 'finish')[0]!.at;
  const downtown = (s: number) => nevadaDowntown(track.course, s);
  const inBlock = (s: number, name: string) =>
    s >= nevadaBlock(track.course, name, 0) && s < nevadaBlock(track.course, name, 1);
  const box = (prop: string, s: number, side: number, lateral: number): StreetBox => {
    const p = dressingBox(track, prop, wrap(s), side, lateral);
    const size = HILL_TOWN_SIZES[prop];
    return size
      ? {
          ...p,
          hx: size[0] / 2 + 0.02,
          hz: prop === 'hillTownBarrier' ? 1.45 : size[2] / 2 + 0.02,
        }
      : p;
  };
  const add = (p: StreetBox, building = false) => {
    if (
      !ledger.reserve(
        p,
        downtown(p.s) ? 'downtown' : 'residential',
        0.15,
        p.prop === 'hillTownBarrier' ? 0 : undefined,
      )
    )
      return false;
    placements.push(p);
    if (building) buildings.push(p);
    return true;
  };
  for (const kind of ['finish', 'prime', 'kom', 'kite'] as const)
    for (const { at } of pieces(track.course, kind))
      for (const p of archPosts(track, at))
        occupied.push({
          prop: 'archPost',
          s: at,
          lateral: p.side * ARCH_POST.lateral,
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: 0,
          hx: ARCH_POST.width / 2,
          hz: ARCH_POST.width / 2,
        });
  // A fixed edge clearance across the finish avoids jumps at width-profile seams.
  const finishEdge = Math.max(
    ...Array.from({ length: 21 }, (_, i) =>
      Math.max(
        edgeAt(track, wrap(finish - 60 + i * 5), -1),
        edgeAt(track, wrap(finish - 60 + i * 5), 1),
      ),
    ),
  );
  const previous = Math.min(
    track.length / 2,
    ...corners.map((c) => wrap(finish - c.gameM)).filter((d) => d > 0),
  );
  const next = Math.min(
    track.length / 2,
    ...corners.map((c) => wrap(c.gameM - finish)).filter((d) => d > 0),
  );
  const before = Math.max(0, Math.min(120, previous - 8));
  // The finish is now the center of a sharp seam corner. End the rails before
  // its arc instead of wrapping rigid panels through the turn and arch posts.
  const finishCorner = corners.some(
    (c) => Math.min(wrap(c.gameM - finish), wrap(finish - c.gameM)) < 1,
  );
  const after = finishCorner ? -8 : Math.max(0, Math.min(40, next - 12));
  let barrierIndex = 0;
  for (let offset = -before + 2.5; offset < after - 2.5; offset += 5.05)
    for (const side of [-1, 1]) {
      const s = wrap(finish + offset);
      const p = toWorld(track, s, side * (finishEdge + 2.5));
      const base = box('hillTownBarrier', s, side, 7);
      add({
        ...base,
        x: p.x,
        y: p.y + 0.15,
        z: p.z,
        lateral: side * (finishEdge + 2.5),
        variant:
          barrierIndex++ % 6 === 0 ? ([3, 2, 3, 2][Math.floor((barrierIndex - 1) / 6)] ?? 1) : 0,
      });
    }
  const tent = box('popupTent:2', finish + 25, 1, 21);
  add({ ...tent, hx: 1.6 * PERSON_SCALE, hz: 1.6 * PERSON_SCALE });
  // Keep the marshal's yellow-vest kit at each compiled corner, with no fixed lap stations.
  for (const c of corners) {
    const side = c.turnDeg > 0 ? -1 : 1;
    const candidates = [10, 13, 16].flatMap((lateral) =>
      [16, -16, 24, -24].map((offset) => ({
        ...box('official:marshal', c.gameM + offset, side, lateral),
        hx: 1.7,
        hz: 1.7,
      })),
    );
    candidates.some((p) => add(p));
  }
  for (const c of corners) {
    const side = c.turnDeg > 0 ? -1 : 1;
    for (const offset of [-10.6, -5.3, 0, 5.3, 10.6]) {
      const p = box('hillTownMesh', c.gameM + offset, side, 6);
      add(p);
    }
    if (!downtown(c.gameM)) {
      let people = 0;
      for (const offset of [-7, 0, 7, -18, 18]) {
        if (people === 3) break;
        if (
          [10, 13, 16].some((lateral) =>
            add(box('spectator:clapping', c.gameM + offset, side, lateral)),
          )
        )
          people++;
      }
    }
  }
  // Reserve special lots first, using the same street grid and clearance ledger as houses.
  const lots = Array.from({ length: Math.ceil(track.length / 16) }, (_, i) => 8 + i * 16).filter(
    (s) => s < track.length,
  );
  const townLots = lots
    .filter(downtown)
    .sort((a, b) => sampleAt(track, b).y - sampleAt(track, a).y);
  const homeLots = lots.filter((s) => !downtown(s));
  const placeOne = (prop: string, stations: readonly number[], lateral: number) => {
    for (const s of stations)
      for (const side of [-1, 1]) {
        const p = {
          ...box(prop, s, side, lateral),
          ...(prop === 'goldPanning' ? { variant: side > 0 ? 1 : 0 } : {}),
        };
        if (add(p, true)) return p;
      }
    return undefined;
  };
  let fire: StreetBox | undefined;
  for (const s of townLots.filter((s) => downtown(s - 24) && downtown(s + 24))) {
    for (const side of [-1, 1]) {
      const row = [
        box('hillTownFirehouse', s, side, 13),
        ...[-11.5, 11.5].map((d) => box('hillTownStore', s + d, side, 13)),
      ];
      const trial = new PlacementLedger(track, [...occupied]);
      if (!row.every((p) => trial.reserve(p, 'downtown', 0.15))) continue;
      row.forEach((p) => add(p, true));
      fire = row[0];
      break;
    }
    if (fire) break;
  }
  placeOne(
    'goldPanning',
    homeLots
      .filter((s) => inBlock(s, 'early-turns'))
      .sort((a, b) => Math.abs(sampleAt(track, a).grade) - Math.abs(sampleAt(track, b).grade)),
    9.5,
  );
  placeOne(
    'goldMine',
    homeLots
      .filter((s) => inBlock(s, 'stair-step') && sampleAt(track, s).grade > 0.06)
      .sort((a, b) => sampleAt(track, b).grade - sampleAt(track, a).grade),
    15,
  );
  for (const [i, prop] of ['goldOreCart', 'goldWagon', 'goldMule'].entries()) {
    const offset = Math.floor((homeLots.length * (i + 1)) / 4);
    placeOne(prop, [...homeLots.slice(offset), ...homeLots.slice(0, offset)], 12);
  }
  // Two compact groups: first corner and highest point of the climbing road.
  const summit = homeLots.reduce(
    (best, s) => (sampleAt(track, s).y > sampleAt(track, best).y ? s : best),
    homeLots[0]!,
  );
  for (const anchor of [corners[0]!.gameM, summit]) {
    let count = 0;
    for (const offset of [8, 11, 14, 17, 20, -8, -11, -14, -17, -20]) {
      if (count === 5) break;
      for (const side of [-1, 1]) {
        if (
          [6.5, 8.5, 10.5].some((lateral) =>
            add({ ...box('goldProspector', anchor + offset, side, lateral), variant: count % 2 }),
          )
        ) {
          count++;
          break;
        }
      }
    }
  }
  for (const s of lots.filter(downtown))
    for (const side of [-1, 1]) add(box('hillTownLamp', s + 7, side, 7.4));
  // A tiered conifer belt above the upper end of the street, rooted later on drawn terrain.
  if (fire)
    for (const distance of [28, 37, 46])
      for (let d = -32; d <= 32; d += 8)
        for (const side of [-1, 1]) add(box('hillTownPine', fire.s + d, side, distance));
  // Reserve cottage yards before trees; the previous tree-first pass displaced many homes.
  for (let s = 8; s < track.length; s += 16)
    for (const side of [-1, 1]) {
      const town = downtown(s);
      // Wider yards on the steep descent keep hillside pads and frontage batches sparse.
      if (!town && inBlock(s, 'steep-drop') && (s - 8) % 32 !== 0) continue;
      (town ? [13] : [11, 13, 15]).some((lateral) =>
        add(box(town ? 'hillTownStore' : 'hillTownCottage', s, side, lateral), true),
      );
    }
  // Repeated white fence panels follow the road, independent of sparse cottage centers.
  for (let s = 4; s < track.length; s += 12.4)
    if (!downtown(s)) for (const side of [-1, 1]) add(box('hillTownPicket', s, side, 5.2));
  for (let s = 20; s < track.length; s += 64)
    if (!downtown(s))
      for (const side of [-1, 1])
        [6.5, 17, 24].some((lateral) => add(box('dressingUtility', s, side, lateral)));
  // Leafy shade remains in town; conifers fill close gaps behind the buildings.
  for (let s = 0; s < track.length; s += 16)
    for (const side of [-1, 1]) {
      if (downtown(s) || s % 32 === 0)
        add(box(downtown(s) ? 'dressingTree' : 'hillTownPine', s, side, downtown(s) ? 21 : 20));
    }
  // Touching barrier panels need the road tangent, already supplied by dressingBox (+x along facade).
  return { placements, buildings, occupied, ledger };
}
