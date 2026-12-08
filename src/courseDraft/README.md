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
Lap bell/countdown behavior and point-to-point lap selection remain outside this
compiler change. Their existing game/UI integration is still owed.

`fresh.test.ts` recompiles both shipped GPX road courses in memory and compares
`game.json` and `road.json` against the checked-in bytes. Never regenerate those
artifacts to accommodate a shape regression.
