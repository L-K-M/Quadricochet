import {
  DEFAULT_KEYS,
  defaultGamepadBinding,
  isReservedKey,
  type KeyBinding,
  type GamepadBinding,
} from "../input/bindings";
import type { PlayerId } from "../core/scoring";
export interface Preferences {
  version: 1;
  master: number;
  /** Retained for stored-settings compatibility; no music track ships yet. */
  music: number;
  mechanical: number;
  muted: boolean;
  reducedEffects: boolean;
  vibration: boolean;
  quality: "low" | "medium" | "high";
  keys: Record<PlayerId, KeyBinding>;
  gamepads: Record<PlayerId, GamepadBinding>;
}
export function defaultPreferences(): Preferences {
  return {
    version: 1,
    master: 0.8,
    music: 0.5,
    mechanical: 0.8,
    muted: false,
    reducedEffects: false,
    vibration: false,
    quality: "medium",
    keys: {
      1: { ...DEFAULT_KEYS[1] },
      2: { ...DEFAULT_KEYS[2] },
      3: { ...DEFAULT_KEYS[3] },
      4: { ...DEFAULT_KEYS[4] },
    },
    gamepads: {
      1: defaultGamepadBinding(),
      2: defaultGamepadBinding(),
      3: defaultGamepadBinding(),
      4: defaultGamepadBinding(),
    },
  };
}
const KEY = "quadricochet.preferences.v1";
/** Reject malformed and future versions rather than feeding untrusted state into controls. */
export function loadPreferences(
  storage: Pick<Storage, "getItem">,
): Preferences {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return defaultPreferences();
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object") return defaultPreferences();
    const value = data as Record<string, unknown>;
    const volume = (x: unknown) =>
      typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1;
    if (
      value.version !== 1 ||
      !volume(value.master) ||
      !volume(value.music) ||
      !volume(value.mechanical) ||
      typeof value.muted !== "boolean" ||
      typeof value.reducedEffects !== "boolean" ||
      typeof value.vibration !== "boolean" ||
      !["low", "medium", "high"].includes(value.quality as string) ||
      !value.keys ||
      typeof value.keys !== "object"
    )
      return defaultPreferences();
    const keys = value.keys as Record<string, unknown>;
    const used = new Set<string>();
    const repairedKeys = defaultPreferences().keys;
    const reserved: { player: PlayerId; action: keyof KeyBinding }[] = [];
    for (const player of [1, 2, 3, 4] as const) {
      const binding = keys[player];
      if (!binding || typeof binding !== "object") return defaultPreferences();
      for (const action of ["left", "right", "launch"] as const) {
        const code = (binding as Record<string, unknown>)[action];
        if (
          typeof code !== "string" ||
          !/^([A-Za-z][A-Za-z0-9]{1,31})$/.test(code)
        )
          return defaultPreferences();
        if (isReservedKey(code)) {
          reserved.push({ player, action });
          continue;
        }
        if (used.has(code)) return defaultPreferences();
        used.add(code);
        repairedKeys[player][action] = code;
      }
    }
    for (const { player, action } of reserved) {
      const preferred = defaultPreferences().keys[player][action];
      const replacement = [
        preferred,
        ...Array.from({ length: 12 }, (_, i) => `F${i + 13}`),
      ].find((code) => !used.has(code));
      if (!replacement) return defaultPreferences();
      repairedKeys[player][action] = replacement;
      used.add(replacement);
    }
    value.keys = repairedKeys;
    const pads =
      value.gamepads && typeof value.gamepads === "object"
        ? (value.gamepads as Record<string, unknown>)
        : {};
    const repaired = defaultPreferences().gamepads;
    for (const player of [1, 2, 3, 4]) {
      const pad = pads[player];
      if (!pad || typeof pad !== "object") continue;
      const usedButtons = new Set<number>();
      let valid = true;
      for (const action of ["left", "right", "launch"]) {
        const assigned = (pad as Record<string, unknown>)[action];
        if (
          !Array.isArray(assigned) ||
          assigned.length < 1 ||
          assigned.length > 2
        ) {
          valid = false;
          break;
        }
        for (const index of assigned) {
          if (
            !Number.isSafeInteger(index) ||
            index < 0 ||
            index > 31 ||
            index === 9 ||
            usedButtons.has(index)
          ) {
            valid = false;
            break;
          }
          usedButtons.add(index);
        }
      }
      if (valid) repaired[player as PlayerId] = pad as GamepadBinding;
    }
    value.gamepads = repaired;
    return value as unknown as Preferences;
  } catch {
    return defaultPreferences();
  }
}
export function savePreferences(
  storage: Pick<Storage, "setItem">,
  preferences: Preferences,
): boolean {
  try {
    storage.setItem(KEY, JSON.stringify(preferences));
    return true;
  } catch {
    return false;
  }
}
