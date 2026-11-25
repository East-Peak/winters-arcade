# Winters Arcade

An arcade interpretation of the Winters Road Race course. Slice 1: Cantelow feed zone → descent.
Low-poly, N64-style browser cycling game (TypeScript + three.js).

## Commands

- `npm run dev` — Vite dev server
- `npm run verify` — typecheck, lint, format check, tests, build, size budget (1.5 MB gzipped)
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
  again, under `--autoplay-policy=user-gesture-required`), console errors and a software-GL frame rate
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
- `src/input/` keyboard and touch
- `src/render/` three.js rendering
- `src/audio/`, `src/ui/`, `src/data/`
- `scripts/` build helpers (size check, artifact page)
