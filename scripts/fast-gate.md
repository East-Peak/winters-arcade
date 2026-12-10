# Parallel browser checks

```sh
npm run gate:fast
npm run gate:fast -- --concurrency 6
npm run gate:fast -- --since origin/main --concurrency 6
npm run check:mobile -- --list-profiles
npm run check:mobile -- --profile 'iPhone 13'
npm run check:mobile -- --shard 1/6
npm run check:screen -- --list-profiles
npm run check:screen -- --profile body
npm run check:screen -- --shard 2/3
```

The default fast gate runs `check`, builds once, runs six mobile shards and the three
screen parts with up to four workers, then runs both load scripts without other gate
jobs competing for CPU. A failed shard does not cancel the rest. Logs and screenshots
are isolated under a new `check-output/gate-*` directory. The merged summary reports
browser assertion totals and every job's exit status; any failure fails the gate.
Do not run a separate build or timing check alongside this runner.

The original mobile and screen commands still build and run their complete checks
by default. The mobile `--only` substring option is preserved; `--profile` is an exact
name. `--shard i/n` is 1-based and partitions the runnable units in order, round-robin.
`--list-profiles` does not build or launch a browser. Legacy mobile modifiers affect
which units are runnable; invalid names and empty shard configurations fail early.

For the default Winters course, the six mobile shards contain:

| Shard | Full run            | Additional layout    |
| ----- | ------------------- | -------------------- |
| 1     | iPhone 13           | mirrored portrait    |
| 2     | iPhone 13 landscape | mirrored landscape   |
| 3     | Pixel 7             | two arrows           |
| 4     | iPhone SE           | three laps portrait  |
| 5     | Instagram in-app    | three laps landscape |
| 6     | desktop             | landscape 844x300    |

This includes all five full phone profiles, all six supplementary layouts, and the
desktop run. The screen `phone` part retains the original **substring** selection:
`--only 'iPhone 13' --no-playthrough`, including its short-landscape title checks.
No assertions, thresholds, or browser timeouts were relaxed.

`--since` compares the working tree to the merge base of the named ref and HEAD,
including staged, unstaged, and untracked paths. Missing refs fail; fetch the intended
base first if necessary. The chosen and skipped checks are printed before execution:

- Docs and course caches only: `check`.
- CSS only: `check`, screen, mobile.
- UI, render, or app directory changes: also popout, budget, and load, without racing.
- Racing, tuning, shared, or unknown paths: all of the above, then race and balance.

Path selection is conservative: a render file path cannot establish whether a change
adds drawn objects, so display code keeps the budget check. This is feedback tooling;
it does not replace the separate publishing gates in `CLAUDE.md`.

All harness-based scripts accept `CHECK_PORT=4173` for an explicit strict preview
port. The fast gate clears that override and lets each child choose a free port.
`CHECK_OUTPUT_DIR` overrides mobile/body screenshot destinations; the runner sets it
per job. For an existing build, invoke `node scripts/check-mobile.mjs ...` or
`node scripts/check-screen.mjs --skip-build ...` directly.

The branch workflow builds once on Linux, then runs screen/mobile/load jobs on
separate Mac runners, with npm and Playwright caches, logs, screenshots when emitted,
and three-day artifact retention. Main and docs/cache-only pushes are excluded.
No secrets or deployment steps are used. Load scripts retain their existing diagnostics;
they do not currently emit screenshots.

The six-way count average is about 224 assertions from a roughly 1,340-assertion run.
It is not a measured per-shard count or a sixfold speed guarantee: full phone races,
layout-only runs, and the Pixel podium path cost different amounts of time. On
independent adequately sized workers, budget roughly 7–10 minutes for a mobile wave
that previously took 30–40 minutes serially, plus setup/build time. A local full gate
also adds its isolated load phase; CPU contention may erase much of the speedup.
Browser behavior, GitHub execution, and these timing estimates still require a run
on the authorized check machines.
