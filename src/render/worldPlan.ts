import { pieces } from '../track/course';
import type { Track } from '../track/types';
import { treeKeepOutLakes } from './lakes';
import { obstacleOf, obstaclesOf, treeKeepOut } from './keepOut';
import { planRoadside, type RoadsidePlan } from './roadside';
import { settleRoadside } from './settle';
import { sceneryFor } from './sceneryRecipes';
import type { SceneryTable } from './sceneryZones';
import type { TerrainField } from './terrainField';
import {
  planCreekTrees,
  planGroves,
  planOrchard,
  planScatter,
  planScrub,
  planWindbreaks,
  type Clear,
  type PlannedTree,
} from './treePlan';

/*
 * What stands in the country, as data: the props of the library first, then every tree, each kind
 * keeping off the ground the things before it hold. Nothing here draws; the scene plants this plan.
 */

export interface WorldPlan {
  readonly zones: SceneryTable;
  readonly roadside: RoadsidePlan;
  /** Ground taken by a placed thing (a disc round each): flat ground cover keeps off it. */
  readonly clear: Clear;
  /** The tree lists in the order they are planted: scattered, orchard, windbreak, creek, grove, scrub. */
  readonly treeLists: readonly (readonly PlannedTree[])[];
}

export function planWorld(track: Track, field: TerrainField, balesLateral: number): WorldPlan {
  const zones = sceneryFor(track.course);
  const roadside = settleRoadside(
    track,
    field,
    zones,
    planRoadside(track, field, zones, balesLateral, obstacleOf),
  );
  const discs: Clear = (x, z) =>
    roadside.footprints.some((f) => (x - f.x) ** 2 + (z - f.z) ** 2 < f.r * f.r);
  // The trees keep off every placed thing's box and every lane, a vehicle's and a lane's middle from under their crowns.
  const boxes = treeKeepOut(obstaclesOf(track, roadside.placements, roadside.strips));
  const lake = treeKeepOutLakes(track);
  const keep: Clear = (x, z, crown) => discs(x, z) || boxes(x, z, crown) || lake(x, z, crown);
  const feed = pieces(track.course, 'feed')[0];
  // Where no zone plants orchard rows, they still stand along the first feed zone, as they always did.
  const orchardSpan = feed ? { from: feed.start - 40, to: feed.end + 150 } : null;
  return {
    zones,
    roadside,
    clear: discs,
    treeLists: [
      planScatter(field, zones, track, keep),
      planOrchard(track, field, zones, orchardSpan, keep),
      planWindbreaks(track, field, zones, keep),
      planCreekTrees(track, field, zones, keep),
      planGroves(track, field, zones, keep),
      planScrub(field, zones, track, keep),
    ],
  };
}
