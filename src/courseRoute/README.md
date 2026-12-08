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
