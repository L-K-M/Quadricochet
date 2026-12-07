import { describe, expect, it } from "vitest";
import { Inventory } from "../src/core/inventory";
import { LockCycle } from "../src/core/lock";
function setup() {
  const inventory = new Inventory();
  for (let n = 1; n <= 4; n++) {
    inventory.transition(`base-${n}`, "trough", "shooter");
    inventory.transition(`base-${n}`, "shooter", "live");
  }
  return { inventory, lock: new LockCycle(inventory) };
}
describe("lock admission cycle", () => {
  it("rejects a capture dated before its reservation without consuming it", () => {
    const { inventory, lock } = setup();
    lock.light(10);
    expect(lock.reserve("early", "base-1", 9)).toBe(false);
    expect(lock.reserve("first", "base-1", 12)).toBe(true);
    expect(() => lock.capture("first", "base-1", 11)).toThrow(
      "Invalid capture tick",
    );
    expect(inventory.get("base-1").state).toBe("capturing");
    expect(lock.capture("first", "base-1", 12)).toEqual([]);
    expect(inventory.get("base-1").state).toBe("locked");
    expect(lock.reserve("second", "base-2", 11)).toBe(false);
    expect(lock.reserve("second", "base-2", 12)).toBe(true);
  });
  it("serializes the first admission and pins an accepted second over timeout", () => {
    const { lock } = setup();
    lock.light(0);
    expect(lock.reserve("a", "base-1", 1)).toBe(true);
    expect(lock.reserve("b", "base-2", 2)).toBe(false);
    lock.capture("a", "base-1", 10);
    expect(lock.reserve("b", "base-2", 2879)).toBe(true);
    expect(lock.timeoutDue(3000)).toBe(false);
    expect(lock.abort("b")).toBe(true);
    expect(lock.timeoutDue(3000)).toBe(true);
  });
  it("rejects admission at the exact first-ball deadline", () => {
    const { lock } = setup();
    lock.light(0);
    lock.reserve("a", "base-1", 0);
    lock.capture("a", "base-1", 10);
    expect(lock.reserve("b", "base-2", 2890)).toBe(false);
    expect(lock.timeoutDue(2890)).toBe(true);
  });
  it("starts the full cooldown only after a timed-out ball physically ejects", () => {
    const { inventory, lock } = setup();
    lock.light(0);
    lock.reserve("a", "base-1", 0);
    lock.capture("a", "base-1", 10);
    const deadline = 2890;
    expect(() => lock.confirmTimeoutEjection("base-1", deadline)).toThrow();
    inventory.transition("base-1", "locked", "ejecting");
    inventory.transition("base-1", "ejecting", "live");
    expect(() => lock.confirmTimeoutEjection("base-1", deadline - 1)).toThrow();
    lock.confirmTimeoutEjection("base-1", deadline);
    expect(lock.state).toBe("cooldown");
    expect(lock.light(deadline)).toBe(false);
    lock.advance(deadline + 3599);
    expect(lock.state).toBe("cooldown");
    lock.advance(deadline + 3600);
    expect(lock.state).toBe("dark");
  });
  it("reserves both extra balls before committing a second capture", () => {
    const { inventory, lock } = setup();
    lock.light(0);
    expect(lock.reserve("first", "base-1", 1)).toBe(true);
    expect(lock.capture("first", "base-1", 2)).toEqual([]);
    expect(lock.reserve("second", "base-2", 3)).toBe(true);
    expect(inventory.count).toBe(6);
    expect(lock.capture("second", "base-2", 4)).toEqual(["extra-1", "extra-2"]);
    expect(inventory.get("base-1").state).toBe("locked");
    expect(inventory.get("base-2").state).toBe("locked");
    expect(lock.state).toBe("releasing");
    expect(() => lock.completeRelease(10)).toThrow();
    for (const id of ["base-1", "base-2"])
      inventory.transition(id, "locked", "ejecting");
    for (const id of ["extra-1", "extra-2"])
      inventory.transition(id, "trough", "shooter");
    expect(() => lock.recordExtraFeed("extra-1", 10)).toThrow();
    expect(lock.recordStoredRelease("base-1", 10)).toBe(true);
    expect(lock.recordStoredRelease("base-1", 10)).toBe(false);
    expect(() => lock.recordStoredRelease("base-2", 69)).toThrow();
    expect(lock.recordStoredRelease("base-2", 70)).toBe(true);
    expect(lock.recordExtraFeed("extra-1", 70)).toBe(true);
    expect(lock.recordExtraFeed("extra-2", 70)).toBe(true);
    lock.completeRelease(70);
    expect(lock.state).toBe("cooldown");
  });
  it("completes a release after a released ball has already drained", () => {
    const { inventory, lock } = setup();
    lock.light(0);
    lock.reserve("first", "base-1", 1);
    lock.capture("first", "base-1", 2);
    lock.reserve("second", "base-2", 3);
    lock.capture("second", "base-2", 4);
    for (const id of ["base-1", "base-2"])
      inventory.transition(id, "locked", "ejecting");
    lock.recordStoredRelease("base-1", 10);
    lock.recordStoredRelease("base-2", 70);
    // The first stored ball rolls out and drains while the extras feed.
    inventory.transition("base-1", "ejecting", "live");
    inventory.transition("base-1", "live", "draining");
    inventory.transition("base-1", "draining", "trough");
    for (const id of ["extra-1", "extra-2"]) {
      inventory.transition(id, "trough", "shooter");
      lock.recordExtraFeed(id, 300);
    }
    lock.completeRelease(300);
    expect(lock.state).toBe("cooldown");
  });
  it("counts pending captures across two locks when protecting the two free balls", () => {
    const { inventory, lock: first } = setup();
    const second = new LockCycle(inventory);
    first.light(0);
    second.light(0);
    expect(first.reserve("first", "base-1", 1)).toBe(true);
    expect(second.reserve("second", "base-2", 1)).toBe(true);
    first.capture("first", "base-1", 2);
    second.capture("second", "base-2", 2);
    expect(first.reserve("third", "base-3", 3)).toBe(false);
    expect(second.reserve("fourth", "base-4", 3)).toBe(false);
    expect(inventory.count).toBe(4);
  });
});
