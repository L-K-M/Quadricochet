#!/usr/bin/env bash
# Build Quadricochet's static web artifact. The implementation plan requires
# typecheck, lint, unit/physics tests and a production build; all run through
# the package's check:foundation script. Until the implementation bootstrap
# (package.json and lockfile) exists, this script fails with that explanation.
#
# Usage: scripts/build.sh [--clean] [--check]
set -euo pipefail

if [[ "${1:-}" == --help || "${1:-}" == -h ]]; then
  awk 'NR==1 && /^#!/ {next} /^#/ {sub(/^# ?/,""); print; next} {exit}' "$0"
  exit 0
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
clean=false
check=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --clean) clean=true ;;
    --check) check=true ;;
    *) echo "error: unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

if [[ ! -f package.json || ! -f package-lock.json ]]; then
  echo 'error: the npm implementation bootstrap has not landed yet; see PLAN.md phase 0.' >&2
  exit 1
fi
command -v npm >/dev/null 2>&1 || {
  echo 'error: npm is required; use the Node.js version pinned in .nvmrc.' >&2
  exit 1
}

if $check; then
  echo 'npm ci (when node_modules is missing)'
  echo 'npm run check:foundation'
  echo 'artifact: dist/'
  exit 0
fi

if $clean; then
  rm -rf -- dist
fi
if [[ ! -d node_modules ]]; then
  echo '==> npm ci'
  npm ci
fi
echo '==> check:foundation'
npm run check:foundation
test -s dist/index.html
echo '==> built dist/'
