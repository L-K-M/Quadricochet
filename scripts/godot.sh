#!/usr/bin/env bash
# Test and export the Godot build.
#
#   scripts/godot.sh test       headless rules and physics tests
#   scripts/godot.sh export     Steam Deck build: godot/build/linux/quadricochet.x86_64
#   scripts/godot.sh telemetry  four-computer matches measured against the
#                               targets in docs/design/plan.md; options after
#                               it pass through, such as --tables=a,b
#                               --matches=3 --seconds=180 --json
#   scripts/godot.sh            test and export
#
# Set GODOT to the Godot 4.7.2 binary if it is not on PATH. Exporting needs
# the matching export templates installed.
set -euo pipefail

GODOT="${GODOT:-godot}"
root=$(cd "$(dirname "$0")/.." && pwd)
project="$root/godot"
mode="${1:-all}"

command -v "$GODOT" >/dev/null 2>&1 || {
	echo "error: Godot not found; install 4.7.2 or set GODOT=/path/to/godot" >&2
	exit 1
}

# Importing builds the class cache that the scripts and tests rely on.
"$GODOT" --headless --path "$project" --import >/dev/null 2>&1 || true
[ -f "$project/.godot/global_script_class_cache.cfg" ] || {
	echo "error: the Godot import did not produce a class cache" >&2
	exit 1
}

run_tests() {
	"$GODOT" --headless --path "$project" -s tests/run_tests.gd --fixed-fps 480
}

run_telemetry() {
	"$GODOT" --headless --path "$project" -s tools/telemetry.gd --fixed-fps 480 -- "$@"
}

run_export() {
	local out="$project/build/linux/quadricochet.x86_64"
	mkdir -p "$(dirname "$out")"
	rm -f "$out"
	"$GODOT" --headless --path "$project" --export-release "Linux" "$out"
	[ -s "$out" ] || {
		echo "error: export did not write $out" >&2
		exit 1
	}
	echo "exported $out"
}

case "$mode" in
	test) run_tests ;;
	export) run_export ;;
	telemetry)
		shift
		run_telemetry "$@"
		;;
	all) run_tests && run_export ;;
	*)
		echo "usage: scripts/godot.sh [test|export|telemetry|all]" >&2
		exit 2
		;;
esac
