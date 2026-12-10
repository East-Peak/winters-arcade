# Offline OpenStreetMap layers for course sheets

Generate a job in this repository (Node and the repository's npm dependencies are needed):

```sh
npm run course:extract-job -- pescadero --out job.json
# Multiple courses:
npm run course:extract-job -- pescadero winters --out job.json
```

Use `--` after the npm script name: npm otherwise consumes options such as `--out`
and `--seed` before the script sees them. The job uses the same GPX track selection,
route sampling, coordinate rounding, and six layer specs as the sheet. It includes
both the original route and the sampled lines used in the live queries.

Copy `job.json` and `scripts/osm-extract-layers.py` to a Linux box with a regional
California OSM file. No root access, Node, Overpass server, or repository checkout
is needed on that box. Python 3.10 or newer is required:

```sh
python3 -m venv "$HOME/.venvs/osm-sheet"
"$HOME/.venvs/osm-sheet/bin/python" -m pip install osmium
mkdir -p "$HOME/osm-tmp"
TMPDIR="$HOME/osm-tmp" "$HOME/.venvs/osm-sheet/bin/python" osm-extract-layers.py \
  california-latest.osm.pbf job.json --out layers --limit-seconds 900
```

The Python program depends only on `osmium` beyond the standard library. The
native filtering API was verified with Python 3.12 and osmium 4.3.2. It also
accepts `.osm` XML. All courses share the following scans:

1. A relations-only scan records members and selects tagged relations. Nodes and
   ways are skipped by the native reader.
2. A cheap nodes-and-ways prefilter builds a native `sparse_mem_array` location
   index before a native `KeyFilter`. Only relevant tag keys reach Python. Native
   WKB construction reads way coordinates without Python callbacks per vertex;
   conservative boxes then select candidate IDs against the union of course
   corridor boxes. This pass does not convert tag dictionaries or run selectors
   and exact distance checks for distant features.
3. The feature scan uses separate native node/way `IdFilter`s followed by the tag
   filter. Only spatial candidates reach Python. Way locations are read from the
   existing index without inserting duplicate nodes. Exact spherical distance
   tests and selectors run here, once per distinct selector set per feature.
4. A ways-only member scan uses native `IdFilter` for selected relations' ways
   not already stored, including untagged and distant members. Relation node
   members come directly from the location index.

Pyosmium 4.3.2 has no native spatial filter. The cheap prefilter still receives
statewide tagged objects in Python; it moves expensive geometry/selector work
behind native ID filtering. Boxes conservatively include spherical arc bulges,
dateline crossings, and segments crossing a course with both vertices outside.
Selecting only nodes inside course boxes would incorrectly lose those segments.

The sparse index uses about 16 bytes per node (about 2.4 GB for 150 million
nodes), plus allocation overhead, reader buffers, relation storage, and output
staging. It scales with node count, not the largest OSM ID. This avoids the old
disk-backed location index; 16 GB RAM is the target, not a measured statewide
peak. Relation geometry is stored in SQLite. Temporary files live in a hidden
staging directory under `--out`, so final file replacements stay on one
filesystem. Allow space there for relation storage and a second copy of outputs.

A separate supervisor prints flushed progress to stderr at least every 30 seconds,
even while native code is scanning without yielding. It shows the phase, objects
read **after native filters**, output matches (including one match per destination),
and elapsed time. Pyosmium does not expose a native total-object counter in this
API; the count deliberately excludes rejected objects rather than adding Python
callbacks for all 150 million nodes. Counts can stay unchanged during a native
scan. `prefilter objects` is a separate counter for objects inspected by the cheap
bounding-box pass; it is not hidden in the feature-pass count. The summary also
records `prefilterObjects` and `featureObjects`. `--progress-seconds 5` shortens the interval; values above 30 are capped.

`--limit-seconds 900` terminates the worker and exits with code 124 after 15 minutes.
The limit is optional; without it the run has no deadline. The supervisor also
cleans up staging after a worker failure or timeout. Validation, geometry
emission, finalization, and publication failures are isolated by course. Successful
courses publish even if another course fails. The CLI prints each course's status
and returns 1 if any failed; warnings alone return 0. Shared input/reader/storage
failures can still stop the run, and a deadline returns 124.

`meta.json` is the run summary: `courses` maps each course ID to `status`,
`warnings`, and (on failure) `error`; `failedCourses` lists the failures. Only use
courses marked `ok` in a completed run's summary. Failed course files can be old
or partially replaced; successful course files are usable even when exit code is

1. Each file replacement is atomic, but publication is not a directory transaction.
   An interrupted run can leave old metadata: do not use a timed-out or interrupted
   run as a completed extraction. `meta.json` is replaced last.

Copy the resulting `layers` directory back, including its `meta.json`, then run:

```sh
npm run course:sheet -- pescadero --seed /path/to/layers
# If the other services are already cached, prohibit all network access:
npm run course:sheet -- pescadero --seed /path/to/layers --offline
```

The seed files are read as data with a 64,000,000-byte cap each. Each must be JSON
with an `elements` array and is passed through the existing Overpass reducer.
Missing layer files retain the normal cache/network fallback. Invalid present
files fail the command. Seeding covers water, sea, roads, near landmarks, far
landmarks, and rail; weather, trees, Wikidata, and photo services are unchanged.
`--only-missing` retains its existing behavior: already complete sheet layers stay
as they were, even when new seed data is supplied.

Reduced answers use the existing service/identity/body cache keys. Provenance is
stored in `cache/sheet/extract-sources.json`, carried into `sheet.json`, and shown
in the sheet's credits. `meta.json.file` is the input OSM file's basename;
`timestamp` is that file's modification time in UTC, not a claim about the OSM
snapshot date. `extractedAt` records when extraction ran. Preserve the source
file's modification time when transferring it if that timestamp matters.

Distances are between spherical line segments, so crossings between distant
vertices count. Polygon interiors alone do not count: the boundary or another
member must be within the radius. Center output uses the geometry bounding-box
midpoint, not the centroid. Relation way members retain their roles; nested
relation and node members participate in proximity and center calculations.
There may be small differences from a particular Overpass version at exact radius
boundaries. Full California performance and live-server result parity remain
unmeasured.

Incomplete relations never abort extraction. `meta.json.warnings` records each
selected incomplete relation's `relationId`, `missingMembers`, and `message`, and
the CLI prints those warnings. Missing descendant member references are counted
recursively; a way with missing node locations counts as one unavailable member.
`incompleteRelations` counts selected incomplete relations, including distant ones.
Missing geometry cannot be located, so a regional extract is not a completeness
guarantee for the course.

Each affected course has its own `warnings` list in the summary; its layer JSON
files also carry that list alongside `elements` when nonempty. The existing
Overpass reducer ignores this extra field. Known geometry still determines
proximity and centers. For incomplete relations' geometry output, available
member ways are joined using the sheet consumer's closure rules: closed rings
are retained, open chains are skipped with a warning, and inner rings without
any closed outer ring are skipped. This matches `src/courseSheet/geo.ts`'s
`joinRings`: the water and landmark consumers require polygons for relations.
No artificial closing segment is added. Center layers can still use known
geometry when no polygon can be assembled. A standalone tagged way with missing
nodes fails only courses intersecting its known segments; unknown segments cannot
be assigned to a course.

Run the fixtures without downloading regional data:

```sh
python3 -m venv scripts/tests/.venv
scripts/tests/.venv/bin/python -m pip install osmium
scripts/tests/.venv/bin/python -B -m unittest discover -s scripts/tests -p 'test_osm_extract_layers.py'
npx vitest run src/courseSheet --maxWorkers=1 --no-cache
```

## Performance regression check

The reported 2,040-second pass used native tag-key filtering, but every statewide
highway/building/natural match still entered Python. It read each way's node
locations through Python wrappers, built geometry and tag dictionaries, and then
rejected distant features. The new cheap pass uses native WKB coordinate
construction and bounding boxes before collecting IDs; the feature pass receives
only those candidates. The dense fixture measures total runtime as well as the
feature pass so moving work between phases cannot hide a regression.

Run the generated performance fixture explicitly:

```sh
OSM_BENCHMARK=1 scripts/tests/.venv/bin/python -B -m unittest discover \
  -s scripts/tests -p 'test_osm_extract_layers.py'
```

`scripts/tests/benchmark_osm_extract.py` generates a disposable PBF with 2 million
nodes, 200,000 ways, sparse IDs above 10 billion, and 10 relations. Most geometry
is distant; a small nearby subset and untagged relation ways exercise exact
matching and the extra ID pass. The job has 40 courses, 1,000 route points each,
and six representative layers. Generation is excluded from timing; extraction,
all scans, corridor preparation, and output publication are included. No large
fixture is saved in the repository. The floor is 250,000 input objects/second
(8.8 seconds for this fixture), opt-in to avoid timing failures on loaded machines.
The ordinary suite also asserts that the 22,000-object far-noise fixture sends
zero objects into the feature pass. Fixtures cover incomplete relations, missing
member nodes, open chains, orphan holes, per-course failures, ID namespaces,
crossing segments, golden output compatibility, and the supervisor deadline.

The opt-in suite also generates a dense tagged fixture: 200,000 tagged nodes and
100,000 tagged ten-node ways, all distant, with 40 courses and six layers. This
exercises the reported statewide tag-key bottleneck rather than mostly untagged
noise. Its output reports both total and feature-pass elapsed time.

Measured locally on Apple Silicon, Python 3.12, osmium 4.3.2 (generation excluded):

| Fixture                                                     |      Before total | After total | Before feature pass | After feature pass |
| ----------------------------------------------------------- | ----------------: | ----------: | ------------------: | -----------------: |
| Dense tagged noise, 300,000 objects, 40 courses, six layers |          11.758 s |     2.788 s |            10.781 s |            0.005 s |
| Existing mixed fixture, 2.2 million objects                 | previously 6.24 s |     2.835 s |                   — |                  — |

The dense comparison ran the original `HEAD` extractor and the changed extractor
on the same generated PBF and job. The feature pass received 300,000 objects
before and zero after; the cheap prefilter inspected all 300,000. Total extraction
was 4.2 times faster, including the additional scan. The mixed measurement was
776,011 input objects/second; its earlier baseline was measured in a prior session.
Final verification measured 2.767 seconds for dense noise (0.005 seconds in the
feature pass) and 2.940 seconds for the mixed fixture (748,309 objects/second).

These are synthetic regression measurements, not a California benchmark or a
Linux runtime guarantee. The few-minute statewide feature-pass target remains
unverified. Real tag density, way length, relation fan-out, route overlap,
filesystem speed, and RAM pressure can change the result. The relation-member
pass still loads distant members needed to assemble selected relations. Full-state
runtime, peak memory, and live-server parity still need measurement; use the
progress counters and deadline on that run.

## Osmium-tool only: local water, coastline, and roads

For a second Mac with `osmium` but no repository dependencies, generate boxes on
this Mac and copy only the text list to it:

```sh
npm run --silent courses:bboxes > /tmp/bboxes.txt
```

This prints one line for each compiled course (both `out/game.json` and
`out/road.json` exist), sorted by ID. It writes no files itself. The existing
Overpass queries use `around` corridors, **not bounding boxes**: water 1,000 m,
coastline 5,000 m, roads 30 m. Boxes use the same rounded, sampled query lines and
shared layer radii, and the conservative spherical arc envelope already used by
`osm-extract-layers.py`. They union all three layers, in osmium's
`minLon,minLat,maxLon,maxLat` order. No race date or hours are needed for boxes.

On the second Mac, in the directory holding `california-latest.osm.pbf` and the
copied `bboxes.txt`, run these commands. Use new output directories for a new run;
osmium intentionally refuses to overwrite existing files by default.

```sh
mkdir -p map-work local-maps
osmium tags-filter california-latest.osm.pbf \
  w/highway w/natural=water,coastline r/natural=water w/waterway=river,canal \
  -o map-work/california-maps.osm.pbf

while read -r id bbox; do
  osmium extract -s smart -S types=any -b "$bbox" \
    map-work/california-maps.osm.pbf -o "map-work/$id.osm.pbf" || exit 1
  osmium tags-filter "map-work/$id.osm.pbf" \
    w/highway w/natural=water,coastline r/natural=water w/waterway=river,canal \
    -o "local-maps/$id.osm" || exit 1
done < bboxes.txt
wc -c local-maps/*.osm
```

The first tag filter saves repeated statewide scans of unrelated data. Both
filters retain referenced objects (do not add `--omit-referenced`). Smart
extraction completes relations of any type, as well as ways; a simple extraction
can truncate water polygons. The second filter removes unrelated objects pulled
in while completing references. The `.osm` extension selects plain OSM XML.
There is no Node, Python, npm install, or GeoJSON conversion on the second Mac.
Copy only `local-maps/*.osm` back to this Mac.

Budget roughly 1–30 MB of uncompressed XML per course; dense urban boxes and large
relations can exceed that. This is an unmeasured planning estimate, not a measured
California result. `wc -c` above supplies the actual transfer sizes. The test XML
is under 2 KB. No extract or osmium executable was available in the implementation
session, so these commands still need their first real extraction run.

On this Mac:

```sh
npm run course:sheet pescadero -- --local-map /path/to/local-maps --maps-only
# Attempt every compiled course; record metadata blockers and continue:
while read -r id bbox; do
  npm run --silent course:sheet -- "$id" --local-map /path/to/local-maps --maps-only \
    || printf 'BLOCKED: %s\n' "$id" >&2
done < /tmp/bboxes.txt
```

`--local-map` implies offline for **every** service, even without `--offline`.
Local water/sea/roads responses take precedence over cached map responses. Other
layers use cache only. Existing `--maps-only` / `--only-missing` behavior retains
complete prior layers, point data, and handwritten notes; it repairs missing
layers. A missing, blank, malformed, or incomplete XML file fails before outputs
are written. A valid OSM file with no matching features represents empty layers.
Local answers are not written into the network cache. OSM credits remain in the
sheet. Keep the extract filename/date externally if snapshot provenance is needed.

The adapter preserves way IDs, relation roles and full selected geometries, then
uses the existing tag reduction, five-decimal rounding and sheet builders. It
selects using source precision and spherical corridor distances, including segment
crossings. The existing builders perform the same road matching and water/sea
range filtering; no new clipping or simplification is introduced.

Limitations: equivalent geometry/tags from the same snapshot give the same reduced
and sheet data (covered by fixtures); a current server and an older California
snapshot need not agree. `osmium extract` selects by nodes in the box: an unusually
long segment crossing the whole box with **no node inside** can be omitted. Smart
completion cannot recover an object that was never selected. Regional boundary
incompleteness can also prevent complete relations; the adapter fails on missing
references rather than silently drawing a partial polygon. Exact Overpass radius
boundary parity and statewide file sizes remain unmeasured.

The 16 compiled courses without sheets now explicitly declare `race.hours: "unknown"`.
The sheet resolves dates directly from `src/seasonPicker/calendar.data.json` (2027),
matched by ring/course id. A conflicting `course.json` date fails both sheet generation
and `courses:status`; neither source is rewritten.

Ten have calendar dates: `berkeley-streets-criterium`, `cats-hill-classic`, `dash-for-cash`,
`golden-state-criterium`, `helen-pool-fourth-of-july-criterium`, `oakland-grand-prix`,
`sand-city-criterium`, `santa-cruz-classic-criterium`, `shea-center-criterium`,
`winters-criterium`. Six remain undated: `burlingame`, `cherry-pie`, `early-birds`,
`nevada-city`, `tour-de-nez`, `watsonville` (Early Birds is a tutorial).

Unknown hours use 10:00–14:00 local for visual sun and wind, with `hoursAssumed: true`
in the sheet and inventory. No published start time is inferred. Undated sheets carry
`seasonAssumed: true`, keep an empty date, use the existing neutral look season, and
leave seasonal weather unavailable. Their visual sun uses March 20 as a flagged
reference, not an event date. Compact looks retain assumption flags and omit assumed
numeric wind; sun geometry is for rendering only, never player-facing claims.

Optional top-level `lighting: "twilight"` with unknown hours and a date selects the
last 90 minutes before local sunset (NOAA -0.833° horizon, minute resolution).
Wind uses the archived hourly observations whose timestamps fall within that window;
no subhourly weather is invented. CLI dates cannot replace calendar dates or schedule
an undated calendar race. No course currently has this hint: no official event name in the repository contains
“Twilight.” Known hours keep their actual window. Afternoon defaults remain `[13,18]`
and the default zone remains `America/Los_Angeles`.

All 16 can produce sheets once local map files are available. Missing weather, tree,
and landmark cache layers remain marked unavailable; `--strict` still fails on missing
layers. No map download or generated sheet is part of this metadata change.

## Local built frontage (character sheets)

```sh
npm run courses:character -- --local-built /path/to/local-built
npm run courses:character -- --report-only
# One existing sheet:
npm run courses:character -- --local-built /path/to/local-built --course cats-hill-classic
# Normal sheet generation, with built evidence (implies offline):
npm run course:sheet -- cats-hill-classic --local-built /path/to/local-built
```

The batch command reads each compiled course's existing sheet, GPX and compact look,
then adds `character` to `sheet.json` and its review section to `sheet.html`. Other
sheet fields are retained. Missing or malformed files fail that course, the batch
continues, and the final exit code is nonzero if any course failed. `--report-only`
reads the saved sheets without changing them. XML is parsed as data, with a bounded
256 MB read (the current largest input is about 222 MiB); raw `.osm` files are not
copied into the repository. Both commands record the source filename and SHA-256. Normal sheet generation
with `--local-built` preserves existing complete layers by default.

Measurements use the existing local plane, with its origin recorded in the sheet.
Each 25 m bin (including the short final bin) has independent left/right results.
Twelve probes per side sample 20%, 50%, and 80% along the bin, at 8, 16, 28 and
40 m from the route centerline. Polygon shares are fractions of those probes,
not a cadastral survey. Relations preserve holes. Missing references, unclosed
relation rings and unsupported nested/node relations are skipped with warnings;
complete features remain usable. A malformed XML document still fails. The normal
water/road local-map reader retains its strict missing-reference behavior.

Nearest building evidence is the closest footprint edge within 40 m of the bin
midpoint whose closest point falls longitudinally within that bin. Setback means
**centerline-to-footprint**, not curb-to-building. Tagged levels and tagged metric
heights are retained independently; neither supplies a missing value for the other.
The building list contains the unique footprints selected by those measurements,
not every building within the corridor. Point shops, schools, parking and trees count
within 12 m of a probe, on the correct side and longitudinally in the bin. Point
presence is separate from polygon cover. Tree rows count within 5 m of a probe.

Explicit building types take priority, then nearby point shops/schools, then mapped
park/school areas, then landuse, then woods/open cover. A green or farm area requires
at least three probes; woods/open cover requires at least 25%. Landuse is chosen
by probe count, with the smaller area breaking ties. Generic `building=yes` does
not establish a residential or commercial use. Residential landuse without a
sampled footprint is **residential, footprints unmapped**. No evidence is **unknown**,
never an inferred open field. Retail is a mapped use, not proof of continuous
storefronts or a sidewalk. Fences and hedges remain source evidence, not fabricated
geometry. Classes are reproducible heuristics over this extract, not ground truth.

Class shares use both sides' route distance (denominator: twice lap length).
Runs coalesce each side independently and retain the unmapped-footprint flag.
The median setback is weighted by the measured bin lengths; height/level medians
count unique sampled buildings, with coverage counts. Existing look stretches are
compared at matching distances, including the runtime's explicit urban overrides.
A disagreement flag means at least 25% of **known** frontage is incompatible with
its assigned recipe; at least 50% unknown yields “insufficient evidence” instead.
Handcrafted Berkeley and Pescadero are labeled for manual comparison. These are
frontage comparisons, not species or seasonal-palette judgments.

This tranche adds evidence and reports only. It does not change gameplay course
definitions, compact look files, or rendered scenery. Remaining work: residential
prop kit/model sheets; side-specific runtime recipes; all nearby real footprints
and orientation; procedural placement using measured setbacks where available;
shared occupancy integration; rendering budgets and visual checks.
