# Winters Arcade

- Strict red/green TDD: write the failing test first.
- `src/sim` and `src/track` are pure and Vitest-tested. Rendering stays separate and is never imported by sim/track.
- Run `npm run verify` before every commit.
- Git author must be stuart@eastpeak.cc.
- Never `git add -A`; stage explicit paths.
