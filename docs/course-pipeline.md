# Course pipeline receipts and real-route dressing

Dressing source data lives in `src/render/dressing/`. Cats Hill is the first migrated
course. Its real-meter coordinates were inverted once from the `a538894` game-meter
baseline; they are approximate reference observations, not surveyed locations.
The placement test pins the complete frontage placement sequence, rounded to 1e-8.
No race definition, GPX, road profile, or golden recording changes in this migration.

A source pins the route revision and SHA-256, direction, start anchor, length, and a
separate SHA-256 of `[course.route, course.start, course.units]`. The compiler checks
that identity against independently read inputs and maps through `realToGame`.
Changing the route or coordinate frame requires explicit reconciliation of the
source. Changing sector compression recompiles placement from those real meters.

Stable stretch IDs own half-open real-meter ranges. Seam crossings require
`wrap: true`; overlapping stretches fail. Anchors reference a stretch, carry exact
real-meter positions, and declare placement order. Array enumeration order does not
control priority. House-style arrays are ordered palettes, not unordered inputs.

Each property on each side resolves generated → reference → owner. Omitted and
`inherit` retain the lower layer; `none` explicitly removes a property; `unknown`
withholds it without claiming absence. Resolved cells preserve their source layer,
confidence, and factual/art-direction basis. Only owner cells can be art direction.
Source regeneration must not overwrite owner corrections. Cats Hill's generated
layer reads exact sided map-character intervals; owner corrections can replace or
withhold them without overwriting the observations.
Density spacing is in real meters and compiled to game spacing at the stretch start;
exact anchors map individually. Filler remains the existing deterministic game grid.

```sh
npm run courses:dressing -- --lap-dir /path/to/reference-sheets
npm run courses:stale -- --course cats-hill-classic \
  --local-built /path/to/local-built --local-maps /path/to/local-maps \
  --lap-dir /path/to/reference-sheets
```

The dressing command verifies the pinned lap-sheet hash, route bytes, and coordinate
frame, then writes `out/dressing.json`, the runtime artifact, and its receipt. It uses
Vite's module loader only; it does not build or launch a browser. A new lap sheet
requires reviewing the observations before updating its source hash.

Every compiled course has `manifest.json`: source and output SHA-256 values,
schema/compiler/kit versions, dependency edges, and regeneration attestations.
`@code/` inputs hash sorted path-and-file-hash bundles, so additions, removals, and
edits are detected. OSM pieces and reference sheets use logical paths; supply their
directories when checking. Missing files fail closed. External paths are not stored.

`courses:stale` is read-only and exits 1 if any stage needs regeneration. Reasons
include changed/missing inputs, outputs, versions, dependency contracts, and stale
upstream stages. All 36 existing-course receipts start as **unverified snapshots**;
existing files are not proof that today's code and inputs generated them. Cats Hill's
dressing has a producer receipt but remains blocked by its unverified upstreams.
`--snapshot` adds/refreshes only unverified snapshots; it never certifies outputs.
The unsafe manual `--record` operation is rejected.

Successful full geometry, full local-map sheet, frontage, look, and dressing
commands update their own receipts. Sheet recovery/only-missing and character-only
updates cannot certify an entire sheet. Frontage now requires **both** extract
directories before starting, to keep the water source in its dependency contract:
`node scripts/courses-frontage.mjs /path/to/local-built /path/to/local-maps`.
Rebuild stages in dependency order, then run the stale check. A receipt is not visual
acceptance, licensing clearance, or a racing promotion gate.

`npm run test:courses -- --maxWorkers=2` checks the dressing compiler, sanitized
lap sheet, critical-anchor survival and frontage budgets. These tests also remain
in the fast suite. `planFrontage().ledger` exposes every attempted reservation and
its `retained`, `road`, `occupied`, or `frontage` result; `counts()` groups totals by
stretch, side and prop. Critical fixtures reserve after fixed race infrastructure,
after mapped facilities/buildings and before procedural filler. `assertCriticalAnchors` fails acceptance on
any lost critical fixture; the compiler also rejects a critical anchor with no asset.

Reference readers emit only the factual vocabulary in `dressing/evidence.ts`.
`catsHillFacts.ts` is the sanitized lap interface; original narrative and frames stay
outside the asset inputs. The source derives sided tree/surface observations from it; coverage must include each stretch and side exactly once. The generator checks it before writing dressing. Structural
lint rejects extra fields at every dressing layer, including cells and frontage
intervals; property values use the compiler's fixed asset/material enums. No names,
brands, teams, kit descriptions, people descriptions, image paths, or prose payloads
are allowed. Identifiers link records only and are not displayed or asset prompts.
This is an interface gate, not a claim that code lint can detect visual resemblance.
Source terms, remaining provenance gaps and distribution obligations are in
[course-sources.md](course-sources.md).

Next tranche: raw matched-way road-property intervals.
The current width audit uses the local extract ways named by the existing smoothed
road sheet; it cannot recover short intervals that smoothing discarded.
