import { describe, expect, it } from "vitest";
import { TargetBank } from "../src/mechanisms/targets";
describe("shared target bank", () => {
  it("scores each knock once and delays resetting until clear", () => {
    const bank = new TargetBank();
    for (let i = 0; i < 3; i++) {
      expect(bank.knock(i, 10)).toEqual({ accepted: true, bank: i === 2 });
      expect(bank.knock(i, 10)).toEqual({ accepted: false, bank: false });
      bank.finishDrop(i);
    }
    expect(bank.beginReset(189, true)).toBe(false);
    expect(bank.beginReset(190, false)).toBe(false);
    expect(bank.beginReset(190, true)).toBe(true);
    expect(bank.knock(0, 190).accepted).toBe(false);
    bank.finishReset();
    expect(bank.knock(0, 190).accepted).toBe(true);
  });
});
