import { describe, expect, it } from "vitest";
import { Diverter } from "../src/mechanisms/diverter";
describe("diverter", () => {
  it("stops motor progression while its swept envelope becomes occupied", () => {
    const gate = new Diverter();
    gate.toggle();
    gate.step(0, false);
    gate.step(10, false);
    gate.step(20, true);
    gate.step(30, true);
    gate.step(40, false);
    expect(gate.actual).toBe("return");
    gate.step(44, false);
    expect(gate.actual).toBe("crossfire");
  });
  it("defers movement until clear and reports actual route after motor travel", () => {
    const gate = new Diverter();
    gate.toggle();
    gate.step(0, true);
    expect(gate.moving).toBe(false);
    expect(gate.actual).toBe("return");
    gate.step(10, false);
    expect(gate.moving).toBe(true);
    gate.step(33, false);
    expect(gate.actual).toBe("return");
    gate.step(34, false);
    expect(gate.actual).toBe("crossfire");
  });
});
