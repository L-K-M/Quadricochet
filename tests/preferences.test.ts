import { describe, expect, it } from "vitest";
import {
  defaultPreferences,
  loadPreferences,
  savePreferences,
} from "../src/settings/preferences";
describe("preferences storage", () => {
  it("round trips valid settings and rejects conflicting key assignments", () => {
    let text = "";
    const storage = {
      getItem: () => text,
      setItem: (_: string, value: string) => {
        text = value;
      },
    };
    const preferences = defaultPreferences();
    preferences.master = 0.3;
    expect(savePreferences(storage, preferences)).toBe(true);
    expect(loadPreferences(storage).master).toBe(0.3);
    preferences.keys[2].left = preferences.keys[1].left;
    savePreferences(storage, preferences);
    expect(loadPreferences(storage)).toEqual(defaultPreferences());
  });
  it("survives inaccessible storage", () => {
    expect(
      loadPreferences({
        getItem: () => {
          throw new Error("denied");
        },
      }),
    ).toEqual(defaultPreferences());
    expect(
      savePreferences(
        {
          setItem: () => {
            throw new Error("denied");
          },
        },
        defaultPreferences(),
      ),
    ).toBe(false);
  });
  it("repairs legacy reserved navigation keys without discarding other preferences", () => {
    const previous = defaultPreferences();
    previous.master = 0.3;
    previous.keys[1].left = "Tab";
    previous.keys[2].left = "KeyQ";
    const loaded = loadPreferences({ getItem: () => JSON.stringify(previous) });
    expect(loaded.master).toBe(0.3);
    expect(loaded.keys[2].left).toBe("KeyQ");
    expect(loaded.keys[1].left).toBe("F13");
  });
  it("migrates old settings and rejects conflicting gamepad mappings", () => {
    const old = JSON.parse(JSON.stringify(defaultPreferences())) as Record<
      string,
      unknown
    >;
    delete old.gamepads;
    const storage = { getItem: () => JSON.stringify(old) };
    expect(loadPreferences(storage).gamepads[1].left).toEqual([4, 6]);
    const bad = defaultPreferences();
    bad.master = 0.3;
    bad.gamepads[1].left = [0];
    bad.gamepads[2].left = [2];
    const repaired = loadPreferences({ getItem: () => JSON.stringify(bad) });
    expect(repaired.master).toBe(0.3);
    expect(repaired.gamepads[1].left).toEqual([4, 6]);
    expect(repaired.gamepads[2].left).toEqual([2]);
  });
});
