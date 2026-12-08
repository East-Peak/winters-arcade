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
  california-latest.osm.pbf job.json --out layers
```

The Python program depends only on `osmium` beyond the standard library. It also
accepts `.osm` XML. It makes two passes over the input for all courses together.
The first indexes relations; the second resolves nodes and ways. Node locations
and required relation-member geometry live in temporary disk storage. Allow
several GB of free temporary space for a statewide input; actual space and run
time have not been measured on a full California file. Output streams directly to
`layers/<course>/<layer>.json`.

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
