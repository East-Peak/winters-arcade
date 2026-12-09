# Course route

Run `npm run course:route <id>` before `course:sheet` and `course:draft`.
This reads `courses-src/<id>/recipe.json` and writes `route.gpx` in that folder.
Use `--out check-output/route.gpx` to inspect a candidate without replacing the route.
Use `--offline` to rebuild from `courses-src/<id>/cache/route/` without any requests;
a missing cache entry fails rather than falling back to the network.

The recipe is an object with exactly these fields:

```json
{
  "name": "Coastal lap",
  "shape": "loop",
  "waypoints": [
    [37.25, -122.38],
    [37.31, -122.39],
    [37.3, -122.27]
  ]
}
```

`name` is a nonblank string of at most 200 characters. `shape` is `loop`,
`out-and-back`, or `point-to-point`. Supply 2–100 `[latitude, longitude]` pairs
in riding order, with at least two distinct positions. Coordinates must be finite
numbers in latitude ±90 and longitude ±180. The first waypoint is the start.
A loop appends the start unless already repeated. An out-and-back routes outbound
only, then reverses the sampled points and elevations without duplicating the
turnaround. A point-to-point ends at the last waypoint.

OSRM's demo **driving** profile follows the pinned waypoints; inspect the candidate
for road suitability. This is not a bicycle access or safety assessment. The line
is sampled every 25 meters with its exact endpoints retained. USGS 3DEP supplies
bilinear elevations in batches of at most 60; missing coverage fails the build.
Only coordinates and service options are sent. The recipe name is never sent.

Responses are size-capped and validated before caching. Requests use only HTTPS
on the two service hosts, reject redirects, retry failures with exponential
backoff, and pause at least one second between requests to each service.
The cache stores reduced geometry and heights, not error responses. Commit the
recipe and cache together to preserve reproducibility. GPX has one track named
`lap`, six-decimal coordinates, and elevations in meters to one decimal place.
Printed distance and positive elevation gain use that serialized precision, with
no elevation smoothing; climb can differ with sampling density and terrain data.

## Trace a supplied recording or route

```sh
npm run course:trace copper-circuit -- --from recording.gpx --name "Copper Circuit" --note "Supplied shared route"
```

This local tool writes `courses-src/<id>/route.gpx`, `recipe.json`, and `SOURCES.md`.
It does not request routing or elevation services. Any existing output file requires
`--force`. The recipe is a thinned reference copy (at most 100 waypoints), **not an
input to re-run through `course:route`**: routing would change the traced line.

The importer accepts one continuous GPX track segment or route, up to 20 MB.
Only latitude, longitude, and optional elevation survive. Metadata, names,
authors, links, timestamps, and extensions are discarded. XML declarations and
comments are ignored; DTDs and custom entities are rejected. Multiple segments
are rejected rather than joined across an unrecorded gap. Processing is bounded to 1,000,000
detection samples and 10 million simplification comparisons; overly complex
geometry fails explicitly. Output must also fit the downstream 8 MB GPX limit.

For repeated loops, nearby returns in the same direction after at least 300 m
vote for a lap distance. Sparse edges are interpolated to 5 m first so returns
can match even when the original samples fall at different positions. The tool lists complete laps and their lengths, then
uses a point-by-point median when at least five complete laps are detected.
Only laps within 2 percent of the median lap length contribute. A bounded
whole-lap phase alignment (within 15 m of the detected seam) establishes a common
start; each lap is sampled at equal fractions of its traveled distance with the
same point count (about one point per meter). Latitude, longitude, and height
are each the median at that index, averaging the central pair for even counts.
The median samples are retained without additional corner smoothing.
The report and sources identify the method and number of contributing laps.
With fewer than five laps, the tool chooses an interior lap closest to the median
length (ties favor the middle). Use `--single` to retain that behavior for longer
recordings.
Use `--lap N` to select a listed lap, numbered from 1; it takes precedence over `--single`. Lead-ins and incomplete
trailing laps are excluded when repetition is detected. Without repetition,
the whole recording is used: endpoints within 30 m imply a loop, otherwise a
point-to-point. Lap detection is a geometric heuristic; check the reported count
and length, especially with crossings, sparse samples, or GPS drift.

Use `--shape loop|out-and-back|point-to-point` to override the shape. Explicit
out-and-back and point-to-point inputs use the whole recording. A loop must end
within 30 m of its start; the seam is interpolated at the same spacing as the lap.
An out-and-back recording must include both directions, return within 30 m, and
retrace the outbound line within 20 m at matching distances. Its outbound half
is cleaned and mirrored exactly to satisfy the course ring format.

Stationary samples within 0.5 m are removed. For single-lap output, light smoothing moves each interior
sample by at most 0.75 m; simplification allows another 0.6 m of lateral error
and 0.25 m of elevation error. Corners are retained and edges subdivided to at
most 10 m spacing. Elevations come from the supplied file and are interpolated;
missing values become zero before interpolation and median aggregation, with a
warning in the report and sources. Recorded heights below -5 m trigger a separate
warning about possible device calibration; this heuristic does not consult local
terrain and can flag legitimate below-sea-level locations. No automatic height
correction is applied. `--height-offset <meters>` adds a finite signed constant
to every output height, including zero-filled missing heights. The offset is
recorded in `SOURCES.md` and the GPX description; the warning still refers to the
original recorded heights. Direction
uses signed area for loops; open routes and out-and-backs report “not applicable.”
Reported length and height range use the serialized GPX precision.

`--name` sets the recipe name and starts both the sources heading and GPX description; `--note` supplies the provenance text in
`SOURCES.md`. Neither value is taken from input metadata, and the input filename
is not copied into generated files. With no name or note, neutral defaults are
used. Keep private information out of these explicit options.

Race names are XML-escaped in GPX. The downstream course-ring reader currently
rejects descriptions containing XML entities (for example, an ampersand in a
name); tracing itself preserves those names correctly.
