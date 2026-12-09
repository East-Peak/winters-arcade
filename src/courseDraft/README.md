# Course shapes

Legacy sources without `kind` or `shape` keep their existing compile path and output.
Use `kind: "criterium"` with `shape: "loop"`, or `kind: "road"` with
`shape: "out-and-back"` or `"point-to-point"`. `route.closed` describes the
real outline: true for loops and returning out-and-backs, false for point-to-point.
An out-and-back GPX must retrace its outbound vertices and elevations.

Criteriums and out-and-backs compile at 1:1 distance. The road retains its original
vertices as well as 5 m samples, so sampling cannot erase short corners. The game
file includes `geometry` (lines and circular arcs) and `corners` with real distance,
compiled arc-center distance, signed turn angle, and `targetSpeed` in meters per
second. Targets assume at most 3 m/s² lateral acceleration, capped at 7 m/s for
corners and 3.5 m/s for hairpins. These are compiler targets, not new simulation
braking rules.

Use `buildCompiledTrack(road, game, config)` from `build.ts` to consume these files.
It samples compiled geometry directly; files without geometry still use the
unchanged track builder. Sample spacing is at most `config.step`, reduced uniformly
when needed to preserve exact lap length. The supplied course definition still
provides race settings, with `loop: {}` for criteriums and no loop for out-and-backs.
No new course is registered by this compiler change.

The geometry offsets the two directions by 4.5 m on each side before scaling the
whole path to the lap distance. Ordinary corners use radii up to 20 m, shortened to
fit neighboring vertices. Nearly reversed turns use a local 4.5 m arc on the
separated lane's side (170–190 degrees); this avoids long offset intersections.
Corners whose offset intersection extends along the road by more than one third of the shorter adjacent segment
are rejected with a room error instead of producing a distant bend.
Out-and-backs end beside their start, about 9 m away, without circuit closure.
Criteriums close geometrically, including a corner at the seam when present.
These are playable approximations, not surveyed road widths or collision clearance
proofs for arbitrary intersecting routes.

Criteriums receive only the automatic finish piece; explicit supported overrides
can add primes or cups. They receive no automatic road-race kite, feed, or pads.
The adapter carries `kind` and `shape` onto the runtime course without changing
legacy definitions. Point-to-point races require one pass; the adapter and race
creation reject other lap settings. Title choices carry the same optional shape
metadata to hide lap controls and ignore remembered or direct lap settings.

Criteriums use the existing lap readout slot for laps to go, including the current
lap (zero at the finish). One `finalLapBell` race event fires when the physical
leader, including the player when leading, crosses into the final lap. It is
latched for the race, so trailing crossings and lead changes do not ring again.
A one-lap criterium rings on the first racing step of its rolling start. The app
routes this event to the existing bell cue, with no new sound file or popup.
Courses without this metadata retain their existing road-race behavior.

`fresh.test.ts` recompiles both shipped GPX road courses in memory and compares
`game.json` and `road.json` against the checked-in bytes. Never regenerate those
artifacts to accommodate a shape regression.

### Criterium route conditioning

Only criteriums are conditioned, before geometry and corner counting; road races and out-and-backs keep their existing compiler path. Redundant samples and small zigs are simplified with a 1.5 m centerline envelope and a 0.5% geometric lap-length budget. Sub-3 m pairs may merge at their midpoint when both bounds hold. The lap start stays fixed, retained distance anchors stay in original route meters, and merged anchors interpolate; the elevation profile and game lap length stay unchanged.

Turns within 25 m form a junction. Consecutive gentle turns (each at most 30 degrees, gaps at most 30 m) can form a broader bend. Same-direction groups supply corner counts and the combined lane-room check; tiny opposing zigs share room but do not cancel corner counts. Each vertex still checks its own entrance and exit reach against the original one-third rule. For lane room only, one adjacent opposing gentle group (each turn and its total at most 30 degrees, span at most 30 m, gap at most 25 m) can extend the entrance or exit. This does not merge corner counts or change the traced geometry. Groups wrap across the lap seam. The traced centerline is retained through broad bends instead of replacing them with distant line intersections.

### Event dedication

`event.dedication` is optional non-empty text, at most 80 characters. It is carried
to `game.json` as `card.dedication` and displayed on the review sheet.

Implicitly closed criterium GPX loops include the last-to-first edge in road distance and elevation sampling, just like loops with a repeated endpoint.
