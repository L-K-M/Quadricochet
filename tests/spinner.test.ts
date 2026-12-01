import { describe, expect, it } from "vitest";
import { Spinner } from "../src/mechanisms/spinner";
describe("spinner", () => {
  it("latches strongest driver and scores multiple coasting turns with one toggle", () => {
    const spinner = new Spinner();
    spinner.contact([
      { ballId: "b", controller: 2, impulse: 0.1 },
      { ballId: "a", controller: 1, impulse: 0.1 },
    ]);
    expect(spinner.sourceBallId).toBe("a");
    expect(spinner.step(4 * Math.PI + 0.1, 10)).toEqual({
      turns: 2,
      driver: 1,
      toggle: true,
    });
    expect(spinner.step(2 * Math.PI, 10)).toEqual({
      turns: 1,
      driver: 1,
      toggle: false,
    });
  });
  it("does not accumulate a small repeated reversal", () => {
    const spinner = new Spinner();
    for (let i = 0; i < 1000; i++) {
      spinner.step(0.05, 1);
      expect(spinner.step(-0.05, -1).turns).toBe(0);
    }
    expect(spinner.step(0.05, 1).turns).toBe(0);
  });
  it("does not farm turns by reversing, and rearms after idle", () => {
    const spinner = new Spinner();
    spinner.contact([{ ballId: "a", controller: 1, impulse: 0.1 }]);
    spinner.step(Math.PI, 5);
    expect(spinner.step(-Math.PI, -5).turns).toBe(0);
    for (let i = 0; i < 240; i++) spinner.step(0, 0);
    expect(spinner.step(2 * Math.PI, 5)).toEqual({
      turns: 1,
      driver: null,
      toggle: true,
    });
  });
  it("rearms after 500 ms below the idle speed despite repeated contacts", () => {
    const spinner = new Spinner();
    spinner.contact([{ ballId: "a", controller: 1, impulse: 0.01 }]);
    spinner.step(2 * Math.PI, 2);
    for (let i = 0; i < 240; i++) {
      if (i % 20 === 0)
        spinner.contact([{ ballId: "a", controller: 1, impulse: 0.01 }]);
      spinner.step(0, 0.1);
    }
    expect(spinner.step(2 * Math.PI, 2)).toEqual({
      turns: 1,
      driver: null,
      toggle: true,
    });
  });
  it("preserves the 500 ms idle interval at 960 Hz", () => {
    const spinner = new Spinner(480);
    spinner.contact([{ ballId: "a", controller: 1, impulse: 0.01 }]);
    for (let i = 0; i < 479; i++) spinner.step(0, 0);
    expect(spinner.sourceBallId).toBe("a");
    spinner.step(0, 0);
    expect(spinner.sourceBallId).toBeNull();
  });
});
