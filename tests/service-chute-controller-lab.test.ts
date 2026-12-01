import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { ServiceShieldPassageLab } from "../src/physics/service-shield-passage-lab";
import { ServiceChuteLab } from "../src/physics/service-chute-lab";
import { ServiceChuteEnclosureLab } from "../src/physics/service-chute-enclosure-lab";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { ServiceChuteControllerLab } from "../src/physics/service-chute-controller-lab";

beforeAll(async () => {
  await RAPIER.init();
});
it.each(
  ([1, 2, 3, 4] as const).flatMap((seat) =>
    [2, 4].flatMap((rate) =>
      [-0.005, 0, 0.005].map((offset) => [seat, rate, offset] as const),
    ),
  ),
)(
  "sequences and resets a physical chute handoff for seat %s, rate %s, offset %s",
  (seat, rate, offset) => {
    const game = new GameSimulation(null, 4, 144, 0, rate, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const tray = game.serviceTrays[seat - 1],
        passage = new ServiceShieldPassageLab(tray),
        chute = new ServiceChuteLab(passage),
        enclosure = new ServiceChuteEnclosureLab(chute);
      const pocket = new ServiceOverflowLab(tray, {
        u: 0.22,
        s: 0.36,
        h: 0.2235,
      });
      const frame = cornerFrame(seat),
        side = seat === 1 || seat === 3 ? 1 : -1;
      const ball = {
        id: "recovered",
        ...spawnSteelBall(
          game.world,
          cornerPoint(frame, 0.22, side * (0.36 + offset), 0.2235),
        ),
      };
      const originalBody = ball.body.handle,
        originalCollider = ball.collider.handle;
      for (let step = 0; step < 1200; step++) game.world.step();
      const controller = new ServiceChuteControllerLab(pocket, enclosure);
      controller.begin(ball, 0);
      const phases = new Set<string>();
      let lastTrace = "";
      let lastContact = false;
      const local = (p: { x: number; y: number; z: number }) => {
        const d = {
          x: p.x - frame.origin.x,
          y: p.y - frame.origin.y,
          z: p.z - frame.origin.z,
        };
        const dot = (v: typeof d) => d.x * v.x + d.y * v.y + d.z * v.z;
        return {
          u: dot(frame.inward),
          s: side * dot(frame.right),
          h: dot(frame.normal),
        };
      };
      for (
        let step = 0;
        step < 5000 * rate && controller.phase !== "done" && !controller.fault;
        step++
      ) {
        const before = local(ball.body.translation());
        controller.beforeStep(game.world.timestep, Math.floor(step / rate), [
          ball,
        ]);
        tray.lane.plunger.step();
        game.world.step();
        controller.afterStep();
        const after = local(ball.body.translation());
        if (process.env.CHUTE_TRACE && before.u >= 0.25 && after.u < 0.25)
          process.stderr.write(
            JSON.stringify({ step, crossing: { before, after } }) + "\n",
          );
        if (process.env.CHUTE_TRACE) {
          const state = controller.replayState();
          if (
            process.env.CHUTE_DETAIL &&
            step >= 930 &&
            step <= 1120 &&
            step % 10 === 0
          ) {
            const impulse = (part: RAPIER.Collider) => {
              let total = 0;
              game.world.contactPair(part, ball.collider, (manifold) => {
                for (let j = 0; j < manifold.numContacts(); j++)
                  total += manifold.contactImpulse(j);
              });
              return total;
            };
            process.stderr.write(
              JSON.stringify({
                step,
                local: after,
                velocity: ball.body.linvel(),
                pusher: local(tray.pusher.body.translation()),
                impulses: [
                  tray.gate.collider,
                  tray.entryGate.collider,
                  tray.pusher.collider,
                  chute.outerWall.collider,
                  ...chute.sideWalls.map((w) => w.collider),
                ].map(impulse),
              }) + "\n",
            );
          }
          if (state.service.contacted !== lastContact) {
            process.stderr.write(
              JSON.stringify({
                step,
                contact: state.service.contacted,
                local: after,
              }) + "\n",
            );
            lastContact = state.service.contacted;
          }
          const name = `${state.phase}/${state.service.phase}/${state.service.pusher.phase}`;
          if (name !== lastTrace) {
            process.stderr.write(
              JSON.stringify({
                step,
                name,
                ball: ball.body.translation(),
                local: local(ball.body.translation()),
                velocity: ball.body.linvel(),
                contacted: state.service.contacted,
                crossed: state.service.crossed,
              }) + "\n",
            );
            lastTrace = name;
          }
        }
        phases.add(controller.phase);
      }
      expect(
        controller.fault,
        JSON.stringify({
          phase: controller.phase,
          failedPhase: controller.replayState().failedPhase,
          servicePhase: controller.replayState().service.failedPhase,
        }),
      ).toBeNull();
      expect(controller.phase).toBe("done");
      for (const phase of [
        "driving",
        "retracting",
        "closing-overflow",
        "opening-chute",
        "serving",
        "resetting",
      ])
        expect(phases.has(phase), phase).toBe(true);
      expect(ball.body.isValid()).toBe(true);
      expect(ball.collider.isValid()).toBe(true);
      expect(ball.body.handle).toBe(originalBody);
      expect(ball.collider.handle).toBe(originalCollider);
      expect(tray.feed.reservationKind).toBeNull();
      expect(pocket.gate.openness).toBeLessThan(0.001);
      for (const wall of [chute.outerWall, ...chute.sideWalls])
        expect(wall.openness).toBeLessThan(0.001);
    } finally {
      game.dispose();
    }
  },
  30000,
);

it("holds the overflow closed while an unrelated ball occupies the landing tray", () => {
  const game = new GameSimulation(null, 4, 144, 0, 2, true);
  try {
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const tray = game.serviceTrays[0];
    const chute = new ServiceChuteLab(new ServiceShieldPassageLab(tray));
    const enclosure = new ServiceChuteEnclosureLab(chute);
    const pocket = new ServiceOverflowLab(tray, {
      u: 0.22,
      s: 0.36,
      h: 0.2235,
    });
    const target = {
      id: "target",
      ...spawnSteelBall(game.world, pocket.ballStart),
    };
    const blocker = {
      id: "blocker",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    for (let i = 0; i < 1200; i++) game.world.step();
    const controller = new ServiceChuteControllerLab(pocket, enclosure);
    controller.begin(target, 0);
    let impulse = 0;
    for (let step = 0; step < 1200; step++) {
      controller.beforeStep(game.world.timestep, Math.floor(step / 2), [
        target,
        blocker,
      ]);
      game.world.step();
      game.world.contactPair(target.collider, blocker.collider, (manifold) => {
        for (let i = 0; i < manifold.numContacts(); i++)
          impulse += manifold.contactImpulse(i);
      });
      controller.afterStep();
    }
    expect(impulse).toBe(0);
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("opening");
    expect(pocket.gate.openness).toBeLessThan(0.001);
  } finally {
    game.dispose();
  }
});

it("accepts an existing protected reservation only for the same physical ball", () => {
  const game = new GameSimulation(null, 4, 144, 0, 2, true);
  try {
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const tray = game.serviceTrays[0];
    const chute = new ServiceChuteLab(new ServiceShieldPassageLab(tray));
    const enclosure = new ServiceChuteEnclosureLab(chute);
    const pocket = new ServiceOverflowLab(tray, {
      u: 0.22,
      s: 0.36,
      h: 0.2235,
    });
    const target = {
      id: "target",
      ...spawnSteelBall(game.world, pocket.ballStart),
    };
    for (let i = 0; i < 1200; i++) game.world.step();
    pocket.reserve(target);
    const other = {
      id: "other",
      ...spawnSteelBall(game.world, pocket.ballStart),
    };
    const controller = new ServiceChuteControllerLab(pocket, enclosure);
    expect(() => controller.begin(other, 0)).toThrow(/reserved/);
    expect(tray.feed.reservationKind).toBeNull();
    expect(pocket.protects(target)).toBe(true);
    game.world.removeRigidBody(other.body);
    controller.begin(target, 0);
    expect(controller.phase).toBe("opening");
    expect(tray.feed.reservationKind).toBe("service");
  } finally {
    game.dispose();
  }
});

it("holds its reservation on a fault and retries only the same unmoved body", () => {
  const game = new GameSimulation(null, 4, 144, 0, 2, true);
  try {
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const tray = game.serviceTrays[0];
    const chute = new ServiceChuteLab(new ServiceShieldPassageLab(tray));
    const enclosure = new ServiceChuteEnclosureLab(chute);
    const pocket = new ServiceOverflowLab(tray, {
      u: 0.22,
      s: 0.36,
      h: 0.2235,
    });
    const target = {
      id: "target",
      ...spawnSteelBall(game.world, pocket.ballStart),
    };
    for (let i = 0; i < 1200; i++) game.world.step();
    const controller = new ServiceChuteControllerLab(pocket, enclosure);
    controller.begin(target, 0);
    controller.beforeStep(game.world.timestep, 0, []);
    expect(controller.phase).toBe("fault");
    expect(tray.feed.reservationKind).toBe("service");
    target.body.setLinvel({ x: NaN, y: 0, z: 0 }, true);
    expect(() => controller.retry(0)).toThrow(/Invalid chute retry/);
    target.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    const p = target.body.translation();
    target.body.setTranslation({ x: p.x + 0.001, y: p.y, z: p.z }, true);
    expect(() => controller.retry(0)).toThrow(/moved/);
    target.body.setTranslation(p, true);
    controller.retry(0);
    expect(controller.phase).toBe("opening");
    expect(controller.fault).toBeNull();
    expect(tray.feed.reservationKind).toBe("service");
    let step = 0;
    while (controller.phase === "opening" && step < 1000) {
      controller.beforeStep(game.world.timestep, Math.floor(step / 2), [
        target,
      ]);
      game.world.step();
      controller.afterStep();
      step++;
    }
    expect(controller.phase).toBe("driving");
    const tick = Math.floor(step / 2);
    controller.beforeStep(game.world.timestep, tick, []);
    expect(controller.phase).toBe("fault");
    controller.retry(tick);
    const position = pocket.pusher.position;
    for (let i = 0; i < 50 && !controller.fault; i++, step++) {
      controller.beforeStep(game.world.timestep, Math.floor(step / 2), [
        target,
      ]);
      game.world.step();
      controller.afterStep();
    }
    expect(pocket.pusher.position).toBeGreaterThan(position + 0.005);
  } finally {
    game.dispose();
  }
});

it("does not count repeated sideways motion as transfer progress", () => {
  const game = new GameSimulation(null, 4, 144, 0, 2, true);
  try {
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const tray = game.serviceTrays[0];
    const chute = new ServiceChuteLab(new ServiceShieldPassageLab(tray));
    const enclosure = new ServiceChuteEnclosureLab(chute);
    const pocket = new ServiceOverflowLab(tray, {
      u: 0.22,
      s: 0.36,
      h: 0.2235,
    });
    const target = {
      id: "target",
      ...spawnSteelBall(game.world, pocket.ballStart),
    };
    for (let i = 0; i < 1200; i++) game.world.step();
    const controller = new ServiceChuteControllerLab(pocket, enclosure);
    controller.begin(target, 0);
    let step = 0;
    while (controller.phase === "opening" && step < 1000) {
      controller.beforeStep(game.world.timestep, Math.floor(step / 2), [
        target,
      ]);
      game.world.step();
      controller.afterStep();
      step++;
    }
    expect(controller.phase).toBe("driving");
    const blocker = {
      id: "blocker",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    const fixed = target.body.translation();
    let observedSearch = false;
    for (; step < 9000 && !controller.fault; step++) {
      target.body.setTranslation(
        {
          x: fixed.x + (Math.floor(step / 2) % 2 ? 0.002 : -0.002),
          y: fixed.y,
          z: fixed.z,
        },
        true,
      );
      target.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      controller.beforeStep(game.world.timestep, Math.floor(step / 2), [
        target,
        blocker,
      ]);
      game.world.step();
      controller.afterStep();
      observedSearch ||= controller.searchRequested;
    }
    expect(observedSearch).toBe(true);
    expect(controller.fault).toBe("Chute transfer did not make progress");
    expect(tray.feed.reservationKind).toBe("service");
  } finally {
    game.dispose();
  }
});

it("synchronizes retry when outer validation fails before the nested service sees a tick", () => {
  const game = new GameSimulation(null, 4, 144, 0, 2, true);
  try {
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const tray = game.serviceTrays[0];
    const chute = new ServiceChuteLab(new ServiceShieldPassageLab(tray));
    const enclosure = new ServiceChuteEnclosureLab(chute);
    const pocket = new ServiceOverflowLab(tray, {
      u: 0.22,
      s: 0.36,
      h: 0.2235,
    });
    const target = {
      id: "target",
      ...spawnSteelBall(game.world, pocket.ballStart),
    };
    for (let i = 0; i < 1200; i++) game.world.step();
    const controller = new ServiceChuteControllerLab(pocket, enclosure);
    controller.begin(target, 0);
    let step = 0;
    while (controller.phase !== "serving" && !controller.fault && step < 4000) {
      controller.beforeStep(game.world.timestep, Math.floor(step / 2), [
        target,
      ]);
      tray.lane.plunger.step();
      game.world.step();
      controller.afterStep();
      step++;
    }
    expect(controller.phase).toBe("serving");
    const faultTick = controller.replayState().service.lastTick + 1;
    target.body.setLinvel({ x: Infinity, y: 0, z: 0 }, true);
    controller.beforeStep(game.world.timestep, faultTick, [target]);
    expect(controller.phase).toBe("fault");
    target.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    controller.retry(faultTick + 1);
    expect(controller.phase).toBe("serving");
    controller.beforeStep(game.world.timestep, faultTick + 2, [target]);
    tray.lane.plunger.step();
    game.world.step();
    controller.afterStep();
    expect(controller.fault).toBeNull();
  } finally {
    game.dispose();
  }
});

it.each(["driving", "serving"] as const)(
  "keeps the feeder leased until guarded clearance after removal in %s",
  (stopPhase) => {
    const game = new GameSimulation(null, 4, 144, 0, 2, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const tray = game.serviceTrays[0];
      const chute = new ServiceChuteLab(new ServiceShieldPassageLab(tray));
      const enclosure = new ServiceChuteEnclosureLab(chute);
      const pocket = new ServiceOverflowLab(tray, {
        u: 0.22,
        s: 0.36,
        h: 0.2235,
      });
      const target = {
        id: "target",
        ...spawnSteelBall(game.world, pocket.ballStart),
      };
      for (let i = 0; i < 1200; i++) game.world.step();
      const controller = new ServiceChuteControllerLab(pocket, enclosure);
      controller.begin(target, 0);
      let step = 0;
      while (
        !controller.fault &&
        step < 4000 &&
        !(
          controller.phase === stopPhase &&
          (stopPhase !== "driving" || pocket.pusher.position > 0.01)
        )
      ) {
        controller.beforeStep(game.world.timestep, Math.floor(step / 2), [
          target,
        ]);
        tray.lane.plunger.step();
        game.world.step();
        controller.afterStep();
        step++;
      }
      expect(controller.phase).toBe(stopPhase);
      controller.beforeStep(game.world.timestep, Math.floor(step / 2), []);
      expect(controller.phase).toBe("fault");
      expect(() => controller.clearAfterRemoval(Math.floor(step / 2))).toThrow(
        /not been removed/,
      );
      let heldTick = controller.replayState().lastTick;
      for (let i = 0; i < 5; i++) {
        heldTick++;
        controller.holdFaultTick(heldTick);
        game.world.step();
        game.world.step();
      }
      step = heldTick * 2;
      game.world.removeRigidBody(target.body);
      controller.clearAfterRemoval(Math.floor(step / 2));
      expect(tray.feed.reservationKind).toBe("service");
      if (stopPhase === "serving") step += 2;
      if (stopPhase === "driving") {
        const blocker = {
          id: "blocker",
          ...spawnSteelBall(game.world, tray.ballStart),
        };
        const stopped = pocket.pusher.position;
        for (let i = 0; i < 100; i++, step++) {
          controller.beforeStep(game.world.timestep, Math.floor(step / 2), [
            blocker,
          ]);
          game.world.step();
          controller.afterStep();
        }
        expect(pocket.pusher.position).toBeCloseTo(stopped, 5);
        expect(tray.feed.reservationKind).toBe("service");
        game.world.removeRigidBody(blocker.body);
      }
      for (
        ;
        step < 8000 && controller.phase !== "aborted" && !controller.fault;
        step++
      ) {
        controller.beforeStep(game.world.timestep, Math.floor(step / 2), []);
        tray.lane.plunger.step();
        game.world.step();
        controller.afterStep();
      }
      expect(controller.fault).toBeNull();
      expect(controller.phase).toBe("aborted");
      expect(tray.feed.reservationKind).toBeNull();
      expect(Math.abs(pocket.pusher.position)).toBeLessThan(0.001);
      expect(pocket.gate.openness).toBeLessThan(0.001);
      for (const wall of [chute.outerWall, ...chute.sideWalls])
        expect(wall.openness).toBeLessThan(0.001);
    } finally {
      game.dispose();
    }
  },
);
