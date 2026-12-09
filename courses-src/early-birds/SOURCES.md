# Early Bird Training Criterium: route provenance

The existing recipe routes a loop through its listed waypoints. Exact race-line placement is unconfirmed.

## Geometry repair (2026-12-09)

The lap seam reverses along an overlapping access tail: the first points head west then north, while the final points return south then east over the same corridor. Removed only original zero-based points 0–3 and 44–47, retaining points 4–43. The compiler closes from retained point 43 to retained point 4 across the junction. No point moved or added. This moves the route origin past the access tail; the exact junction and real finish location are not established by these samples. The deleted samples trace the redundant tail, not a distinct second street.

Measured closed GPX lap, using the compiler’s equirectangular ground-distance formula: 1134.015 m before; 971.932 m after. The after length includes the closing edge between retained endpoints. Recipe retained as provenance; rerouting it would reintroduce the artifact.

Updated course.json lap length and finish to the repaired length (0.1 m precision). Section boundaries shift by the removed 98.646 m prefix; the last section ends at the new lap length.
