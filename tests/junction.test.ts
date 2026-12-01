import { describe, expect, it } from "vitest";
import { Junction } from "../src/mechanisms/junction";
describe("junction arbitration", () => {
  it("rejects invalid or unquantized timestamps and invalid players", () => {
    const junction = new Junction();
    const valid = {
      tick: 0,
      microstep: 0,
      hitFraction: 0,
      player: 1 as const,
      ballId: "a",
    };
    for (const invalid of [
      { ...valid, tick: NaN },
      { ...valid, microstep: -1 },
      { ...valid, hitFraction: 0.5 },
      { ...valid, hitFraction: 1000001 },
      { ...valid, player: 5 as 1 },
      { ...valid, ballId: "" },
    ])
      expect(() => junction.request(invalid)).toThrow(
        "Invalid junction request",
      );
    expect(junction.occupant).toBeNull();
  });
  it("rotates the next tie and never lets a later timestamp jump the queue", () => {
    const junction = new Junction();
    const request = (player: 1 | 2 | 3 | 4, tick: number, id: string) =>
      junction.request({
        tick,
        microstep: 0,
        hitFraction: 0,
        player,
        ballId: id,
      });
    request(1, 0, "first");
    expect(junction.allocate()?.ballId).toBe("first");
    expect(junction.exit("first")).toBe(true);
    for (const player of [1, 2, 3, 4] as const)
      request(player, 1, `tie-${player}`);
    request(2, 2, "later");
    for (const id of ["tie-2", "tie-3", "tie-4", "tie-1", "later"]) {
      expect(junction.allocate()?.ballId).toBe(id);
      expect(junction.exit(id)).toBe(true);
    }
  });
  it("honors timestamp before rotating priority and serializes occupancy", () => {
    const junction = new Junction();
    junction.request({
      tick: 0,
      microstep: 0,
      hitFraction: 2,
      player: 1,
      ballId: "a",
    });
    junction.request({
      tick: 0,
      microstep: 0,
      hitFraction: 1,
      player: 3,
      ballId: "b",
    });
    expect(junction.allocate()?.ballId).toBe("b");
    expect(junction.allocate()).toBeNull();
    expect(junction.exit("a")).toBe(false);
    junction.exit("b");
    expect(junction.allocate()?.ballId).toBe("a");
  });
  it("rotates tie priority after an allocation", () => {
    const junction = new Junction();
    for (const player of [1, 2, 3, 4] as const)
      junction.request({
        tick: 0,
        microstep: 0,
        hitFraction: 1,
        player,
        ballId: String(player),
      });
    for (const id of ["1", "2", "3", "4"]) {
      expect(junction.allocate()?.ballId).toBe(id);
      junction.exit(id);
    }
  });
});
