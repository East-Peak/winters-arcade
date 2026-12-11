import { toWorld } from '../track/query';
import { edgeAt } from './widthPlacement';
import type { Track } from '../track/types';
import { pieces } from '../track/course';
import { PlacementLedger } from './placementLedger';
import { dressingBox } from './dressingPlan';
import { HILL_TOWN_SIZES } from './props/hillTownSizes';
import { archPosts, ARCH_POST } from './archPosts';
import { inFinishCrowd } from './finishCrowd';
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
  const downtown = (s: number) =>
    inFinishCrowd(track.length, finish, s, {
      beforeM: track.length * 0.14,
      afterM: track.length * 0.14,
    });
  const box = (prop: string, s: number, side: number, lateral: number): StreetBox => {
    const p = dressingBox(track, prop, wrap(s), side, lateral);
    const size = HILL_TOWN_SIZES[prop];
    return size
      ? {
          ...p,
          hx: size[0] / 2 + 0.02,
          hz: prop === 'hillTownBarrier' ? 0.94 : size[2] / 2 + 0.02,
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
  const after = Math.max(0, Math.min(40, next - 12));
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
        variant: 0,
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
  for (let s = 20; s < track.length; s += 64)
    if (!downtown(s)) for (const side of [-1, 1]) add(box('dressingUtility', s, side, 10));
  // Canopies fill the gaps between houses; full envelopes stay clear of returning legs.
  for (let s = 0; s < track.length; s += 32)
    for (const side of [-1, 1]) {
      if (downtown(s)) continue;
      const pine = Math.floor(s / 32) % 2 === 0;
      add(box(pine ? 'hillTownPine' : 'dressingTree', s, side, 11));
    }
  for (let s = 8; s < track.length; s += 16)
    for (const side of [-1, 1]) {
      const town = downtown(s);
      const p = box(town ? 'hillTownStore' : 'hillTownCottage', s, side, town ? 13 : 17);
      if (add(p, true) && !town) {
        add(box('dressingPicket', s, side, 7.8));
      }
    }
  // Touching barrier panels need the road tangent, already supplied by dressingBox (+x along facade).
  return { placements, buildings, occupied, ledger };
}
