#!/usr/bin/env bash
# Build Quadricochet's static web artifact. The implementation plan requires
# typecheck, lint, unit/physics tests and a production build; all run through
# the package's check:foundation script. Until the implementation bootstrap
# (package.json and lockfile) exists, this script fails with that explanation.
#
# --install also builds the Android debug APK with scripts/android.sh, then
# installs it with adb on every connected, authorized Android phone or
# tablet. Emulators are skipped, since they are often another tool's; set
# ANDROID_SERIAL to install on exactly that device or emulator instead. With
# no device connected it says so and leaves the APK in place. adb comes from
# the SDK's platform-tools (ANDROID_HOME, ANDROID_SDK_ROOT or the sdk.dir in
# android/local.properties) or from PATH.
#
# Usage: scripts/build.sh [--clean] [--check] [--install]
set -euo pipefail

if [[ "${1:-}" == --help || "${1:-}" == -h ]]; then
  awk 'NR==1 && /^#!/ {next} /^#/ {sub(/^# ?/,""); print; next} {exit}' "$0"
  exit 0
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
clean=false
check=false
install=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --clean) clean=true ;;
    --check) check=true ;;
    --install) install=true ;;
    *) echo "error: unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

apk=android/app/build/outputs/apk/debug/app-debug.apk

# Prints the adb to use, or nothing when none is installed.
find_adb() {
  local sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
  if [[ -z "$sdk" && -f android/local.properties ]]; then
    sdk=$(sed -n 's/^sdk\.dir=//p' android/local.properties | tail -n 1)
  fi
  if [[ -n "$sdk" && -x "$sdk/platform-tools/adb" ]]; then
    echo "$sdk/platform-tools/adb"
  elif command -v adb >/dev/null 2>&1; then
    command -v adb
  fi
}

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
  if $install; then
    echo 'scripts/android.sh'
    echo "adb install -r $apk (on each connected phone or tablet)"
  fi
  exit 0
fi

adb=''
if $install; then
  # Find adb before the long build, so a missing tool fails fast.
  adb=$(find_adb)
  if [[ -z "$adb" ]]; then
    echo 'error: --install needs adb; install the Android SDK platform-tools and set ANDROID_HOME, or put adb on PATH.' >&2
    exit 1
  fi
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

if ! $install; then
  exit 0
fi
echo '==> scripts/android.sh'
scripts/android.sh

echo '==> adb devices'
# Capture first so a failing adb stops the script under set -e.
listing=$("$adb" devices)
ready=()
unauthorized=()
emulators=()
while read -r serial state _; do
  state=${state%$'\r'}
  [[ -n "$serial" ]] || continue
  # adb names emulators emulator-<port>.
  if [[ -n "${ANDROID_SERIAL:-}" ]]; then
    [[ "$serial" == "$ANDROID_SERIAL" ]] || continue
  elif [[ "$serial" == emulator-* ]]; then
    emulators+=("$serial")
    continue
  fi
  case "$state" in
    device) ready+=("$serial") ;;
    unauthorized) unauthorized+=("$serial") ;;
  esac
done < <(tail -n +2 <<<"$listing")

for serial in ${emulators[@]+"${emulators[@]}"}; do
  echo "Skipping emulator $serial; set ANDROID_SERIAL=$serial to install there."
done

# The ${a[@]+...} form keeps empty arrays safe under set -u in bash 3.2.
for serial in ${unauthorized[@]+"${unauthorized[@]}"}; do
  echo "warning: $serial is connected but has not authorized USB debugging; unlock it and accept the prompt, then rerun." >&2
done
if [[ ${#ready[@]} -eq 0 ]]; then
  if [[ -n "${ANDROID_SERIAL:-}" ]]; then
    echo "error: ANDROID_SERIAL=$ANDROID_SERIAL is not connected and authorized; the APK was not installed: $apk" >&2
    exit 1
  fi
  echo "No Android phone or tablet is connected; the APK was not installed: $apk"
  exit 0
fi
for serial in ${ready[@]+"${ready[@]}"}; do
  echo "==> adb -s $serial install -r $apk"
  result=$("$adb" -s "$serial" install -r "$apk")
  echo "$result"
  # Older adb releases exit 0 even when the install fails.
  if [[ "$result" != *Success* ]]; then
    echo "error: installing on $serial failed." >&2
    exit 1
  fi
done
echo "Installed on ${#ready[@]} device(s)."
