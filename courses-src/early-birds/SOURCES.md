# Early Bird Training Criterium sources

- One lap traced from a supplied recording, not routed.
- Lap length: 1.056 km (0.656 mi).
- Direction: counter-clockwise.
- Laps found in the file: 13; median contributors: 13.
- Early Bird Training Criterium. One lap traced from a supplied recording, not routed. Method: median of 13 clean laps. Heights from the supplied file; missing heights set to zero before the height offset.
- Snapped to mapped roads: 100 percent of vertices, mean offset 2.8 m, max 11.0 m; ways Gateway Avenue [6386106], Shea Center Drive [93808881], Collier Canyon Road [162934418], Constitution Drive [260869685].
- Confidence: high.
- Source note: Owner's own recording of the race, one lap traced (median of the clean laps), counter-clockwise, snapped to OpenStreetMap roads from a local extract
- recipe.json is a thinned reference copy and must not be re-run through `course:route`.

## Lap rebuilt from the owner's recording (2026-12-11)

- This lap replaces the earlier one, which was routed through guessed waypoints and ran clockwise on a different road for about a tenth of its length. The 2026-12-09 geometry repair (removal of an access tail) described the old lap and no longer applies.
- Roads along the lap, from the local OpenStreetMap extract, in lap order from the line: Constitution Drive, Shea Center Drive, Gateway Avenue, Collier Canyon Road, Constitution Drive. Four left turns of about 90 degrees.
- Heights come from the recording (111.4 to 115.6 m), not from USGS 3DEP as before. The raw recording is not stored in the repository; only this derived single lap is.
- Start and finish: placed from the owner's reference material at the midpoint of the Constitution Drive straight (riders heading east, the open field and the freeway on their right), good to roughly 30 m. The route file was rotated to begin there (same points, same direction, same shape, same 1.056 km); it previously began at the recording's seam partway along Gateway Avenue. The recording itself carries no timestamps, so the line could not be read from speed. Spectators and staging gather near the Collier Canyon Road and Constitution Drive corner.
- Snapping moved the lap by 2.8 m on average (6.9 m at most) from the unsnapped median lap, which measures 1.042 km; the snapped lap is 1.056 km because it follows the mapped corners.
- Aerial road widths were re-read for this route on 2026-12-11 from NAIP imagery (USGS National Map): 9 to 18 m, median 11 m, corners withheld as unknown, no alignment findings. Visual estimate at 0.6 m pixels, about 1 to 2 m uncertainty; parked cars not subtracted.
- When the start moved to the Constitution Drive midpoint (2026-12-11), the imagery was re-read by position, not re-measured: the same observations were re-cut to 25 m cells from the new origin, and the aerial stage was rerun for the rotated route. A cell that straddles two earlier cells of different width takes the narrower (three cells: 425 to 450 m, 500 to 525 m, 725 to 750 m). A cell that touches any withheld corner cell stays unknown, so the withheld share grew and 76.3% of the lap is now measured. Widths by road: Constitution Drive 9 m, Shea Center Drive 12 m, Gateway Avenue 10 to 11 m, Collier Canyon Road 17 to 18 m.

## Scenery stages regenerated for the rebuilt lap (2026-12-11)

- Course sheet (roads by lap meter), frontage and look were rebuilt from the new route. The sheet's road list now reads Constitution Drive (0 to 175 m), Shea Center Drive, Gateway Avenue, Collier Canyon Road, Constitution Drive (925 m to the line). The OpenStreetMap layers came from the local California extracts used before (no network). Weather stays unavailable: the race has no scheduled date.
- Fetched 2026-12-11 from the USGS / MRLC map service (www.mrlc.gov, WMS GetMap), by the sheet script with its generic user agent, one request each, only the bounding box of the route sent: NLCD 2021 tree canopy `nlcd_tcc_conus_2021_v2021-4` and NLCD 2021 land cover `NLCD_2021_Land_Cover_L48`. Both small grids are cached in `cache/sheet/`. Canopy beside the road is 0 to 9 percent (bare to sparse); land cover is developed, medium to high intensity.
- Attempted, not obtained: the landmarks layer (OpenStreetMap Overpass, three public mirrors tried by the script; the main host answered that queries from this client are permanently banned and a mirror returned an error page). No landmarks are recorded, as in the earlier sheet. Nothing was retried in a loop and the ban was not worked around.
- Frontage and character were measured from the local OpenStreetMap extracts (no network): the left side is commercial or office-park for the whole lap, the right side is commercial or office-park from 375 to 650 m (Gateway Avenue) and otherwise unmapped. Six mapped buildings (office-park blocks 70 to 100 m back from the road) are placed. Spectators and staging have no data field in this pipeline; none were added.
