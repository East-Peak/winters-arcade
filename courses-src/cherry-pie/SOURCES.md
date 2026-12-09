# Cherry Pie Criterium: where the lap comes from

- Venue: Napa Valley College campus, Napa, CA (2023 and 2024 editions). Clockwise per the 2024 flyer.
- The lap is traced, not routed: the circuit uses campus lots and service roads that the road
  router cannot follow. `route.gpx` is one lap taken from a public route file the owner supplied,
  densified to about 10 m; `recipe.json` holds that lap's points for reference and must not be
  re-run through `course:route` (the router would snap it to public roads).
- Lap length about 1.9 km (1.18 mi); published figures say about 1.1 mi and 16 corners.
- Heights are the ones in that file, not USGS samples.

## Geometry repair (2026-12-09)

Point 151 is a 1.746 m eastward spike between the southbound approach and southwest exit: turns +109.235 and -143.950 degrees at points 150–151. Removed only original zero-based GPX point 151; no point moved or added.

Measured closed GPX lap, using the compiler’s equirectangular ground-distance formula: 1916.141 m before; 1913.068 m after. The after length includes the closing edge between retained endpoints. Recipe retained as provenance; rerouting it would reintroduce the artifact.

Updated course.json lap length, finish, and final section end to 1913.1 m. Earlier section boundaries precede the removed point and stay unchanged.

Remaining geometry concern: successful compilation does not establish a rideable line everywhere. On the repaired route, the compiler produces backward joining lines between real-distance anchors 419.532–423.197 m and 542.672–546.552 m (joining lengths 1.527 m and 3.463 m). The HEAD compiler and edited compiler produce identical geometry for this repaired route, so the lane-room extension did not introduce these. They remain unresolved. The draft counts 15 corners versus the published 16; the source direction also remains inconsistent with the flyer. No further points were removed to force those facts to agree.
