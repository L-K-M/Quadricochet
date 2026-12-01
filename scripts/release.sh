#!/usr/bin/env bash
# Cuts a release once the npm implementation exists: bumps package.json and
# package-lock.json, updates the README version marker, commits, tags
# "v<version>", and with --push pushes branch + tag — which triggers
# .github/workflows/release.yml to build and publish the static web artifact.
#
# Usage: scripts/release.sh [X.Y.Z] [--push]
# Shared engine: https://github.com/L-K-M/release-tool (this stub only sets config).
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

if [[ ! -f package.json ]]; then
  echo 'error: releases require the npm implementation bootstrap; see PLAN.md phase 0.' >&2
  exit 1
fi

export RELEASE_APP_NAME="Quadricochet"
export RELEASE_KIND="npm"
export RELEASE_CI_NOTE="CI (release.yml) will now build and publish the static web GitHub Release artifact for the tag."
export RELEASE_INVOKED_AS="scripts/release.sh"

BIN="${LKM_RELEASE_BIN:-lkm-release}"
command -v "$BIN" >/dev/null 2>&1 || {
  echo "error: lkm-release not found — clone https://github.com/L-K-M/release-tool and run ./install.sh" >&2
  exit 1
}
exec "$BIN" "$@"
