declare const __QUAD_BUILD_HASH__: string;
declare const __QUAD_APP_VERSION__: string;
declare const __QUAD_TABLE_HASH__: string;
declare const __QUAD_RULES_HASH__: string;
declare const __QUAD_ASSETS_HASH__: string;
/** Fingerprints of the inputs to this Vite build; dev hot reload requires a server restart. */
export const buildIdentity = {
  appVersion: __QUAD_APP_VERSION__,
  build: __QUAD_BUILD_HASH__,
  tableHash: __QUAD_TABLE_HASH__,
  rulesHash: __QUAD_RULES_HASH__,
  assetHash: __QUAD_ASSETS_HASH__,
  inputVersion: 1,
  prngVersion: 1,
  microsteps: 4,
};
import RAPIER from "@dimforge/rapier3d-compat";

/** Diagnostic compatibility only; a browser UA does not identify CPU architecture. */
export function browserReplayIdentity() {
  return {
    ...buildIdentity,
    engine: `rapier-${RAPIER.version()}|${navigator.userAgent}|${navigator.platform}`,
  };
}
