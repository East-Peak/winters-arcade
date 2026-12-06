#!/bin/sh
# One candidate cup rule, all its measures, on one machine (POSIX sh: runs on macOS and Linux).
# usage: scripts/sweep/variant.sh <name> <sets, comma separated> [workers]
#   e.g. scripts/sweep/variant.sh m7c2 GAME.pickups.leaderTakes=7,GAME.pickups.leaderClear=2 8
# Run from the repo root after `npm ci`. Writes plain text and JSON to sweep-out/<name>/, and last
# of all sweep-out/<name>/done (commit, name, sets), which is how a reader knows the run finished.
set -u
name=$1
specs=$2
workers=${3:-3}
out=sweep-out/$name
mkdir -p "$out" .tmp
export TMPDIR="$PWD/.tmp"

sets=""
old_ifs=$IFS
IFS=,
for s in $specs; do sets="$sets --set $s"; done
IFS=$old_ifs

# The probe imports from src/lab, so it runs from there; it is kept out of src so the suite never sees it.
probe=src/lab/zz_cup_probe.test.ts
cp scripts/sweep/cup-probe.test.ts "$probe"
trap 'rm -f "$probe"' EXIT

# shellcheck disable=SC2086  # $sets is a list of words on purpose
{
  npm run league -- measure --problem slice-attacker --workers "$workers" $sets \
    --out "$out/lg-taught" >"$out/family-taught.txt" 2>&1
  npm run league -- measure --problem slice-attacker --workers "$workers" $sets \
    --set LAB.expertTiming=0 --out "$out/lg-plain" >"$out/family-plain.txt" 2>&1
  npm run league -- measure --course winters \
    --style expert,competent,honest,casual,shelter-crosser --workers "$workers" $sets \
    --out "$out/lg-lap" >"$out/lap.txt" 2>&1
  CUP_WHAT=b4 CUP_SET=$specs CUP_OUT=$out/b4.json \
    npx vitest run "$probe" --maxWorkers=1 >"$out/b4.txt" 2>&1
  npm run balance -- --check --workers "$workers" $sets \
    --json "$out/balance.json" >"$out/balance.txt" 2>&1
}

printf '%s\n%s\n%s\n' "$(git rev-parse HEAD 2>/dev/null || cat .commit 2>/dev/null)" "$name" "$specs" >"$out/done"
