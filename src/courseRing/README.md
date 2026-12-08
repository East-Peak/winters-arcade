# Course outlines

`npm run course:ring -- <id>... [--force] [--index]` generates picker outlines from
`courses-src/<id>/route.gpx`. Use `--all` instead of ids to walk every course folder.
The GPX reader accepts the single elevated track format written by `course:route`,
up to 8,000,000 bytes. It does not accept general-purpose GPX files.

Existing rings with `source: "compiled"`, or legacy rings with no source field,
are preserved unless `--force` is supplied. Routed rings are refreshed. With
`--all`, a course without either a route or a saved ring is reported as skipped;
an explicitly requested missing route is an error.

Shape comes from the neighboring `recipe.json`, defaulting to `loop`. An
`out-and-back` must retrace the exact outbound points, as `course:route` writes it;
only the outbound leg is drawn. A `point-to-point` outline includes both ends.
Consumers should close only loops, including legacy rings with no shape field.
The 240 outline points use the compiled ring's smoothing and horizontal scale;
heights remain in meters above the smoothed low point.

Routed `lapM` and `climbM` describe the entire recorded GPX, including the return
leg. Climb uses `courseRoute/totals` (currently the sum of positive elevation
changes, without smoothing). A visual loop seam does not add to recorded distance.
Legacy compiled `climbM` remains the smoothed height range for compatibility.

`--index` writes `courses-src/rings.index.json` from every shipped compiled road and
saved ring, including courses not named in the command. Compiled roads take precedence,
matching `ringFor`, so Winters and the Cantelow slice are included without saved rings.
Use `npm run course:ring -- --index` to refresh only the index. Each entry includes `maxHeightM`;
the top-level `maxHeightM` supplies a shared vertical scale. Names prefer
`recipe.json`, then `course.json`, then the folder id. Top-level `maxClimbM`
retains each source's climb semantics described above.

`ringFor` prefers shipped compiled roads, then saved rings. Generate a ring
before importing the picker so the eager file lookup can include the new course.
