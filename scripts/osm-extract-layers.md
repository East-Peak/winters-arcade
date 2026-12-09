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

Copy `job.json` and `scripts/osm-extract-layers.py` to a Linux box with a complete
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
2. A nodes-and-ways scan builds a native `sparse_mem_array` location index before
   applying a native `KeyFilter`. Untagged nodes never enter Python. Candidate
   geometry first meets a combined bounding-box check, then individual corridor
   boxes, then exact spherical distance tests. Duplicate layer selectors are
   evaluated once per feature, regardless of the number of courses.
3. If selected relations need untagged ways, a ways-only scan uses native
   `IdFilter` before location lookup. Relation node members come directly from
   the native location index, including untagged nodes.

The installed API has no native bounding-box filter. The conservative Python
boxes include spherical arc bulges and crossing segments, not just contained
vertices. Exact corridor tests preserve the existing geometry semantics.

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
scan. `--progress-seconds 5` shortens the interval; values above 30 are capped.

`--limit-seconds 900` terminates the worker and exits with code 124 after 15 minutes.
The limit is optional; without it the run has no deadline. The supervisor also
cleans up staging after a worker failure or timeout. Completed layer files and
`meta.json` are individually replaced atomically only after extraction succeeds;
existing results survive errors during scanning or relation assembly. Publication
is not a directory transaction: an interruption or filesystem error during the
final rename sequence can leave a mix of complete old and new files. Only use a
run that exits successfully; `meta.json` is replaced last.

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

An incomplete relation whose known geometry intersects a requested corridor
fails extraction instead of publishing a partial shape. Incomplete relations
outside the known corridors are counted in `meta.json.incompleteRelations`;
missing geometry cannot be located, so prefer complete extracts. Do not seed the
output of a failed run. Output is not a transactional directory replacement.

Run the fixtures without downloading regional data:

```sh
python3 -m venv /tmp/osm-sheet-tests
/tmp/osm-sheet-tests/bin/python -m pip install osmium
/tmp/osm-sheet-tests/bin/python -B -m unittest discover -s scripts/tests -p 'test_osm_extract_layers.py'
npx vitest run src/courseSheet --maxWorkers=1
```

## Performance regression check

The original extractor called Python for every node and converted every tag list
before testing every course's layer selectors. Even an untagged node triggered
those repeated tests. It also repeated selector and corridor work on distant
ways. Native location handling was already enabled; the callback/selector path
is the demonstrated CPU bottleneck, while disk-index pressure may have added
cost on the reported Linux run. Output files were opened early with buffered
writes, explaining the empty-looking files and silence.

Run the generated performance fixture explicitly:

```sh
OSM_BENCHMARK=1 /tmp/osm-sheet-tests/bin/python -B -m unittest discover \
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
The ordinary suite also asserts that only 200 relevant tagged nodes and 1,000
relevant tagged ways reach Python for a 22,000-object far-noise fixture, and that
none triggers per-course selector evaluation.

Measured locally on Apple Silicon, Python 3.12, osmium 4.3.2:

| Fixture                                     |   Time | Input objects/second | Linear projection for 165 million objects |
| ------------------------------------------- | -----: | -------------------: | ----------------------------------------: |
| Far noise, 40 courses, two layers           | 5.00 s |              440,461 |                                  6.24 min |
| Mixed fixture above, 40 courses, six layers | 6.99 s |              314,632 |                                  8.74 min |
| Mixed fixture, final verification repeat    | 6.24 s |              352,624 |                                  7.80 min |

These are synthetic regression measurements, not a California benchmark or a
Linux runtime guarantee. The PBF compresses well; real tag density, way length,
relation fan-out, route overlap, filesystem speed, and RAM pressure can change
the result. Full California runtime, peak memory, and live-server parity still
need measurement. Use the deadline and progress output on that first run.
