# Offline course builder

```
npm run course -- cats-hill-classic
npm run course -- early-birds --stage aerial-width
npm run course -- early-birds --from geometry --dry-run
npm run course -- --all-criteriums --dry-run
npm run course -- --status
```

`--stage` includes ancestors. `--from` includes descendants but requires fresh
ancestors; it does not force a fresh stage to rerun. Unknown ids/options fail.
Status and dry-run never create directories, briefs, caches or receipts.

Set `COURSE_WORK_DIR` for the common external root, or `--work-dir` for one course's
exact directory (batch mode appends the course id). The default root is
`/private/tmp/claude-501/s/164945231030/scratchpad/course-work`. Work directories
inside the repository, including symlink aliases, are rejected.

Each course has `manifest.json`, `briefs/`, `logs/`, `candidate/run-*/` and
`cache/{map,built,route,sheet,aerial}`. Existing OSM and course caches are imported
locally. Legacy `scratchpad/aerial/<id>` remains a read-through source; response
URL keys, successful receipt hashes, byte lengths, archived bodies and TIFF hashes
are validated. `COURSE_AERIAL_PYTHON` can select an existing Python interpreter
with NumPy/Pillow. No dependencies are installed and every producer is offline.

Producers run in private candidate copies. Source modules and installed packages
are read through symlinks; source course outputs are copied, never linked. Only
outputs byte-identical to the repository can earn a builder receipt. Differences
produce an owner-review brief and retain the candidate. Nothing activates or
copies candidates into the game. Failed setup never reuses a partial candidate.
Full map replay uses `course-sheet --full --strict`, followed by the existing
character/look/frontage producers, then verifies their final manifest contracts.

A `fresh` automatic stage means reproducible bytes with pinned inputs, not visual
acceptance, surveyed widths, source-license clearance or owner geometry approval.
Coverage is separately labeled; aerial measured/inferred/unknown percentages
remain review-required. Missing/unverified original receipts stay visible in
`upstream-status.json`. Builder receipts do not rewrite repository manifests.
Blocked results persist with a fingerprint, becoming stale when inputs change.
Exit 2 means unfinished/blocked work; invalid arguments fail with exit 1.

This is the core passing boundary. Agent stages stop and write briefs; their
completion/attestation adapters remain to be built. `--lap` video intake and
sanitized observation intake, `--kit-matrix`, and the 6–8-anchor review selector
are deferred. Width-profile compilation is a declared stub awaiting integration
of the `crit-width` schema/compiler. No other worktree is read or modified.
New route acquisition/authoring is still the existing `course:route`/trace
workflow: this runner pins the 36 existing source routes without retracing them.
