import { planNevadaCity } from './nevadaCity';
import { setbackAt } from './widthPlacement';
import { PlacementLedger } from './placementLedger';
import { dressingAt, dressingFor, type CourseDressing } from './courseDressing';
import { dressFixtures, dressingBox } from './dressingPlan';
import { hasCenterlineRule } from '../game/courseRules';
import { sceneryFor } from './sceneryRecipes';
import { shoulderAt } from './sceneryZones';
import type { Track } from '../track/types';
import { toWorld } from '../track/query';
import { gameAt, type UrbanStyle } from './defaultLook';
import { frontageAt, type FrontageLook } from './frontageLook';
import { planUrban, type StreetBox, type StreetCorner } from './urbanPlan';
import { reserveStreet } from './streetOccupancy';
import { hash2 } from './noise';
import type { Placement } from './roadside';
import { ARCH_POST, archPosts } from './archPosts';
import { pieces } from '../track/course';

/** Convert the game's sector distance back to the evidence's real meters. */
export function realAt(track: Track, s: number): number {
  const sector = track.course.sectors.find((z) => s < z.gameEnd) ?? track.course.sectors.at(-1)!;
  return (
    sector.realStartM +
    ((s - sector.gameStart) / (sector.gameEnd - sector.gameStart)) *
      (sector.realEndM - sector.realStartM)
  );
}
export function planFrontage(
  track: Track,
  data: FrontageLook,
  style: UrbanStyle | undefined,
  corners: readonly StreetCorner[] = [],
  actorScale = 1,
  existing: readonly StreetBox[] = [],
  dressing: CourseDressing | undefined = dressingFor(track.course.id),
) {
  if (track.course.id === 'nevada-city') return planNevadaCity(track, corners, existing);
  // Early Birds uses a toy-scale campus envelope; source measurements remain untouched.
  const campus = track.course.id === 'early-birds' && style === 'business-park';
  const placements: Placement[] = [],
    buildings: StreetBox[] = [],
    occupied: StreetBox[] = [...existing];
  const ledger = new PlacementLedger(track, occupied);
  const stretch = (p: StreetBox) =>
    dressingAt(dressing, p.s, Math.sign(p.lateral))?.id ?? 'unassigned';
  const shoulder = sceneryFor(track.course);
  const shoulderMargin =
    Math.max(...track.samples.map((p) => shoulderAt(shoulder, p.s).out)) -
    track.roadWidth / 2 +
    0.15;
  const at = (s: number, side: number) => {
    const intervals = dressingAt(dressing, s, side)?.frontage;
    return intervals === undefined
      ? frontageAt(data, realAt(track, s), side)
      : (intervals.find((r) => s >= r.fromM && s < r.toM)?.class ?? 'unknown');
  };
  const place = (
    prop: string,
    s: number,
    side: number,
    lateral: number,
    hx: number,
    hz: number,
  ): StreetBox => {
    lateral = Math.abs(setbackAt(track, s, side * lateral));
    const p = toWorld(track, s, side * lateral);
    return {
      prop,
      s,
      lateral: side * lateral,
      x: p.x,
      y: p.y + 0.15,
      z: p.z,
      yaw: Math.atan2(-side * Math.cos(p.heading), -side * Math.sin(p.heading)),
      hx,
      hz,
    };
  };
  const add = (p: StreetBox, building = false) => {
    if (!ledger.reserve(p, stretch(p), p.prop === 'curbCar' ? shoulderMargin : 0.15)) return false;
    placements.push(p);
    if (building) buildings.push(p);
    return true;
  };
  for (const kind of ['finish', 'prime', 'kom', 'kite'] as const)
    for (const { at: s } of pieces(track.course, kind))
      for (const p of archPosts(track, s))
        reserveStreet(
          {
            prop: 'archPost',
            s,
            lateral: p.side * ARCH_POST.lateral,
            x: p.x,
            y: p.y,
            z: p.z,
            yaw: 0,
            hx: ARCH_POST.width / 2,
            hz: ARCH_POST.width / 2,
          },
          occupied,
        );
  // Mapped boxes have priority. Neither collisions nor sparse mapping license a fake replacement.
  for (const measured of data.buildings) {
    const office = campus && measured.class === 'commercial/office-park';
    const b = office
      ? {
          ...measured,
          width: Math.min(36, measured.width),
          depth: Math.min(28, measured.depth),
          height: Math.max(5, Math.min(8, measured.height)),
        }
      : measured;
    const s = gameAt(track.course, b.atM),
      side = Math.sign(b.lateral) || 1;
    const home = b.class === 'residential';
    const p = place(
      b.facility ?? (home ? 'residentialHouse' : office ? 'officeBlock' : 'mappedBuilding'),
      s,
      side,
      office ? track.roadWidth / 2 + 23 + b.depth / 2 : Math.abs(b.lateral),
      b.width / 2 + 0.02,
      b.depth / 2 + 0.02,
    );
    const box = {
      ...p,
      variant: Math.floor(hash2(Math.round(s), side, 91) * 24),
      yaw: office
        ? p.yaw
        : b.yaw - toWorld(track, s, 0).heading + (b.lateral * Math.sin(b.yaw) > 0 ? Math.PI : 0),
      building: {
        width: b.width,
        depth: b.depth,
        height: b.height,
        home,
        frontage: b.class,
        ...(b.facility && { facility: b.facility }),
      },
    };
    if (
      at(s, side) === 'unknown' ||
      (dressingAt(dressing, s, side)?.frontageOverride && at(s, side) !== b.class)
    ) {
      ledger.record(box, stretch(box), 'frontage');
      continue;
    }

    add(box, true);
  }
  if (dressing) {
    dressFixtures(track, dressing, add, true);
    dressFixtures(track, dressing, add);
  }
  for (let s = 11; s < track.length; s += 22) {
    for (const side of [-1, 1]) {
      const cls = at(s, side);
      const dress = dressingAt(dressing, s, side);
      const run = data.runs.find(
        (r) =>
          r.side === (side < 0 ? 'left' : 'right') &&
          realAt(track, s) >= r.fromM &&
          realAt(track, s) < r.toM,
      );
      if (cls === 'residential') {
        if (
          dress &&
          dress.utilityEveryM > 0 &&
          Math.floor(s / 22) % Math.max(1, Math.round(dress.utilityEveryM / 22)) === 0
        )
          add(dressingBox(track, 'dressingUtility', s + 9, side, 6.8));
        if (
          run?.footprintsUnmapped ||
          (dress?.frontageOverride &&
            !data.buildings.some(
              (b) =>
                Math.sign(b.lateral) === side && Math.abs(gameAt(track.course, b.atM) - s) < 11,
            ))
        ) {
          const variant = Math.floor(hash2(Math.round(s), side, 91) * 24);
          const setback = 6 + 3 * hash2(Math.round(s), side, 27);
          const width = variant % 4 === 0 ? 10 : 12;
          const depth = variant % 4 === 0 ? 6 : 8;
          const height = variant % 4 === 1 ? 6 : 3;
          const p = place(
            'residentialHouse',
            s,
            side,
            track.roadWidth / 2 + setback + depth / 2,
            width / 2 + 0.02,
            depth / 2 + 0.02,
          );
          if (dress?.houses.length) {
            const prop = dress.houses[variant % dress.houses.length]!;
            add(dressingBox(track, prop, s, side, track.roadWidth / 2 + setback + 4.02), true);
          } else if (!dress)
            add({ ...p, variant, building: { width, depth, height, home: true } }, true);
        }
        // Each yard, tree and parked car uses the same whole-footprint ledger as buildings.
        if (dress) {
          add(place('residentialDrive', s - side * 5.5, side, 6, 1.5, 2.1));
          const fence = dress.wallSide === side ? 'dressingWall' : dress.fence;
          if (fence) add(dressingBox(track, fence, s, side, 8.8));
          if (
            dress.tree &&
            dress.treeEveryM > 0 &&
            Math.floor(s / 22) % Math.max(1, Math.round(dress.treeEveryM / 22)) === 0
          )
            add(dressingBox(track, dress.tree, s - 9, side, 8));
          if (
            dress.flagsEveryM > 0 &&
            Math.floor(s / 22) % Math.max(1, Math.round(dress.flagsEveryM / 22)) === 0
          )
            add(dressingBox(track, 'dressingFlag', s + 6, side, 8.8));
        } else if (add(place('residentialYard', s, side, 8.8, 8, 0.5)))
          add(place('residentialDrive', s - side * 5.5, side, 6, 1.5, 2.1));
        if (!dress) add(place('streetTree', s - 8, side, 6.6, 1, 1));
        if (hasCenterlineRule(track.course) && Math.round(s / 22) % 3 === 0) {
          const p = place(
            'curbCar',
            s + 5,
            side,
            Math.max(track.roadWidth / 2, shoulderAt(shoulder, s + 5).out) + 3.5,
            1.02,
            2.2,
          );
          add({ ...p, yaw: Math.PI - toWorld(track, s + 5, 0).heading });
        }
      } else if (cls === 'school/park/green') {
        if (
          at(Math.max(0, s - 10), side) === cls &&
          at(Math.min(track.length - 0.001, s + 10), side) === cls
        )
          add(place('parkLawn', s, side, 21, 10, 9));
      }
    }
  }
  if (campus) {
    // Keep the established street-tree row before filling lots behind it.
    for (const p of planUrban(track, style, corners, actorScale).placements)
      if (p.prop === 'yardTree') add({ ...p, hx: 4.5, hz: 4.5 });
    // Known office runs use offices; unknown frontage keeps the selected campus style.
    // No corner exclusion radius: the whole-footprint ledger checks the actual road ribbon.
    const stations = [
      ...corners.map((c) => c.gameM),
      ...Array.from({ length: Math.ceil(track.length / 18) }, (_, i) => 9 + i * 18).filter(
        (s) => s < track.length,
      ),
    ];
    for (const s of stations) {
      for (const side of [-1, 1]) {
        const cls = at(s, side);
        if (cls !== 'commercial/office-park' && cls !== 'unknown') continue;
        const width = 24,
          depth = 18;
        const p = place(
          'officeBlock',
          s,
          side,
          track.roadWidth / 2 + 23 + depth / 2,
          width / 2 + 0.02,
          depth / 2 + 0.02,
        );
        add(
          {
            ...p,
            building: {
              width,
              depth,
              height: Math.floor(s / 36) % 2 ? 8 : 5,
              home: false,
              frontage: 'commercial/office-park',
            },
          },
          true,
        );
        add(place('officeParking', s, side, track.roadWidth / 2 + 13 + 4, 15, 4));
      }
    }
  }
  // Keep unknown's existing recipe. Retail and offices continue using their established kits.
  for (const recipe of [...new Set([style, 'city-streets', 'business-park'] as const)]) {
    if (!recipe) continue;
    const legacy = planUrban(track, recipe, corners, actorScale);
    for (const p of legacy.placements) {
      if (
        campus &&
        (p.prop === 'officeBlock' || p.prop === 'officeParking' || p.prop === 'yardTree')
      )
        continue;
      if (dressing && p.prop === 'crowdBarrier') continue;
      if (dressingAt(dressing, p.s, Math.sign(p.lateral))?.frontage?.length === 0) continue;
      const cls = at(p.s, p.lateral),
        want =
          cls === 'unknown'
            ? style
            : cls === 'main-street/retail'
              ? 'city-streets'
              : cls === 'commercial/office-park' || cls === 'industrial/warehouse'
                ? 'business-park'
                : undefined;
      if (p.prop === 'crowdBarrier' ? recipe !== style : want !== recipe) continue;
      const b = legacy.buildings.find((b) => b === p);
      const [hx, hz] =
        p.prop === 'officeParking'
          ? [15, 4]
          : p.prop === 'yardTree'
            ? [4.5, 4.5]
            : p.prop === 'crowdBarrier'
              ? [0.35 * actorScale, 2.57 * actorScale]
              : p.prop === 'lampPost'
                ? [0.6 * actorScale, 0.6 * actorScale]
                : [2.8, 1.2];
      const box =
        b && cls === 'industrial/warehouse'
          ? { ...b, prop: 'mappedBuilding' }
          : (b ?? { ...p, hx, hz });
      // Barrier origin is its end, not its center.
      const checked =
        p.prop === 'crowdBarrier'
          ? {
              ...box,
              x: p.x + Math.sin(p.yaw) * 2.5 * actorScale,
              z: p.z + Math.cos(p.yaw) * 2.5 * actorScale,
            }
          : box;
      if (ledger.reserve(checked, stretch(checked))) {
        const placed =
          b && cls === 'industrial/warehouse'
            ? {
                ...p,
                prop: 'mappedBuilding',
                building: {
                  width: b.hx * 2 - 0.04,
                  depth: b.hz * 2 - 0.04,
                  height: 4,
                  home: false,
                  frontage: cls,
                },
              }
            : p;
        if (b) {
          const building = { ...b, ...placed };
          placements.push(building);
          buildings.push(building);
        } else placements.push(placed);
      }
    }
  }
  return { placements, buildings, occupied, ledger };
}
