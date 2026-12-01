import { expect, it } from "vitest";
import { FlipperMotion } from "../src/physics/flipper";
import { Spinner } from "../src/mechanisms/spinner";
import { TargetBank } from "../src/mechanisms/targets";
import { Diverter } from "../src/mechanisms/diverter";
import { BallSearchWatch } from "../src/core/ball-search";
import { CradleWatch } from "../src/core/cradle";

it("captures mechanism progress that changes future outputs", () => {
  const flipper = new FlipperMotion(4);
  flipper.setPressed(true);
  flipper.step();
  expect(flipper.replayState()).toMatchObject({ steps: 1, microsteps: 4 });
  const spinner = new Spinner(960);
  spinner.contact([{ ballId: "base-1", controller: 2, impulse: 0.1 }]);
  spinner.step(0.1, 1);
  expect(spinner.replayState()).toMatchObject({
    driver: 2,
    sourceBall: "base-1",
    direction: 1,
    progress: 0.1,
  });
  const bank = new TargetBank();
  bank.knock(0, 1);
  const bankState = bank.replayState();
  expect(bankState.states[0]).toBe("dropping");
  bankState.states[0] = "up";
  expect(bank.state(0)).toBe("dropping");
  const diverter = new Diverter();
  diverter.toggle();
  diverter.step(5, false);
  expect(diverter.replayState()).toMatchObject({
    actual: "return",
    movingTo: "crossfire",
    remaining: 24,
    lastTick: 5,
  });
});

it("captures and detaches ball search and cradle history", () => {
  const search = new BallSearchWatch();
  search.sample({ x: 0, y: 0, z: 0 }, 0, false, false);
  search.sample({ x: 0.01, y: 0, z: 0 }, 0, false, false);
  const state = search.replayState();
  expect(state.samples).toHaveLength(2);
  expect(state.distance).toBeCloseTo(0.01);
  state.samples[0].distance = 99;
  state.previous!.x = 99;
  expect(search.replayState().previous?.x).toBe(0.01);
  expect(search.replayState().samples[0].distance).toBe(0);
  const cradle = new CradleWatch();
  cradle.sample({ x: 1, y: 2, z: 3 }, 0, "flipper");
  const held = cradle.replayState();
  held.anchor!.x = 0;
  expect(cradle.replayState()).toEqual({
    anchor: { x: 1, y: 2, z: 3 },
    feature: "flipper",
    ticks: 1,
  });
});
