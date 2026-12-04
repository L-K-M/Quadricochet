#!/usr/bin/env bash
# Build Quadricochet's Android debug APK. The production web build is copied
# into a Capacitor shell, so the game runs offline from files inside the APK.
# Needs JDK 21 and an Android SDK (ANDROID_HOME, ANDROID_SDK_ROOT or
# android/local.properties). The APK is debug-signed for sideloading only;
# release signing and store publishing are not set up.
#
# Usage: scripts/android.sh [--check]
set -euo pipefail

if [[ "${1:-}" == --help || "${1:-}" == -h ]]; then
  awk 'NR==1 && /^#!/ {next} /^#/ {sub(/^# ?/,""); print; next} {exit}' "$0"
  exit 0
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
apk=android/app/build/outputs/apk/debug/app-debug.apk

if [[ "${1:-}" == --check ]]; then
  echo 'npm ci (when node_modules is missing)'
  echo 'npm run build'
  echo 'npx cap sync android'
  echo '(cd android && ./gradlew assembleDebug)'
  echo "artifact: $apk"
  exit 0
fi
if [[ $# -gt 0 ]]; then
  echo "error: unknown argument: $1" >&2
  exit 2
fi

command -v java >/dev/null 2>&1 || {
  echo 'error: a JDK is required; install JDK 21 and put java on PATH.' >&2
  exit 1
}
if [[ -z "${ANDROID_HOME:-}${ANDROID_SDK_ROOT:-}" && ! -f android/local.properties ]]; then
  echo 'error: set ANDROID_HOME to the Android SDK, or write sdk.dir to android/local.properties.' >&2
  exit 1
fi

if [[ ! -d node_modules ]]; then
  echo '==> npm ci'
  npm ci
fi
echo '==> npm run build'
npm run build
echo '==> cap sync android'
npx cap sync android
echo '==> gradlew assembleDebug'
(cd android && ./gradlew assembleDebug --console=plain)
test -s "$apk"
echo "APK: $apk"
