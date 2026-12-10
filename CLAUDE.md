# Winters Arcade

- Strict red/green TDD for logic: write the failing test first. A change that is only CSS layout is checked on screen instead (`npm run check:screen` and a screenshot).
- `src/sim` and `src/track` are pure and Vitest-tested. Rendering stays separate and is never imported by sim/track.
- Git author must be stuart@eastpeak.cc.
- Never `git add -A`; stage explicit paths.

## Checks: run what the change touches (Stuart, 2026-11-27: the waiting was the problem)

| When                                                                                    | Run                                                                                                                                                                                | About   |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Every commit                                                                            | `npm run check` (typecheck, lint, format, the fast tests)                                                                                                                          | 20 s    |
| The change touches what is on screen (`src/ui`, `src/render`, `src/app`, CSS)           | `npm run check:screen` (desktop run plus one phone's layout)                                                                                                                       | 3.5 min |
| The change touches what is on screen, near or far (crowds, models, culling, the bakery) | `npm run check:popout` (every 5 m of both courses: nothing vanishes in view, no far model drawn big, no flicker)                                                                   | 1.5 min |
| The change adds scenery, props or riders (what a frame draws)                           | `npm run check:budget` (every 20 m: 200k triangles as a tripwire, 345 calls)                                                                                                       | 6 min   |
| The change touches course source data or its compiler                                   | `npm run test:courses` (includes the all-course `check:geometry` gate)                                                                                                             |         |
| The change touches racing (`src/sim`, `src/track`, `src/game`, `src/lab`, tuning)       | `npm run test:race`, then `npm run balance -- --check`                                                                                                                             | 6 min   |
| Before publishing (the release gate, 2026-12-05)                                        | On the second Mac: typecheck, lint, format, `npm run test`, `npm run balance -- --check`. On GitHub, at the same time: `check:screen` and `check:phone` (a short seeded phone run) | 11 min  |
| After publishing, as a watch                                                            | `npm run check:mobile` and `npm run check:load`, once each; a real failure means roll back or fix forward                                                                          | 15 min  |

- Say in the commit message which checks ran and which were skipped.
- A display-only change does not run the balance check or the golden races: they cannot move.
- Do not run two browser checks at once (they collide), and do not run checks while another build is using the machine: the timings and one load-sensitive test go wrong.
- `npm run test` already runs the race tests: never run `test:race` on top of it for a release.
- The golden races are bit-exact on Apple Silicon only. They fail on GitHub's Linux machines and on rented ones, so they run on a Mac.
- GitHub checks are started by hand: `gh workflow run checks.yml -f ref=<branch> -f check=<name>`.

## Looking at a change

Builders: add or update a shot in `scripts/look/packs/*.json` for anything visual you build.
Integrator: run the `changed` packs and **read every contact sheet before showing the owner**.
`changed` maps diff paths to menu, tutorial, cats-hill, crits-smoke and shipped; shared rendering
selects all packs. The tests keep shipped-course and criterium coverage honest.

Inspection URLs require `?probe` in a built page (dev also permits them):
`?probe&course=cats-hill-classic&at=650&pos=7&t=2&cam=chase&hud=0&freeze=1`.
`at` places the player in course meters, clamped to the first lap; `pos` is one-based, clamped
to the field. The pack forms around that rank. `t` advances whole 1/60-second simulation ticks
(up to 120 seconds). Cameras: chase, front, high, side. `hud=0` hides race chrome; `freeze=1`
holds simulation and visual time. Seed defaults to 1; supply `seed` to change it. `look=1`
inspects the menu, `look=racer` opens RACER. Saved race settings and appearance are ignored
for inspection; ordinary visits and legacy probe-only checks retain their behavior.
`window.__look` becomes true after the requested state is fully drawn, including scenery and
RACER's canvas. Capture fails on page errors, wrong courses or readiness timeouts.

Run from this worktree, with output **outside** it:

```sh
# Set these in your shell; never commit machine names or account paths:
# LOOK_WORKER_HOST, LOOK_WORKER_ROOT (absolute jobs directory), LOOK_WORKER_NODE (Node bin),
# LOOK_WORKER_BROWSERS (Playwright browser directory), LOOK_WORKER_TOOL (local worker helper).
LOOK_DIFF_BASE=HEAD bash scripts/look/run-on-worker.sh /private/tmp/winters-look changed
# Or name packs: menu,cats-hill,crits-smoke,shipped,tutorial (or all).
```

The wrapper claims once (fails if busy), transfers tracked and unignored working files, installs
and builds **on the worker**, captures, copies evidence/logs back, and releases on success or
failure. Set `LOOK_DIFF_BASE` to the integration base for committed changes; HEAD covers local
edits. Worker paths must be absolute without spaces. Job folders are retained for diagnosis;
this script does not delete files. No browser, build or install runs on the main Mac.

On the worker directly: `LOOK_WORKER=1 node scripts/look/capture.mjs --dist dist --packs menu,cats-hill --out look-output`.
Use `--base https://preview.example/` instead of `--dist` for an existing preview. `changed`
requires `--files` containing NUL-separated diff paths. Each pack produces PNGs, numbered
contact sheets (at most 3×3, labeled with shot and query), and a shared `manifest.json` with
120 raw frame samples plus mean/p95/max frame milliseconds, calls, triangles and FPS.
These are Chromium SwiftShader measurements on the worker, not phone GPU performance;
frozen shots measure repeated rendering of that state. Phone shots use 390×844 with touch;
desktop uses 1280×720. Cats Hill's 40-rider shots are desktop-only under the existing field cap.

Tutorial shots use `?tutorial=line|wind|center-line&lesson&step=0|1&freeze=1` to show
the selected briefing card without advancing the race or changing saved progress.
The pinch-mouth shot uses the active Cats Hill width profile: 550 real-route meters
(549.4942733774684 game meters), where the 6.5 m narrow street begins. A pack test
checks that placement against the compiled sector mapping and granted road width.
Capture still exits nonzero for unavailable shots, never substituting an arbitrary road shot.
