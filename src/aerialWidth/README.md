# Aerial width evidence

Run `node scripts/courses-aerial.mjs [course-id ...]` from the repository. With no
IDs it processes all criteriums, Cats Hill first. Add `--offline` to prohibit new
network requests and reproduce the cached evidence. No game geometry or runtime
width profile is activated. Requires the approved external Pillow/NumPy venv at
`/private/tmp/claude-501/s/164945231030/scratchpad/aerial/venv`.

Only `imagery.nationalmap.gov` is contacted, with `course-tools/1.0`. One serial
client spaces request starts by at least one second, retries transient errors
four times total with exponential backoff, forbids redirects, and caches every
HTTP response including failures. Metadata and image requests contain public
course bounding boxes and fixed service parameters, never course names or user
information. Every response and every derived image stays in
`/private/tmp/claude-501/s/164945231030/scratchpad/aerial/<course-id>/`.

Catalog acquisition dates and native resolution take precedence over the service
mosaic's nominal 0.3 m pixels. Four-band primary rasters are pinned by catalog ID;
exports disable the color stretch. TIFF's fourth extra sample is NIR, retained
numerically, never composited as display alpha. Pixel centers, EPSG:3857 bounds,
resolution and hashes are recorded; Pillow validates dimensions and TIFF
georeferencing. Ground width uses the local Mercator scale, not projected meters.
Route length uses the existing geographic route distance convention.

## Output contract

`courses-src/<id>/out/aerial-width.json` is an observation layer, schema 1:

- `route`: GPX hash, route/start/units frame hash, forward track order, start anchor,
  and real-route length. Corrections must match this identity exactly.
- `candidates`: every 5 m cross section, including null unknowns, diagnostic reason,
  signed edges, width, offset and uncalibrated support score in `confidence`.
- `samples`: same grid, but isolated spectral boundaries become unknown. Both
  edges must agree within 1.2 m with an adjacent 5 m sample. No gap interpolation.
- `stretches`: compact intervals with `startM`, `endM`, `widthM`, `offsetM`,
  `confidence`, `source: "aerial"`, and `minWidthM`. Similar consecutive samples
  merge (within 0.6 m of the interval's first width/offset); the representative
  remains the first sample and the minimum survives. Null intervals stay null.
- `features`: raw pinch/flare and island-or-occlusion **candidates**, including
  location, narrowest sample width and whether adjacent support was found. A
  short pinch is retained even when it cannot be promoted to supported evidence.
- `reference`: Cats lap-sheet estimates, mapped from game coordinates using its
  explicit corner anchors. Upper two bend positions remain uncertain.
- `resolved`: split at every evidence boundary, including sub-5 m corrections;
  owner overrides aerial, reference fills unknown aerial. No arbitrary metadata
  from a sample is spread into these intervals.
- `provenance` and `aerial-source.json`: acquisition dates, service version/date,
  metadata/catalog hashes, pinned raster IDs, CRS, per-tile bbox/hash, native
  resolution(s), scratch paths, credit and unknown registration uncertainty.
  Course manifest `sources.aerial` mirrors this receipt; its `aerial-width` stage
  hashes code, source identity and generated evidence without attesting other stages.

Positive `offsetM` means road center minus route, to the right in track order.
The route's offset from road center is its negative. Unknown offsets stay null;
reference footage does not establish asymmetric offsets. Width is an estimate of
curb-to-curb pavement, **not usable racing width** or a surveyed boundary.

`width-corrections.json`, if present beside `course.json`, contains `route` and
ordered, nonoverlapping `stretches` in the same interval shape with source `owner`.
A null owner width explicitly withholds evidence and outranks generated values.
The producer never writes corrections. Invalid/stale corrections fail closed.

The crit-width spec's `width.json` is a complete positive, seam-matched knot
profile. This sparse evidence cannot safely instantiate it without resolving
unknowns. Its consumer should select approved intervals, retain their source IDs
and confidence (0.7 support = medium; reference 0.3–0.5 = low/medium), and make
any taper/default/closure choices explicitly. Do not turn null into zero, infer
parking clearance, scale physical widths with route compression, or activate the
review-required output automatically. No changes were made to the crit-width worktree.

## Limits and review

NDVI rejects vegetation; brightness rejects dark shadow. Material/brightness jumps
and local texture select candidate edges on five profiles across a 6 m window.
At least four must agree. An additional neighboring route sample is needed for
supported evidence. This suppresses isolated cars/seams but cannot prove that a
persistent edge is a curb. Confidence is a support category, not a probability.
Unknown alignment and at least two native pixels of width quantization limit
precision; decimals represent the grid, not survey accuracy. Pinches are review
candidates, never automatically accepted racing restrictions.

Overlays show blue route, green supported edges and red unknowns, with width labels
every 50 m. Each course has a spatial mosaic `summary.png`. No imagery enters the
repository. `dressing` reports an NDVI vegetation proxy in the ±20 m profile;
canopy cover and building setback remain null because NDVI alone cannot separate
grass from canopy or reliably identify roof/curb geometry. Missing values are not
zero. Validate the review overlays and resolve ambiguous boundaries before use.
