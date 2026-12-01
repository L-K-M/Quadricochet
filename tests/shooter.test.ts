import { describe, expect, it } from "vitest";
import { ShooterQueues } from "../src/core/shooter";
import type { PlayerId } from "../src/core/scoring";
describe("shooter queues", () => {
  it("protects the opening schedule and retains a stalled launch", () => {
    const q = new ShooterQueues();
    q.enqueue({ ballId: "open", seat: 1, readyTick: 0, reason: "opening" });
    q.load(1, 0, true);
    q.charge(1, 10);
    expect(q.release(1, 20)).toBeNull();
    expect(q.autoDue(1, 1000)).toBe(false);
    expect(q.release(1, 1000, true)?.serve.ballId).toBe("open");
    q.retry(1, "open", 1001);
    expect(q.release(1, 1002, true)?.serve.ballId).toBe("open");
  });
  it("maps a manual press from minimum to full compression", () => {
    const q = new ShooterQueues();
    q.enqueue({
      ballId: "x",
      seat: 2,
      readyTick: 0,
      reason: "normal-drain-return",
    });
    q.load(2, 0, true);
    q.charge(2, 0);
    expect(q.release(2, 120)?.compression).toBeCloseTo(0.825);
    q.confirmClear(2, "x");
    q.enqueue({
      ballId: "y",
      seat: 2,
      readyTick: 0,
      reason: "normal-drain-return",
    });
    q.load(2, 120, true);
    q.charge(2, 120);
    expect(q.release(2, 1000)?.compression).toBe(1);
  });
  it("serializes occupancy and auto launch deadline", () => {
    const q = new ShooterQueues();
    q.enqueue({
      ballId: "a",
      seat: 1,
      readyTick: 480,
      reason: "normal-drain-return",
    });
    q.enqueue({
      ballId: "b",
      seat: 1,
      readyTick: 480,
      reason: "recovery",
      attribution: { controller: null, attackEligible: false },
    });
    expect(q.load(1, 479, true)).toBeNull();
    expect(q.load(1, 480, false)).toBeNull();
    expect(q.load(1, 480, true)?.ballId).toBe("a");
    expect(q.load(1, 481, true)).toBeNull();
    expect(q.autoDue(1, 1199)).toBe(false);
    expect(q.autoDue(1, 1200)).toBe(true);
    expect(q.release(1, 1200, true)?.compression).toBe(0.65);
    expect(q.load(1, 1201, true)).toBeNull();
    q.confirmClear(1, "a");
    expect(q.load(1, 1201, true)?.ballId).toBe("b");
  });
  it("retains a visibly charged plunger on timeout and across pause", () => {
    const q = new ShooterQueues();
    q.enqueue({
      ballId: "charged",
      seat: 1,
      readyTick: 0,
      reason: "normal-drain-return",
    });
    q.load(1, 0, true);
    q.charge(1, 0);
    expect(q.chargingCompression(1, 120)).toBeCloseTo(0.825);
    q.recordCompression(1, 0.825);
    q.cancelCharges();
    expect(q.chargingCompression(1, 120)).toBeNull();
    q.charge(1, 120);
    expect(q.chargingCompression(1, 240)).toBeCloseTo(1);
    expect(q.release(1, 720, true)?.compression).toBe(1);
  });
  it("freezes the last physically staged charge when a release waits or play pauses", () => {
    const q = new ShooterQueues();
    q.enqueue({
      ballId: "x",
      seat: 1,
      readyTick: 0,
      reason: "normal-drain-return",
    });
    q.load(1, 0, true);
    q.charge(1, 0);
    q.recordCompression(1, 0.7);
    expect(q.finishCharge(1)).toBe(true);
    expect(q.chargingCompression(1, 600)).toBeNull();
    expect(q.release(1, 600)?.compression).toBe(0.7);
  });
  it("moves a recovery to another seat without changing its schedule or attribution", () => {
    const q = new ShooterQueues();
    q.enqueue({
      ballId: "recover",
      seat: 1,
      readyTick: 480,
      reason: "recovery",
      attribution: { controller: 2, attackEligible: true },
    });
    expect(q.moveRecovery("recover", 4)).toBe(true);
    expect(q.queued(1)).toEqual([]);
    expect(q.next(4)).toEqual({
      ballId: "recover",
      seat: 4,
      readyTick: 480,
      reason: "recovery",
      attribution: { controller: 2, attackEligible: true },
    });
  });
  it("keeps an in-flight queue head pinned when an older recovery is reassigned", () => {
    const q = new ShooterQueues();
    q.enqueue({
      ballId: "active",
      seat: 1,
      readyTick: 100,
      reason: "normal-drain-return",
    });
    q.enqueue({
      ballId: "older",
      seat: 2,
      readyTick: 10,
      reason: "recovery",
      attribution: { controller: 3, attackEligible: true },
    });
    q.reserveHead(1, "active");
    expect(q.moveRecovery("older", 1)).toBe(true);
    expect(q.queued(1).map((serve) => serve.ballId)).toEqual([
      "active",
      "older",
    ]);
    expect(q.load(1, 100, true, "older")).toBeNull();
    expect(q.occupant(1)).toBeNull();
    expect(q.replayState().reservations[0]).toBe("active");
    expect(q.load(1, 100, true, "active")?.ballId).toBe("active");
    expect(q.replayState().reservations[0]).toBeNull();
    q.release(1, 100, true);
    q.confirmClear(1, "active");
    expect(q.load(1, 101, true)?.ballId).toBe("older");
  });
  it("unpins a cancelled transfer and restores ready-time ordering", () => {
    const q = new ShooterQueues();
    q.enqueue({
      ballId: "active",
      seat: 1,
      readyTick: 100,
      reason: "normal-drain-return",
    });
    q.enqueue({
      ballId: "older",
      seat: 2,
      readyTick: 10,
      reason: "recovery",
      attribution: { controller: null, attackEligible: false },
    });
    q.reserveHead(1, "active");
    q.moveRecovery("older", 1);
    expect(q.cancel("active")).toBe(true);
    expect(q.replayState().reservations[0]).toBeNull();
    expect(q.load(1, 100, true)?.ballId).toBe("older");
  });
  it("does not reorder equal-age recoveries on same-seat reassignment", () => {
    const q = new ShooterQueues();
    for (const ballId of ["a", "b"])
      q.enqueue({
        ballId,
        seat: 1,
        readyTick: 10,
        reason: "recovery",
        attribution: { controller: null, attackEligible: false },
      });
    expect(q.moveRecovery("a", 1)).toBe(true);
    expect(q.queued(1).map((s) => s.ballId)).toEqual(["a", "b"]);
    q.reserveHead(1, "a");
    expect(q.moveRecovery("a", 1)).toBe(true);
    expect(q.queued(1).map((s) => s.ballId)).toEqual(["a", "b"]);
  });
  it("does not duplicate a recovery token when moving seats", () => {
    const q = new ShooterQueues();
    q.enqueue({
      ballId: "recover",
      seat: 1,
      readyTick: 480,
      reason: "recovery",
      attribution: { controller: null, attackEligible: false },
    });
    q.enqueue({
      ballId: "other",
      seat: 3,
      readyTick: 240,
      reason: "normal-drain-return",
    });
    expect(q.moveRecovery("recover", 3)).toBe(true);
    const copies = ([1, 2, 3, 4] as PlayerId[])
      .flatMap((seat) => q.queued(seat))
      .filter((serve) => serve.ballId === "recover");
    expect(copies).toHaveLength(1);
    expect(copies[0]?.seat).toBe(3);
    expect(q.queued(3).map((serve) => serve.ballId)).toEqual([
      "other",
      "recover",
    ]);
  });
  it("rejects a queued non-recovery token", () => {
    const q = new ShooterQueues();
    q.enqueue({
      ballId: "normal",
      seat: 2,
      readyTick: 480,
      reason: "normal-drain-return",
    });
    expect(q.moveRecovery("normal", 3)).toBe(false);
    expect(q.next(2)).toEqual({
      ballId: "normal",
      seat: 2,
      readyTick: 480,
      reason: "normal-drain-return",
    });
    expect(q.queued(3)).toEqual([]);
  });
  it("rejects an invalid destination before mutating queues", () => {
    const q = new ShooterQueues();
    q.enqueue({
      ballId: "recover",
      seat: 1,
      readyTick: 480,
      reason: "recovery",
      attribution: { controller: 2, attackEligible: true },
    });
    q.enqueue({
      ballId: "normal",
      seat: 2,
      readyTick: 240,
      reason: "normal-drain-return",
    });
    const before = q.replayState().queues;
    expect(() => q.moveRecovery("recover", 5 as unknown as PlayerId)).toThrow(
      RangeError,
    );
    expect(q.replayState().queues).toEqual(before);
  });
});
