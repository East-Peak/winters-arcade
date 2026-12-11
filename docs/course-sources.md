# Course source register

Recorded 2026-12-10. Scope: the existing course-sheet pipeline and Cats Hill dressing.
Per-course `course.json`, `SOURCES.md`, sheet credits, and manifest input hashes locate
records; they do not establish acquisition rights. Unknown dates/terms remain unknown.
No new imagery or third-party asset is shipped by the dressing pipeline.

| Source / origin                                       | Acquisition and coverage                                                                                                                                                                                      | Terms and attribution                                                                                                                                                   | Allowed pipeline use / derived output                                                                                                                                                                |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenStreetMap, map API and local California extracts  | Cats route checked 2026-12-09; extract dates come from each sheet's extract provenance where present. Older snapshot acquisition timestamps are not uniformly recorded. Manifest hashes identify exact bytes. | ODbL 1.0; “Map data © OpenStreetMap contributors”; link the license.                                                                                                    | Roads, water, footprint/land-use facts → GPX, road/sheet/frontage/look JSON and rendered scenery. Distribute derivative database material under ODbL, separately from original code/art.             |
| USGS 3DEP heights                                     | Cats route source says checked 2026-12-09; elevation acquisition vintage/resolution/datum not recorded there.                                                                                                 | USGS public-domain data, as recorded in course source; credit USGS 3D Elevation Program.                                                                                | Route elevations → GPX and compiled road. Do not infer survey accuracy or promote new grades from footage.                                                                                           |
| USGS / MRLC NLCD                                      | Existing sheets identify NLCD 2021 tree canopy v2021-4 and land cover; retrieval date not uniformly retained. Early Birds tree canopy and land cover fetched from www.mrlc.gov WMS 2026-12-11.                | Public domain per sheet credits; credit USGS / MRLC NLCD 2021.                                                                                                          | Canopy/land-cover statistics → sheet/look. Not facade or species evidence.                                                                                                                           |
| Open-Meteo historical API                             | Sheets use ten years of hourly data; `throughYear` identifies coverage end. Retrieval date not uniformly retained.                                                                                            | Existing credits record CC BY 4.0 and noncommercial free API terms; credit Weather data by Open-Meteo.com. Commercial API eligibility is not attested by this register. | Weather summaries in sheet/game inputs. Preserve credit; verify service eligibility before new acquisition.                                                                                          |
| NAIP / USGS National Map                              | Aerial width acquisition of 2026-12-10 is recorded below, with catalog dates and native resolution per course.                                                                                                | Existing sheet credits identify public domain; credit USGS, USDA, The National Map: Orthoimagery.                                                                       | Reference links and offline width observations; imagery stays in approved scratch. No raster textures imported.                                                                                      |
| Wikidata / Wikimedia Commons                          | Existing landmark links; acquisition dates not uniformly retained.                                                                                                                                            | Wikidata CC0; Commons files each have their own author/license, not a blanket reuse grant.                                                                              | Names/links remain in research sheets. No photographs enter the dressing interface or assets.                                                                                                        |
| Cats Hill organizer map/history and race-report links | `courses-src/cats-hill-classic/SOURCES.md`; course source checked 2026-12-09. Map date/version uncertain.                                                                                                     | No map-image redistribution license established.                                                                                                                        | Read route order/direction as evidence; do not ship the map image or copy its graphics.                                                                                                              |
| Owner-supplied Cats Hill reference capture            | f001–175, reviewed 2026-12-10; movement ~f040–174. Race year, capture clock and original footage license unverified. External lap sheet hash is pinned in dressing source.                                    | Viewing/reference only; no redistribution right asserted.                                                                                                               | Generic architecture, material, vegetation, sequence and approximate spatial observations → `catsHillFacts.ts` and dressing source. No pixels, lettering, brands, people/likenesses or kit patterns. |
| Original procedural house/fence/flag models           | Authored 2026-12-10; generic composites, seeded invented paint schemes.                                                                                                                                       | Repository MIT code/art; no third-party model/texture inputs.                                                                                                           | Batched near/far procedural geometry. Owner paint/coverage requests are art direction, not surveyed facts.                                                                                           |

## OSM distribution and unresolved evidence

[OSM's copyright page](https://www.openstreetmap.org/copyright) requires attribution
and an ODbL notice. The [OSMF Produced Work guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline)
distinguishes rendered works from databases and points to the underlying-data offer
in ODbL section 4.6. A game credit alone does not make that offer.

For recipients of this repository, the OSM-derived data is in each
`courses-src/<course>/route.gpx` and `out/{road,sheet,frontage,look}.json`, with source
references in `course.json`/`SOURCES.md` and reconstruction code in `scripts/` and
`src/courseSheet/`. Those OSM-derived portions are ODbL 1.0, not the repository's MIT
code license. Do not include restricted reference captures in a distribution bundle.

The in-game Course sources surface in help and results now makes the underlying-data
offer through the [public course source folder](https://github.com/East-Peak/winters-arcade/tree/main/courses-src),
alongside the OSM attribution and ODbL 1.0 notice. Git history provides versioned
source records. The orchestrator must verify this link and the relevant derived
files from a signed-out session before accepting the distribution gate; that
access check has not been performed by this offline change. Missing source dates,
upstream regeneration attestations and the footage license remain unresolved; do not
label the course pipeline fully provenance-cleared merely because lint passes.

## Aerial width acquisition — 2026-12-10

Owner-authorized NAIP acquisition: 175 HTTP responses, 244,514,895 response-body bytes. Source and license as above; service 11.3, copyright date January 09, 2025. Actual imagery dates and native resolutions follow. All rasters/overlays remain outside the repository. Generated observations are review-required curb candidates, never automatically accepted racing width.

Each linked receipt records every EPSG:3857 tile bbox, pixel scale, image SHA-256, native resolution, acquisition/raster identity, metadata/catalog hashes and scratch cache location. These exact records are mirrored in the course manifest under `sources.aerial`; the `aerial-width` stage hashes the receipt, real route and generated layer.

| Course                              | Acquisition | Native m | Tiles | Bboxes and hashes                                                                |
| ----------------------------------- | ----------- | -------: | ----: | -------------------------------------------------------------------------------- |
| cats-hill-classic                   | 2022-05-19  |      0.6 |     4 | [Receipt](../courses-src/cats-hill-classic/aerial-source.json)                   |
| berkeley-streets-criterium          | 2022-05-18  |      0.6 |     1 | [Receipt](../courses-src/berkeley-streets-criterium/aerial-source.json)          |
| burlingame                          | 2022-05-18  |      0.6 |     2 | [Receipt](../courses-src/burlingame/aerial-source.json)                          |
| cal-aggie-criterium                 | 2022-06-21  |      0.6 |     4 | [Receipt](../courses-src/cal-aggie-criterium/aerial-source.json)                 |
| cherry-pie                          | 2022-05-23  |      0.6 |     3 | [Receipt](../courses-src/cherry-pie/aerial-source.json)                          |
| dash-for-cash                       | 2022-05-19  |      0.6 |     2 | [Receipt](../courses-src/dash-for-cash/aerial-source.json)                       |
| early-birds                         | 2022-05-18  |      0.6 |     1 | [Receipt](../courses-src/early-birds/aerial-source.json)                         |
| golden-state-circuit-race           | 2022-06-21  |      0.6 |     7 | [Receipt](../courses-src/golden-state-circuit-race/aerial-source.json)           |
| golden-state-criterium              | 2022-06-21  |      0.6 |     4 | [Receipt](../courses-src/golden-state-criterium/aerial-source.json)              |
| helen-pool-fourth-of-july-criterium | 2022-05-20  |      0.6 |     3 | [Receipt](../courses-src/helen-pool-fourth-of-july-criterium/aerial-source.json) |
| il-giro-di-san-francisco            | 2022-05-18  |      0.6 |     2 | [Receipt](../courses-src/il-giro-di-san-francisco/aerial-source.json)            |
| nevada-city                         | 2022-07-09  |      0.6 |     2 | [Receipt](../courses-src/nevada-city/aerial-source.json)                         |
| oakland-grand-prix                  | 2022-05-18  |      0.6 |     2 | [Receipt](../courses-src/oakland-grand-prix/aerial-source.json)                  |
| sand-city-criterium                 | 2022-05-19  |      0.6 |     2 | [Receipt](../courses-src/sand-city-criterium/aerial-source.json)                 |
| santa-cruz-classic-criterium        | 2022-05-19  |      0.6 |     4 | [Receipt](../courses-src/santa-cruz-classic-criterium/aerial-source.json)        |
| sgw-land-park-criterium             | 2022-06-21  |      0.6 |     4 | [Receipt](../courses-src/sgw-land-park-criterium/aerial-source.json)             |
| shea-center-criterium               | 2022-05-18  |      0.6 |     1 | [Receipt](../courses-src/shea-center-criterium/aerial-source.json)               |
| tour-de-nez                         | 2022-06-14  |      0.6 |     2 | [Receipt](../courses-src/tour-de-nez/aerial-source.json)                         |
| uc-davis-flatlands-circuit          | 2022-05-20  |      0.6 |    15 | [Receipt](../courses-src/uc-davis-flatlands-circuit/aerial-source.json)          |
| watsonville                         | 2022-05-19  |      0.6 |     2 | [Receipt](../courses-src/watsonville/aerial-source.json)                         |
| winchester-circuit-race             | 2022-07-09  |      0.6 |    17 | [Receipt](../courses-src/winchester-circuit-race/aerial-source.json)             |
| winters-criterium                   | 2022-05-20  |      0.6 |     4 | [Receipt](../courses-src/winters-criterium/aerial-source.json)                   |

Allowed use: offline width/offset and vegetation-proxy observations, with credit “USGS, USDA, The National Map: Orthoimagery”. No raster textures or image assets enter the game. Native pixel quantization, unknown alignment, occlusion and vintage differences remain explicit; canopy cover and building setbacks are not inferred from NDVI. See [pipeline contract](../src/aerialWidth/README.md).
