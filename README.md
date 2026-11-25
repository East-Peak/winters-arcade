# Winters Arcade

An arcade interpretation of the Winters Road Race course. Slice 1: Cantelow feed zone → descent.
Low-poly, N64-style browser cycling game (TypeScript + three.js).

## Commands

- `npm run dev` — Vite dev server
- `npm run verify` — typecheck, lint, format check, tests, build, size budget (1.5 MB gzipped)
- `npm run build` — normal `dist/`
- `npm run build:artifact` — single-file `dist-artifact/index.html` plus bare `dist-artifact/page.html`

## Layout

- `src/track/` GPX to track pipeline (pure)
- `src/sim/` pure simulation modules
- `src/input/` keyboard and touch
- `src/render/` three.js rendering
- `src/audio/`, `src/ui/`, `src/data/`
- `scripts/` build helpers (size check, artifact page)
