import { describe, expect, it } from "vitest";
import { Inventory } from "../src/core/inventory";
function live(i: Inventory, id: string): void {
  i.transition(id, "trough", "shooter");
  i.transition(id, "shooter", "live");
}
describe("inventory", () => {
  it("reserves live capacity and extras atomically", () => {
    const inventory = new Inventory();
    for (let n = 1; n <= 4; n++) live(inventory, `base-${n}`);
    expect(inventory.reserveCapture("first", "base-1", false)).toBe(true);
    expect(inventory.reserveCapture("second", "base-2", true)).toBe(true);
    expect(inventory.count).toBe(6);
    expect(inventory.reserveCapture("third", "base-3", true)).toBe(false);
    expect(inventory.abortCapture("second")).toBe(true);
    expect(inventory.count).toBe(4);
    expect(inventory.reserveCapture("second2", "base-2", true)).toBe(true);
    expect(inventory.commitCapture("second2")).toEqual(["extra-1", "extra-2"]);
    expect(inventory.count).toBe(6);
  });
  it("returns base tokens and retires extras", () => {
    const i = new Inventory();
    for (let n = 1; n <= 4; n++) live(i, `base-${n}`);
    i.reserveCapture("r", "base-1", true);
    const [extra] = i.commitCapture("r");
    live(i, extra);
    i.transition(extra, "live", "draining");
    i.transition(extra, "draining", "retired");
    expect(i.count).toBe(5);
    i.transition("base-2", "live", "draining");
    i.transition("base-2", "draining", "trough");
    expect(i.count).toBe(5);
  });
});
