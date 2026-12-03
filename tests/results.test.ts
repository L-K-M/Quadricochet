import { describe, expect, it } from "vitest";
import type { LedgerEntry, PlayerId } from "../src/core/scoring";
import { resultRows } from "../src/ui/results";

const players: PlayerId[] = [1, 2, 3, 4];

function entry(
  player: PlayerId,
  reason: LedgerEntry["reason"],
  points: number,
): LedgerEntry {
  return { eventId: `${player}-${reason}-${points}`, player, reason, points };
}

function rowsFor(history: LedgerEntry[]) {
  const score = (player: PlayerId) =>
    history
      .filter((item) => item.player === player)
      .reduce((sum, item) => sum + item.points, 0);
  return resultRows(players, score, history);
}

describe("results rows", () => {
  it("ranks highest first, shares ranks on ties and keeps seat order", () => {
    const rows = rowsFor([
      entry(3, "bank", 1000),
      entry(2, "target", 250),
      entry(4, "target", 250),
    ]);
    expect(rows.map((row) => [row.player, row.rank, row.winner])).toEqual([
      [3, 1, true],
      [2, 2, false],
      [4, 2, false],
      [1, 4, false],
    ]);
  });

  it("always shows drains and attacks but ramps only once scored", () => {
    const rows = rowsFor([
      entry(1, "drain", -1000),
      entry(2, "attack", 2000),
      entry(2, "ramp", 750),
    ]);
    const byPlayer = new Map(rows.map((row) => [row.player, row]));
    expect(byPlayer.get(1)!.tallies).toBe("drains 1 · attacks 0");
    expect(byPlayer.get(2)!.tallies).toBe("drains 0 · attacks 1 · ramps 1");
    expect(byPlayer.get(3)!.tallies).not.toMatch(/ramps|multiballs/);
  });

  it("counts only feature hits that happened", () => {
    const rows = rowsFor([
      entry(1, "pop", 100),
      entry(1, "pop", 100),
      entry(1, "target", 250),
    ]);
    const first = rows.find((row) => row.player === 1)!;
    expect(first.features).toBe("pop bumpers 2 · targets 1");
    expect(rows.find((row) => row.player === 2)!.features).toBe(
      "no feature hits",
    );
  });

  it("breaks the score into parts that sum to it", () => {
    const rows = rowsFor([
      entry(1, "pop", 100),
      entry(1, "ramp", 750),
      entry(1, "attack", 2000),
      entry(1, "drain", -1000),
    ]);
    const first = rows.find((row) => row.player === 1)!;
    expect(first.score).toBe(1850);
    expect(first.breakdown).toBe(
      "features +850 · attacks +2,000 · drains −1,000",
    );
  });
});
