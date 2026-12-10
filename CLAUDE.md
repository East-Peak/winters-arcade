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
