#!/bin/bash
# Usage: bash scripts/look/run-on-worker.sh OUTPUT [menu,cats-hill|changed|all]
# Transfers tracked + unignored working files: unlike worker push, this includes uncommitted work.
set -euo pipefail
: "${LOOK_WORKER_HOST:?Set the worker SSH host}"
: "${LOOK_WORKER_ROOT:?Set the absolute worker jobs directory}"
: "${LOOK_WORKER_NODE:?Set the absolute worker Node bin directory}"
: "${LOOK_WORKER_BROWSERS:?Set the absolute worker Playwright browser directory}"
: "${LOOK_WORKER_TOOL:?Set the local worker claim/release helper path}"
output=${1:?Give an output folder outside the repository}
packs=${2:-changed}
[[ "$LOOK_WORKER_HOST" =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.@-]*$ ]] || { echo 'Invalid worker host' >&2; exit 2; }
for path in "$LOOK_WORKER_ROOT" "$LOOK_WORKER_NODE" "$LOOK_WORKER_BROWSERS"; do
  [[ "$path" =~ ^/[a-zA-Z0-9_./-]+$ ]] || { echo 'Worker paths must be absolute, without spaces or shell metacharacters' >&2; exit 2; }
done
[[ "$packs" =~ ^[a-z,-]+$ ]] || { echo 'Invalid pack names' >&2; exit 2; }
repo=$(git rev-parse --show-toplevel)
mkdir -p "$output"
output=$(cd "$output" && pwd)
[[ "$output/" != "$repo/"* ]] || { echo 'Output must be outside the repository' >&2; exit 2; }
# Include both old and new paths for renames; include untracked additions too.
git -C "$repo" diff --no-renames --name-only -z "${LOOK_DIFF_BASE:-HEAD}" > "$output/changed-paths.bin"
git -C "$repo" ls-files --others --exclude-standard -z >> "$output/changed-paths.bin"
git -C "$repo" ls-files -co --exclude-standard -z | while IFS= read -r -d '' file; do
  if [[ -e "$repo/$file" || -L "$repo/$file" ]]; then printf '%s\0' "$file"; fi
done > "$output/source-files.bin"
job="look-$(date +%s)-$$"
remote="$LOOK_WORKER_ROOT/$job"
export WORKER_SSH="ssh -o BatchMode=yes -o ConnectTimeout=8 $LOOK_WORKER_HOST"
"$LOOK_WORKER_TOOL" claim "$job" 'Winters look pack capture'
release() { "$LOOK_WORKER_TOOL" release "$job"; }
trap release EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
ssh -o BatchMode=yes "$LOOK_WORKER_HOST" "mkdir '$remote'"
rsync -a --from0 --files-from="$output/source-files.bin" "$repo/" "$LOOK_WORKER_HOST:$remote/"
rsync -a "$output/changed-paths.bin" "$LOOK_WORKER_HOST:$remote/changed-paths.bin"
status=0
ssh -o BatchMode=yes "$LOOK_WORKER_HOST" bash -s -- "$remote" "$LOOK_WORKER_NODE" "$LOOK_WORKER_BROWSERS" "$packs" <<'REMOTE' || status=$?
set -euo pipefail
cd "$1"
export PATH="$2:$PATH" PLAYWRIGHT_BROWSERS_PATH="$3" LOOK_WORKER=1
mkdir -p tmp look-output
export TMPDIR="$PWD/tmp"
npm ci > tmp/install.log 2>&1
npm run build > tmp/build.log 2>&1
node scripts/look/capture.mjs --dist dist --packs "$4" --files changed-paths.bin --out look-output > tmp/capture.log 2>&1
REMOTE
# Copy evidence even after a failed build/capture. The EXIT trap releases on every path.
rsync -a "$LOOK_WORKER_HOST:$remote/look-output/" "$output/" || status=1
rsync -a "$LOOK_WORKER_HOST:$remote/tmp/" "$output/logs/" || status=1
exit "$status"
