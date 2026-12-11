/** Shared planning envelopes and prop-sheet sizes; no geometry imports in the planner. */
export const HILL_TOWN_SIZES: Readonly<Record<string, readonly [number, number, number]>> = {
  hillTownStore: [12, 8, 10],
  hillTownCottage: [10, 5, 8.02],
  hillTownBarrier: [5, 2.72, 1.22],
  hillTownMesh: [5.08, 1.5, 0.08],
  hillTownPine: [7, 16, 7],
};
