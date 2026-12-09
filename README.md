# Winters Arcade

A browser cycling game in a late-90s console style: an arcade take on a Northern California road
race. Sit in the bunch, save your legs, time your boosts, stay on your side of the yellow line (the
ref's moto is watching), and sprint for the line. Runs in desktop Chrome and on phones.

**Play it:** https://norcalracing.bike

This is an unofficial, arcade interpretation of the course. It is not a simulator and is not
affiliated with any race organizer or governing body.

TypeScript and three.js. Every model is built in code; the racing is a pure, deterministic
simulation that runs without graphics, so the same race can be replayed exactly and tested headlessly.

## Quick start

```
npm install
npm run dev        # the game, with dev aids
npm run check      # typecheck, lint, format check and the fast tests (about 20 s)
```

Useful address options on a dev build: `?course=winters`, `?course=slice` or `?course=berkeley` (the Berkeley Hills Road Race, built by the course compiler; `npm run course:draft berkeley-hills` rewrites its files) picks a course,
`?play` skips the title, `?s=1300` starts at that lap distance. `?fly` (any build) swaps the chase
camera for a free one, for looking the world over: WASD and drag to fly, arrows to hop along the road,
G to type a lap distance, P to save a screenshot named after the place. `?riderlab` and `?vehiclelab`
open the model viewers.

## Commands

- `npm run dev` — Vite dev server
- `npm run verify` — typecheck, lint, format check, tests, build, size budget (1.5 MB gzipped)
- `npm run balance -- --check` — the balance lab as a regression test: 500 seeded races of every persona and scenario against the targets in `src/lab/targets.ts`; exits 1 if an enforced target misses (25 of the 28 hold; the lab README says which three do not and why). About 80 s on 8 threads, so it is not part of `verify`: run it after any change to the tuning numbers (`src/sim/tuning.ts`, `src/game/config.ts`, `roster.ts`, the `AI` object in `ai.ts`). See `src/lab/README.md`.
- `npm run build` — normal `dist/`
- `npm run build:artifact` — single-file `dist-artifact/index.html` plus bare `dist-artifact/page.html`

## Checks

Browser checks that need Chromium and minutes of wall-clock, so they are not part of `npm run verify`.
Each builds, serves `dist/` with `vite preview` on a free port, drives headless Chromium (SwiftShader
WebGL), prints one PASS/FAIL/WARN line per check and exits non-zero on any FAIL. Screenshots go to
`check-output/` (gitignored).

- `npm run check:mobile` — five emulated profiles (iPhone 13 portrait and landscape, Pixel 7, iPhone SE,
  Instagram in-app at 390x664), loaded with `?probe`: no page or `.screen` scroll (touch drags on title,
  canvas, steering zone and results), fit and safe-area checks for menus, HUD, sound toggle, popups and ref
  bubble, Register link (size, hit test, href from `src/ui/copy.ts`), control geometry and hit tests, steering
  proven by the probe's lateral position, a probe-steered play-through (a placing is required on iPhone 13),
  restart proven by the probe, audio gate (a context must be `running` after the first tap and after Race
  again, under `--autoplay-policy=user-gesture-required`), the race readouts (`wr-*`: the vertical bunch radar, the road-ahead bar and the boosts module inside the viewport and safe area, no overlap with HUD, controls, pop-ups or each other, centre region clear, text size and clipping, radar truth, the rider list absent, minimap hidden on touch landscape) sampled at the start, on the climb card, on the climb, on the descent and at a boost pop-up, boosts (pop-up, pips, stacking, burn-out; W / ArrowUp / Enter must not boost), and push and ease proven by metres covered and the Legs bar (thumbs in the zones, or W / S on a desktop context), and the podium (`wp-*`: appears, ignores an early tap, text fits at each beat, SKIP is a 44 px hit-testable target, sound toggle hidden, the prize and the receipt each wait for NEXT / CONTINUE, results follow from CONTINUE or SKIP), console errors and a software-GL frame rate
  (informational). Bungee must load or the run fails. Options: `--only <profile substring>`,
  `--no-playthrough`, `--allow-fallback-fonts` (explicit offline run).
- `npm run check:load` — gzipped `dist/` under 1.5 MB (plus the initial-load subset and the single-file
  artifact if built), and first frame under 3 s on Fast 4G with an iPhone 13 profile (170 ms latency, 9 Mbit/s
  down, 1.5 Mbit/s up, 4x CPU slowdown, cold cache): the worst of 3 runs is enforced, resource timing proves
  the throttle applied, and a Slow 4G pass is printed for information.

Emulation cannot prove real-device behaviour (real WKWebView / Instagram audio unlock, Instagram's toolbars resizing the
viewport, a phone GPU's frame rate): those still need a real phone.

## Layout

- `src/track/` GPX to track pipeline (pure)
- `src/sim/` pure simulation modules
- `src/game/` the race: rider dynamics, the AI bunch, the ref's moto, the race loop, HUD readout (pure)
- `src/input/` keyboard and touch
- `src/render/` three.js rendering
- `src/audio/`, `src/ui/`, `src/data/`
- `scripts/` build helpers (size check, artifact page)

## Third-party code and assets

| What                                                                                 | License                   | Where                                      |
| ------------------------------------------------------------------------------------ | ------------------------- | ------------------------------------------ |
| [three.js](https://threejs.org)                                                      | MIT                       | bundled                                    |
| [Tone.js](https://tonejs.github.io)                                                  | MIT                       | bundled (lazy chunk)                       |
| standardized-audio-context, automation-events, @babel/runtime (pulled in by Tone.js) | MIT                       | bundled (lazy chunk)                       |
| tslib (pulled in by Tone.js)                                                         | 0BSD                      | bundled (lazy chunk)                       |
| Bungee, Barlow Condensed (Google Fonts)                                              | SIL Open Font License 1.1 | fetched at run time, with system fallbacks |

There is no third-party art, music or sample data. Every model, texture and banner is
generated in code (`src/render`), with one exception, the photo head noted under License, and the soundtrack is original and synthesized
(`src/audio/score.ts`), so there is no asset license manifest to keep. The design spec
allows CC0 packs (Kenney, Quaternius); if one is ever added, list it in this table with
its license and source URL before it ships.

## Where the build departs from the spec's default numbers

The spec calls its numbers tunable defaults. These were changed in play, each with a
comment at the value:

- **Attack:** +60% power for 4 s (default +25%; +40% until balance round 1), each boost stacked on a burning one adds +60% (stackPower 0.6). `src/sim/tuning.ts`.
- **Climb gradient:** the climb sector's grade is scaled ×3.2 (the spec starts at ×1.5,
  "tunable per sector"); at ×1.5 over the 1:8 compression the climb gained 43 m and read
  as a false flat. `src/track/config.ts`.
- **AI attacks:** carry the player's full attack bonus (aiAttackShare 1; it was 0.6 while the bunch was weak). `src/game/config.ts`.
- **Draft:** up to 85% less drag at 1.5 m, fading to nothing at 10 m, within 0.9 m of the wheel (spec default 30% over 8 m, 0.8 m): the wake is worth sitting in. `src/sim/tuning.ts`.
- **Catch-up help:** from 0.8 s behind the wheel ahead, rising to +110% power at 1.4 s (was +45% at 3 s). The descent is nearly all drag, so help has to be generous to get a dropped rider back. `src/game/config.ts`.
- **Bust:** held 1.5 s, +1 s penalty (spec default 2 s and 5 s); the ref's copy reads the number. `src/sim/tuning.ts`.
- **The bunch:** strengths 1.02–1.10 (was 0.98–1.08), Wheelsucker stacks three boosts in the sprint, the Rookie attacks early. `src/game/roster.ts`.
- **Starting Legs:** 75%, because the slice starts ten miles into the race and a bottle
  on full Legs did nothing. `src/game/config.ts`.
- **Corner cut:** boosted ×3 so it tempts, and capped by a rule at 1.8 s saved per cut so
  a busted cut can never beat the clean line. `src/sim/tuning.ts`, `src/sim/progress.ts`.
- **Bottles:** a bottle always refills Legs; it adds a boost only below the carry limit
  (five), and says so in its pop-up. Cups work the same way: a rider at the limit rides
  through them untouched. `src/game/race.ts`.
- **The feed zone is a free lesson:** the ref never busts before `feedEnd`, so a rider can
  learn the yellow line and the bottle hand-up without paying for it. `src/game/race.ts`.
- **The feed-zone hand-up:** automatic, and it gives a boost. Ride through the window on
  the soigneurs' side and the bottle is handed up (the GRAB button is gone). The window
  reaches 25 m either side of the hand-up (spec default 14 m) and the soigneurs' side
  starts 1.8 m from the centre line (was 1.2 m): a long window, but you have to keep right.
  `src/sim/tuning.ts` (`feed`), `src/sim/action.ts`.
- **Third bust:** disqualification (the spec's "joke ending for repeat offenders").
- **Analytics:** a local tally only (`src/ui/tally.ts`); the private host blocks network calls.

## License

The code is MIT licensed: see [LICENSE](LICENSE).

One character wears a photo head (`src/render/headAtlas.generated.ts`). That image is of a real
person and is included for this game only: it is not covered by the MIT license, so please leave it
out of anything you build from this code.
