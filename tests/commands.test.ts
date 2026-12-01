import { describe, expect, it } from "vitest";
import { CommandQueue } from "../src/input/commands";
describe("input observation", () => {
  it("preserves fast edges and assigns them to the next tick", () => {
    const q = new CommandQueue();
    q.observe(1, "left", true, 10);
    q.observe(1, "left", false, 11);
    expect(q.consume(5)).toEqual([
      { tick: 5, sequence: 0, player: 1, action: "left", pressed: true },
      { tick: 5, sequence: 1, player: 1, action: "left", pressed: false },
    ]);
    expect(q.consume(6)).toEqual([]);
  });
});
