import { describe, expect, it } from "vitest";
import { RampPassages } from "../src/mechanisms/ramp";
describe("ramp passage", () => {
  it("does not score a lock spur or carry a crest across attempts", () => {
    const ramp = new RampPassages();
    ramp.switch("b", "entry", true);
    ramp.switch("b", "crest", true);
    ramp.switch("b", "entry", true);
    ramp.switch("b", "commit", true, "return");
    expect(ramp.switch("b", "exit", true).completed).toBe(false);
    ramp.switch("b", "crest", true);
    ramp.switch("b", "commit", true, "lock");
    expect(ramp.switch("b", "exit", true)).toEqual({
      completed: false,
      route: "lock",
    });
  });
  it("requires ordered 3D switches and latches the route", () => {
    const ramp = new RampPassages();
    expect(ramp.switch("b", "exit", true).completed).toBe(false);
    ramp.switch("b", "entry", true);
    ramp.switch("b", "crest", false);
    expect(ramp.switch("b", "commit", true, "return").completed).toBe(false);
    ramp.switch("b", "crest", true);
    ramp.switch("b", "commit", true, "crossfire");
    expect(ramp.switch("b", "exit", true, "crossfire")).toEqual({
      completed: true,
      route: "crossfire",
    });
    expect(ramp.switch("b", "exit", true).completed).toBe(false);
  });
});
