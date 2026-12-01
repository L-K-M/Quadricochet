import { describe, expect, it } from "vitest";
import { MatchClock, openingOrder } from "../src/core/match";
import { MATCH_TICKS } from "../src/core/clock";

describe("match clock", () => {
  it("runs the exact half-open match interval and staggered opening", () => {
    const match = new MatchClock(false, 1);
    const openings: string[] = [];
    let last = -1;
    match.start();
    for (let i = 0; i < MATCH_TICKS; i++)
      match.step((tick, player) => {
        last = tick;
        if (player) openings.push(`${tick}:${player}`);
      });
    const order = openingOrder(0, 1);
    expect(openings).toEqual(order.map((player, i) => `${i * 29}:${player}`));
    expect(new Set(order).size).toBe(4);
    expect(last).toBe(MATCH_TICKS - 1);
    expect(match.phase).toBe("results");
    expect(
      match.step(() => {
        throw new Error("ran after result");
      }),
    ).toBe(false);
  });
  it("freezes on pause and practice has no automatic end", () => {
    const match = new MatchClock(true);
    match.start();
    match.pause();
    expect(match.step(() => {})).toBe(false);
    expect(match.tick).toBe(0);
    match.resume();
    for (let i = 0; i <= MATCH_TICKS; i++) match.step(() => {});
    expect(match.phase).toBe("running");
  });
  it("shows a pause raised during the last tick before entering results", () => {
    const match = new MatchClock(false);
    match.start();
    for (let i = 0; i < MATCH_TICKS - 1; i++) match.step(() => {});
    match.step(() => match.pause());
    expect(match.tick).toBe(MATCH_TICKS);
    expect(match.phase).toBe("paused");
    expect(match.step(() => {})).toBe(false);
    match.resume();
    expect(match.phase).toBe("results");
    expect(match.tick).toBe(MATCH_TICKS);
  });
  it("finalizes results instead of abandoning after the last completed tick", () => {
    let completed = 0;
    const match = new MatchClock(false, 0, 0, () => completed++);
    match.start();
    for (let i = 0; i < MATCH_TICKS - 1; i++) match.step(() => {});
    match.step(() => match.pause());
    expect(match.tick).toBe(MATCH_TICKS);
    expect(match.abandon()).toBeNull();
    expect(match.phase).toBe("results");
    expect(completed).toBe(1);
  });
  it("does not consume a tick aborted before physics by a recovery pause", () => {
    const match = new MatchClock(false);
    match.start();
    expect(
      match.step(() => {
        match.pause();
        return false;
      }),
    ).toBe(false);
    expect(match.tick).toBe(0);
    match.resume();
    expect(match.step(() => {})).toBe(true);
    expect(match.tick).toBe(1);
  });
  it("records an abandoned competitive match without completing or resuming it", () => {
    let completed = 0;
    const match = new MatchClock(false, 0, 0, () => completed++);
    match.start();
    match.step(() => {});
    match.pause();
    expect(match.abandon()).toEqual({
      outcome: "abandoned",
      tick: 1,
      winners: [],
    });
    expect(match.phase).toBe("abandoned");
    expect(
      match.step(() => {
        throw new Error("abandoned match advanced");
      }),
    ).toBe(false);
    expect(match.abandon()).toBeNull();
    expect(() => match.resume()).toThrow();
    expect(completed).toBe(0);
  });
});
