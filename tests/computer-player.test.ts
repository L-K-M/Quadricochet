import { describe, expect, it } from "vitest";
import {
  ComputerLevel,
  ComputerPlayer,
  type FlipperView,
  type SeatView,
} from "../src/ai/computer-player";

const LEFT: FlipperView = {
  side: "left",
  pivotX: 0,
  pivotZ: 0,
  tipX: 0.085,
  tipZ: 0,
};
const RIGHT: FlipperView = {
  side: "right",
  pivotX: 0.3,
  pivotZ: 0,
  tipX: 0.215,
  tipZ: 0,
};

function view(tick: number, overrides: Partial<SeatView> = {}): SeatView {
  return {
    tick,
    balls: [],
    flippers: [LEFT, RIGHT],
    shooterReady: false,
    ...overrides,
  };
}

/** Runs ticks with a ball parked on the left flipper; returns presses. */
function leftPresses(player: ComputerPlayer, ticks: number): number[] {
  const pressed: number[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    const actions = player.decide(
      view(tick, { balls: [{ x: 0.05, z: 0.02, vx: 0, vz: 0 }] }),
    );
    if (actions.left) pressed.push(tick);
    expect(actions.right).toBe(false);
  }
  return pressed;
}

describe("computer player", () => {
  it("does nothing without a ball or a loaded shooter", () => {
    const player = new ComputerPlayer(1, ComputerLevel.Hard, 1);
    for (let tick = 0; tick < 500; tick++)
      expect(player.decide(view(tick))).toEqual({
        left: false,
        right: false,
        launch: false,
      });
  });

  it("swings the near side after its reaction time, then releases", () => {
    const hard = leftPresses(new ComputerPlayer(1, ComputerLevel.Hard, 1), 240);
    const easy = leftPresses(new ComputerPlayer(1, ComputerLevel.Easy, 2), 240);
    expect(hard.length).toBeGreaterThan(0);
    expect(hard[0]).toBeLessThan(easy[0] ?? Infinity);
    // A swing is held briefly and released, not held forever.
    expect(hard.length).toBeLessThan(240);
  });

  it("anticipates a fast ball before it reaches the flipper", () => {
    const player = new ComputerPlayer(1, ComputerLevel.Hard, 3);
    let firstPress = -1;
    for (let tick = 0; tick < 60 && firstPress < 0; tick++) {
      const z = 0.3 - (2 * tick) / 240;
      if (
        player.decide(view(tick, { balls: [{ x: 0.04, z, vx: 0, vz: -2 }] }))
          .left
      )
        firstPress = tick;
    }
    expect(firstPress).toBeGreaterThan(0);
  });

  it("is reproducible for the same seed", () => {
    const a = leftPresses(new ComputerPlayer(2, ComputerLevel.Normal, 9), 600);
    const b = leftPresses(new ComputerPlayer(2, ComputerLevel.Normal, 9), 600);
    expect(a).toEqual(b);
  });

  it("pulls and releases the plunger once per loaded ball", () => {
    const player = new ComputerPlayer(1, ComputerLevel.Normal, 4);
    let released = -1,
      started = -1;
    for (let tick = 0; tick < 600; tick++) {
      const actions = player.decide(view(tick, { shooterReady: released < 0 }));
      if (actions.launch && started < 0) started = tick;
      if (!actions.launch && started >= 0 && released < 0) released = tick;
    }
    expect(started).toBeGreaterThan(0);
    // Held between about 0.35 and 0.95 s, then let go.
    expect(released - started).toBeGreaterThanOrEqual(84);
    expect(released - started).toBeLessThanOrEqual(228);
  });

  it("forgets held buttons on reset", () => {
    const player = new ComputerPlayer(1, ComputerLevel.Hard, 1);
    leftPresses(player, 20);
    player.reset();
    expect(player.decide(view(1000)).left).toBe(false);
  });
});
