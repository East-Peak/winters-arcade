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
- Roads along the lap, from the local OpenStreetMap extract: Gateway Avenue, Collier Canyon Road, Constitution Drive, Shea Center Drive, Gateway Avenue. Four left turns of about 90 degrees.
- Heights come from the recording (111.4 to 115.6 m), not from USGS 3DEP as before. The raw recording is not stored in the repository; only this derived single lap is.
- The recording carries no timestamps, so no start or finish line can be read from speed. The lap starts where the traced file's lap starts, partway along Gateway Avenue; the real line is unconfirmed.
- Snapping moved the lap by 2.8 m on average (6.9 m at most) from the unsnapped median lap, which measures 1.042 km; the snapped lap is 1.056 km because it follows the mapped corners.
- Aerial road widths were re-read for this route on 2026-12-11 from NAIP imagery (USGS National Map): 9 to 18 m, median 11 m, 85.8% of the lap measured, corners withheld as unknown, no alignment findings. Visual estimate at 0.6 m pixels, about 1 to 2 m uncertainty; parked cars not subtracted.
