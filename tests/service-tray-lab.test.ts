import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceTrayLab } from "../src/physics/service-tray-lab";
import { ShooterFeedControllerLab } from "../src/physics/shooter-feed-controller-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { ServicePusherLab } from "../src/physics/service-pusher-lab";
import { physicalOverlap } from "./helpers/physical-overlap";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([480, 960])(
  "approaches a distant service target quickly but slows before contact at %s Hz",
  (hz) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / hz;
    try {
      const pusher = new ServicePusherLab(
        world,
        new THREE.Vector3(0, 0.1, 0),
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(0, 1, 0),
      );
      pusher.stage();
      for (let i = 0; i < hz && pusher.phase !== "staged"; i++) {
        pusher.step(world.timestep, []);
        world.step();
      }
      expect(pusher.phase).toBe("staged");
      pusher.drive();
      const sweepAt = (distance: number) => {
        const p = pusher.body.translation();
        const point = { x: p.x + distance, y: p.y, z: p.z };
        return { from: point, to: point, radius: 0.0135 };
      };
      let before = pusher.forwardPosition;
      const distant = sweepAt(0.05);
      expect(pusher.step(world.timestep, [distant], distant)).toBe(false);
      world.step();
      expect(pusher.forwardPosition - before).toBeCloseTo(0.4 / hz, 6);
      before = pusher.forwardPosition;
      const near = sweepAt(0.03);
      expect(pusher.step(world.timestep, [near], near)).toBe(false);
      world.step();
      expect(pusher.forwardPosition - before).toBeCloseTo(0.2 / hz, 6);
      before = pusher.forwardPosition;
      const target = sweepAt(0.05);
      const blocker = sweepAt(0.07);
      expect(pusher.step(world.timestep, [target, blocker], target)).toBe(true);
      world.step();
      expect(pusher.forwardPosition).toBeCloseTo(before, 7);
      const approaching = sweepAt(0.05);
      approaching.to = { ...approaching.to, x: approaching.to.x - 0.04 };
      expect(pusher.step(world.timestep, [approaching], approaching)).toBe(
        true,
      );
      world.step();
      expect(pusher.forwardPosition).toBeCloseTo(before, 7);
    } finally {
      world.free();
    }
  },
);

it("rejects malformed traffic even behind a blocking service sweep", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const pusher = new ServicePusherLab(
      world,
      new THREE.Vector3(0, 0.1, 0),
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 1, 0),
    );
    pusher.stage();
    const position = pusher.body.translation();
    pusher.step(world.timestep, []);
    const blocking = {
      from: { x: -0.027, y: 0.14, z: 0 },
      to: { x: -0.027, y: 0.14, z: 0 },
      radius: 0.0135,
    };
    const invalid = { ...blocking, radius: NaN };
    expect(() => pusher.step(world.timestep, [blocking, invalid])).toThrow(
      "Invalid ball sweep",
    );
    world.step();
    expect(pusher.body.translation()).toEqual(position);
    pusher.step(world.timestep, []);
    world.step();
    expect(pusher.body.translation()).not.toEqual(position);
  } finally {
    world.free();
  }
});

it("distinguishes a clear service striker from an overlapping cuboid", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      3,
      game.feeds[2],
      game.lanes[2],
    );
    for (const ball of game.getBallBodies())
      game.world.removeRigidBody(ball.body);
    const frame = cornerFrame(3);
    const stripPosition = cornerPoint(frame, 0.27275, 0.35, 0.010275);
    const strip = game.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.0005, 0.000275, 0.024)
        .setTranslation(stripPosition.x, stripPosition.y, stripPosition.z)
        .setRotation(tray.fixed[3].rotation()),
    );
    for (const gate of [tray.gate, tray.entryGate, tray.stop])
      gate.requestOpen(true);
    tray.pusher.stage();
    let drove = false;
    for (let step = 0; step <= 800; step++) {
      for (const gate of [tray.gate, tray.entryGate, tray.stop])
        gate.step(game.world.timestep, []);
      if (!drove && tray.pusher.phase === "staged") {
        tray.pusher.drive();
        drove = true;
      }
      tray.pusher.step(game.world.timestep, []);
      game.world.step();
    }
    expect(drove).toBe(true);
    expect(physicalOverlap(tray.pusher.collider, strip)).toBe(false);
    expect(physicalOverlap(strip, tray.pusher.collider)).toBe(false);
    strip.setTranslation({
      x: stripPosition.x + frame.normal.x * 0.006,
      y: stripPosition.y + frame.normal.y * 0.006,
      z: stripPosition.z + frame.normal.z * 0.006,
    });
    expect(physicalOverlap(tray.pusher.collider, strip)).toBe(true);
    expect(physicalOverlap(strip, tray.pusher.collider)).toBe(true);
  } finally {
    game.dispose();
  }
});

it.each([480, 960])(
  "holds a service striker for an unrelated ball at %s Hz",
  (hz) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / hz;
    try {
      const pusher = new ServicePusherLab(
        world,
        new THREE.Vector3(0, 0.1, 0),
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(0, 1, 0),
      );
      const obstruction = {
        from: { x: -0.027, y: 0.14, z: 0 },
        to: { x: -0.027, y: 0.14, z: 0 },
        radius: 0.0135,
      };
      pusher.stage();
      const parked = pusher.body.translation();
      for (let i = 0; i < 50; i++) {
        expect(pusher.step(world.timestep, [obstruction])).toBe(true);
        world.step();
      }
      expect(pusher.body.translation()).toEqual(parked);
      for (let i = 0; i < hz && pusher.phase !== "staged"; i++) {
        pusher.step(world.timestep, []);
        world.step();
      }
      expect(pusher.phase).toBe("staged");
      pusher.drive();
      const position = pusher.body.translation();
      const overlap = {
        from: { x: position.x + 0.005, y: position.y, z: position.z },
        to: { x: position.x + 0.005, y: position.y, z: position.z },
        radius: 0.0135,
      };
      expect(pusher.step(world.timestep, [overlap], overlap)).toBe(true);
      world.step();
      expect(pusher.body.translation()).toEqual(position);
      const crossing = {
        from: { x: 0.04, y: 0.1, z: 0.05 },
        to: { x: 0.04, y: 0.1, z: -0.05 },
        radius: 0.0135,
      };
      const staged = pusher.body.translation();
      for (let i = 0; i < 50; i++) {
        expect(pusher.step(world.timestep, [crossing])).toBe(true);
        world.step();
      }
      expect(pusher.body.translation()).toEqual(staged);
      expect(pusher.phase).toBe("driving");
    } finally {
      world.free();
    }
  },
);

it("samples each staged service sphere's visibility from the overhead camera", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const trays = ([1, 2, 3, 4] as const).map(
      (player) =>
        new ServiceTrayLab(
          game.world,
          player,
          game.feeds[player - 1],
          game.lanes[player - 1],
        ),
    );
    const blocked: object[] = [];
    for (const [seat, tray] of trays.entries())
      for (const radius of [0, 0.005, 0.01, 0.013])
        for (let i = 0; i < (radius ? 32 : 1); i++) {
          const angle = (i * Math.PI * 2) / 32;
          const dx = radius * Math.cos(angle),
            dz = radius * Math.sin(angle);
          const top = tray.ballStart.y + Math.sqrt(0.0135 ** 2 - radius ** 2);
          const ray = new RAPIER.Ray(
            { x: tray.ballStart.x + dx, y: 1, z: tray.ballStart.z + dz },
            { x: 0, y: -1, z: 0 },
          );
          game.world.forEachCollider((collider) => {
            if (collider.isSensor() || collider.parent()?.isDynamic()) return;
            // The service roof is a transparent physical cover.
            if (trays.some((tray) => tray.roof.handle === collider.handle))
              return;
            const p = collider.translation(),
              half = collider.halfExtents();
            // The cabinet glass is physically solid but rendered transparent.
            if (
              half &&
              Math.abs(p.y - 0.455) < 0.001 &&
              Math.abs(half.x - 1.2) < 0.001 &&
              Math.abs(half.z - 0.675) < 0.001
            )
              return;
            const hit = collider.castRay(ray, 1 - top, true);
            if (hit >= 0 && hit < 1 - top - 1e-5)
              blocked.push({
                seat: seat + 1,
                radius,
                index: i,
                position: collider.translation(),
              });
          });
        }
    expect(blocked).toEqual([]);
  } finally {
    game.dispose();
  }
});

it("rejects foreign and duplicate service tray installation without damaging the feeder", () => {
  const first = new GameSimulation(null, 4, 144);
  const second = new GameSimulation(null, 4, 144);
  try {
    const original = first.feeds[0].fixed[1];
    expect(
      () => new ServiceTrayLab(first.world, 1, first.feeds[0], second.lanes[0]),
    ).toThrow("mismatch");
    expect(original.isValid()).toBe(true);
    const tray = new ServiceTrayLab(
      first.world,
      1,
      first.feeds[0],
      first.lanes[0],
    );
    expect(tray.fixed[0].isValid()).toBe(true);
    expect(
      () => new ServiceTrayLab(first.world, 1, first.feeds[0], first.lanes[0]),
    ).toThrow("already installed");
    expect(tray.fixed[0].isValid()).toBe(true);
    expect(first.feeds[0].fixed[1]).toBe(tray.fixed[0]);
  } finally {
    first.dispose();
    second.dispose();
  }
});

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [0.0235, 0.08, 0.15, 0.25].flatMap((height) =>
      [2, 6, 12].map((speed) => [player, height, speed] as const),
    ),
  ),
)(
  "keeps a %s corner closed service entrance clear at height %s and speed %s",
  (player, height, speed) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const tray = new ServiceTrayLab(
        game.world,
        player,
        game.feeds[player - 1],
        game.lanes[player - 1],
      );
      for (const ball of game.getBallBodies())
        game.world.removeRigidBody(ball.body);
      tray.gate.requestOpen(true);
      for (let i = 0; i < 200; i++) {
        tray.gate.step(game.world.timestep, []);
        game.world.step();
      }
      expect(tray.gate.openness).toBeGreaterThan(0.999);
      const frame = cornerFrame(player),
        side = player === 1 || player === 3 ? 1 : -1;
      const ball = spawnSteelBall(
        game.world,
        cornerPoint(frame, 0.34, side * 0.365, height),
      );
      ball.body.setLinvel(
        {
          x: -speed * frame.inward.x,
          y: -speed * frame.inward.y,
          z: -speed * frame.inward.z,
        },
        true,
      );
      let entered = false;
      for (let i = 0; i < 700; i++) {
        game.world.step();
        const p = ball.body.translation(),
          d = {
            x: p.x - frame.origin.x,
            y: p.y - frame.origin.y,
            z: p.z - frame.origin.z,
          };
        const u =
          d.x * frame.inward.x + d.y * frame.inward.y + d.z * frame.inward.z;
        const s =
          side *
          (d.x * frame.right.x + d.y * frame.right.y + d.z * frame.right.z);
        const h =
          d.x * frame.normal.x + d.y * frame.normal.y + d.z * frame.normal.z;
        if (u > 0.16 && u < 0.235 && s > 0.33 && s < 0.4 && h > 0 && h < 0.34)
          entered = true;
      }
      expect(entered).toBe(false);
    } finally {
      game.dispose();
    }
  },
  30000,
);

it("checks all four candidate service trays against one another", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const trays = ([1, 2, 3, 4] as const).map(
      (player) =>
        new ServiceTrayLab(
          game.world,
          player,
          game.feeds[player - 1],
          game.lanes[player - 1],
        ),
    );
    const parts = trays.map((tray, i) => [
      ...tray.fixed,
      tray.gate.collider,
      tray.entryGate.collider,
      tray.stop.collider,
      tray.pusher.collider,
      game.lanes[i].floorColliders[0],
    ]);
    const overlaps: object[] = [];
    for (let i = 0; i < parts.length; i++)
      for (let j = 0; j < i; j++)
        for (const [aIndex, a] of parts[i].entries())
          for (const [bIndex, b] of parts[j].entries()) {
            if (physicalOverlap(a, b)) overlaps.push({ i, j, aIndex, bIndex });
          }
    expect(overlaps).toEqual([]);
  } finally {
    game.dispose();
  }
});

it("checks simultaneous strokes of all four service candidates", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const trays = ([1, 2, 3, 4] as const).map(
      (player) =>
        new ServiceTrayLab(
          game.world,
          player,
          game.feeds[player - 1],
          game.lanes[player - 1],
        ),
    );
    for (const ball of game.getBallBodies())
      game.world.removeRigidBody(ball.body);
    const moving = trays.flatMap((tray) => [
      tray.gate.collider,
      tray.entryGate.collider,
      tray.stop.collider,
      tray.pusher.collider,
    ]);
    const others: RAPIER.Collider[] = [];
    game.world.forEachCollider((c) => {
      if (!moving.some((part) => part.handle === c.handle) && !c.isSensor())
        others.push(c);
    });
    for (const tray of trays) {
      tray.gate.requestOpen(true);
      tray.entryGate.requestOpen(true);
      tray.stop.requestOpen(true);
      tray.pusher.stage();
    }
    const drove = new Set<number>();
    const collisions = new Map<string, object>();
    for (let step = 0; step < 2500; step++) {
      for (const [index, tray] of trays.entries()) {
        tray.gate.step(game.world.timestep, []);
        tray.entryGate.step(game.world.timestep, []);
        tray.stop.step(game.world.timestep, []);
        if (!drove.has(index) && tray.pusher.phase === "staged") {
          tray.pusher.drive();
          drove.add(index);
        }
        tray.pusher.step(game.world.timestep, []);
      }
      game.world.step();
      if (step % 8 === 0)
        for (const [index, part] of moving.entries())
          for (const other of [
            ...others,
            ...moving.filter((_, i) => i !== index),
          ]) {
            if (physicalOverlap(part, other)) {
              const key = `${index}:${other.handle}`;
              if (!collisions.has(key))
                collisions.set(key, {
                  index,
                  step,
                  other: other.translation(),
                });
            }
          }
      if (
        drove.size === 4 &&
        trays.every((tray) => tray.pusher.phase === "parked")
      )
        break;
    }
    expect(drove.size).toBe(4);
    expect(trays.every((tray) => tray.pusher.phase === "parked")).toBe(true);
    expect([...collisions.values()]).toEqual([]);
  } finally {
    game.dispose();
  }
}, 30000);

it("physically transfers four service balls into four separate shooters", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const trays = ([1, 2, 3, 4] as const).map(
      (player) =>
        new ServiceTrayLab(
          game.world,
          player,
          game.feeds[player - 1],
          game.lanes[player - 1],
        ),
    );
    for (const ball of game.getBallBodies())
      game.world.removeRigidBody(ball.body);
    const balls = trays.map((tray, i) => ({
      id: `service-${i + 1}`,
      ...spawnSteelBall(game.world, tray.ballStart),
    }));
    const moving = trays.flatMap((tray) => [
      tray.gate.collider,
      tray.entryGate.collider,
      tray.stop.collider,
      tray.pusher.collider,
    ]);
    const solids: RAPIER.Collider[] = [];
    game.world.forEachCollider((c) => {
      if (!c.isSensor() && !c.parent()?.isDynamic()) solids.push(c);
    });
    const contacts = new Map<string, object>();
    const sweep = (body: RAPIER.RigidBody) => {
      const from = body.translation(),
        v = body.linvel(),
        dt = game.world.timestep;
      return {
        from,
        to: {
          x: from.x + v.x * dt,
          y: from.y + v.y * dt,
          z: from.z + v.z * dt,
        },
        radius: 0.0135,
      };
    };
    for (let i = 0; i < 200; i++) game.world.step();
    for (const tray of trays) tray.pusher.stage();
    const drove = new Set<number>();
    for (let step = 0; step < 5000; step++) {
      const sweeps = balls.map(({ body }) => sweep(body));
      for (const [index, tray] of trays.entries()) {
        if (!drove.has(index) && tray.pusher.phase === "staged")
          tray.entryGate.requestOpen(true);
        tray.entryGate.step(game.world.timestep, sweeps);
        if (
          !drove.has(index) &&
          tray.pusher.phase === "staged" &&
          tray.entryGate.openness > 0.999
        ) {
          tray.gate.requestOpen(true);
          tray.pusher.drive();
          drove.add(index);
        }
        tray.gate.step(game.world.timestep, sweeps);
        tray.pusher.step(game.world.timestep, sweeps, sweeps[index]);
      }
      game.world.step();
      for (const [index, part] of moving.entries())
        for (const other of solids) {
          if (part.handle === other.handle) continue;
          if (physicalOverlap(part, other)) {
            const key = `${index}:${other.handle}`;
            if (!contacts.has(key))
              contacts.set(key, {
                index,
                step,
                other: other.translation(),
              });
          }
        }
      if (
        drove.size === 4 &&
        trays.every((tray) => tray.pusher.phase === "parked")
      )
        break;
    }
    expect(drove.size).toBe(4);
    expect(trays.every((tray) => tray.pusher.phase === "parked")).toBe(true);
    expect([...contacts.values()]).toEqual([]);
    for (const [i, ball] of balls.entries()) {
      const p = ball.body.translation(),
        target = game.feeds[i].ballStart;
      expect(
        Math.hypot(p.x - target.x, p.y - target.y, p.z - target.z),
      ).toBeLessThan(0.006);
      trays[i].entryGate.requestOpen(false);
      trays[i].stop.requestOpen(true);
    }
    for (let i = 0; i < 300; i++) {
      const sweeps = balls.map(({ body }) => sweep(body));
      for (const tray of trays) {
        tray.entryGate.step(game.world.timestep, sweeps);
        tray.stop.step(game.world.timestep, sweeps);
      }
      game.world.step();
    }
    expect(
      trays.every(
        (tray) => tray.entryGate.openness < 0.001 && tray.stop.openness > 0.999,
      ),
    ).toBe(true);
    const controllers = ([1, 2, 3, 4] as const).map(
      (player) =>
        new ShooterFeedControllerLab(
          game.feeds[player - 1],
          player,
          game.lanes[player - 1].plunger.body.collider(0),
        ),
    );
    controllers.forEach((controller, i) => controller.begin(balls[i], 0));
    for (
      let step = 0;
      step < 5000 &&
      controllers.some((controller) => controller.phase !== "done");
      step++
    ) {
      controllers.forEach((controller) =>
        controller.beforeStep(
          game.world.timestep,
          Math.floor(step / game.microsteps),
          balls,
        ),
      );
      for (const lane of game.lanes) lane.plunger.step();
      game.world.step();
      controllers.forEach((controller) => controller.afterStep(game.world));
      if (controllers.some((controller) => controller.fault)) break;
    }
    expect(controllers.map((controller) => controller.fault)).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(controllers.every((controller) => controller.phase === "done")).toBe(
      true,
    );
    expect(balls.every(({ body }) => body.isValid())).toBe(true);
  } finally {
    game.dispose();
  }
}, 30000);

it.each([1, 2, 3, 4] as const)(
  "checks moving service hardware at corner %s against nearby parts",
  (player) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const tray = new ServiceTrayLab(
        game.world,
        player,
        game.feeds[player - 1],
        game.lanes[player - 1],
      );
      for (const ball of game.getBallBodies())
        game.world.removeRigidBody(ball.body);
      const moving = [
        tray.gate.collider,
        tray.entryGate.collider,
        tray.stop.collider,
        tray.pusher.collider,
      ];
      const others: RAPIER.Collider[] = [];
      game.world.forEachCollider((c) => {
        if (!moving.some((part) => part.handle === c.handle) && !c.isSensor())
          others.push(c);
      });
      tray.gate.requestOpen(true);
      tray.entryGate.requestOpen(true);
      tray.stop.requestOpen(true);
      tray.pusher.stage();
      let drove = false;
      const collisions = new Map<string, object>();
      for (let i = 0; i < 2500; i++) {
        tray.gate.step(game.world.timestep, []);
        tray.entryGate.step(game.world.timestep, []);
        tray.stop.step(game.world.timestep, []);
        if (!drove && tray.pusher.phase === "staged") {
          tray.pusher.drive();
          drove = true;
        }
        tray.pusher.step(game.world.timestep, []);
        game.world.step();
        if (i % 8 === 0)
          for (const [index, part] of moving.entries())
            for (const other of [
              ...others,
              ...moving.filter((_, j) => j !== index),
            ]) {
              if (physicalOverlap(part, other)) {
                const key = `${index}:${other.handle}`;
                if (!collisions.has(key))
                  collisions.set(key, {
                    index,
                    step: i,
                    other: other.translation(),
                    type: other.shape.type,
                  });
              }
            }
        if (drove && tray.pusher.phase === "parked") break;
      }
      expect(drove).toBe(true);
      expect(tray.pusher.phase).toBe("parked");
      expect([...collisions.values()]).toEqual([]);
    } finally {
      game.dispose();
    }
  },
  30000,
);

it.each([1, 2, 3, 4] as const)(
  "checks inside service tray %s against the machine",
  (player) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const existing: RAPIER.Collider[] = [];
      game.world.forEachCollider((c) => {
        if (!c.parent()?.isDynamic()) existing.push(c);
      });
      const tray = new ServiceTrayLab(
        game.world,
        player,
        game.feeds[player - 1],
        game.lanes[player - 1],
      );
      const parts = [
        ...tray.fixed,
        tray.gate.collider,
        tray.entryGate.collider,
        tray.stop.collider,
        tray.pusher.collider,
      ];
      const collisions: object[] = [];
      parts.forEach((own, index) => {
        for (const other of existing) {
          if (!other.isValid()) continue;
          // The split wall and inner guide join the existing outer rail;
          // these fixed joints close gaps rather than moving through it.
          if (
            (index === 0 || index === 4) &&
            other.handle === game.lanes[player - 1].outerRailSegments[1].handle
          )
            continue;
          // Rapier's distance query can report penetration for thin, separated
          // cuboids; use the same separating-axis check as the moving fixtures.
          if (physicalOverlap(own, other))
            collisions.push({
              index,
              depth: own.contactCollider(other, 0)?.distance,
              other: other.translation(),
              type: other.shape.type,
            });
        }
      });
      expect(collisions).toEqual([]);
    } finally {
      game.dispose();
    }
  },
);

it.each([1, 2, 3, 4] as const)(
  "tries an inside-cabinet service transfer at corner %s",
  (player) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const world = game.world;
      const tray = new ServiceTrayLab(
        world,
        player,
        game.feeds[player - 1],
        game.lanes[player - 1],
      );
      const ball = spawnSteelBall(world, tray.ballStart);
      const opening = game
        .getBallBodies()
        .find((entry) => entry.id === `base-${player}`)!.body;
      const others = game
        .getBallBodies()
        .filter((entry) => entry.body !== opening)
        .map((entry) => entry.body);
      world.removeRigidBody(opening);
      const sweep = (body: RAPIER.RigidBody) => {
        const from = body.translation(),
          v = body.linvel(),
          dt = world.timestep;
        return {
          from,
          to: {
            x: from.x + v.x * dt,
            y: from.y + v.y * dt,
            z: from.z + v.z * dt,
          },
          radius: 0.0135,
        };
      };
      for (let i = 0; i < 200; i++) {
        tray.gate.step(world.timestep, [ball.body, ...others].map(sweep));
        world.step();
      }
      tray.pusher.stage();
      let drove = false,
        contacted = false;
      for (let i = 0; i < 9000; i++) {
        const sweeps = [ball.body, ...others].map(sweep);
        if (!drove && tray.pusher.phase === "staged")
          tray.entryGate.requestOpen(true);
        tray.entryGate.step(world.timestep, sweeps);
        if (
          !drove &&
          tray.pusher.phase === "staged" &&
          tray.entryGate.openness > 0.999
        ) {
          tray.gate.requestOpen(true);
          tray.pusher.drive();
          drove = true;
        }
        tray.gate.step(world.timestep, sweeps);
        tray.pusher.step(world.timestep, sweeps, sweeps[0]);
        world.step();
        if (
          process.env.SERVICE_TRACE &&
          player === 1 &&
          i % 100 === 0 &&
          i < 1800
        ) {
          const p = ball.body.translation(),
            f = cornerFrame(player);
          const d = {
            x: p.x - f.origin.x,
            y: p.y - f.origin.y,
            z: p.z - f.origin.z,
          };
          process.stderr.write(
            JSON.stringify({
              i,
              u: d.x * f.inward.x + d.y * f.inward.y + d.z * f.inward.z,
              s: d.x * f.right.x + d.y * f.right.y + d.z * f.right.z,
              h: d.x * f.normal.x + d.y * f.normal.y + d.z * f.normal.z,
              phase: tray.pusher.phase,
              gate: tray.gate.openness,
            }) + "\n",
          );
        }
        world.contactPair(tray.pusher.collider, ball.collider, (m) => {
          for (let j = 0; j < m.numContacts(); j++)
            if (m.contactImpulse(j) > 0) contacted = true;
        });
        if (drove && tray.pusher.phase === "parked") break;
      }
      const p = ball.body.translation(),
        target = game.feeds[player - 1].ballStart;
      if (process.env.SERVICE_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            p,
            target,
            velocity: ball.body.linvel(),
            phase: tray.pusher.phase,
            contacted,
            pusher: tray.pusher.body.translation(),
            gate: tray.gate.openness,
          }) + "\n",
        );
      expect(drove).toBe(true);
      expect(contacted).toBe(true);
      expect(tray.pusher.phase).toBe("parked");
      expect(
        Math.hypot(p.x - target.x, p.y - target.y, p.z - target.z),
      ).toBeLessThan(0.006);
      expect(Math.hypot(...Object.values(ball.body.linvel()))).toBeLessThan(
        0.05,
      );
      tray.stop.requestOpen(true);
      for (let i = 0; i < 240; i++) {
        tray.stop.step(world.timestep, [ball.body, ...others].map(sweep));
        world.step();
        const contact = tray.stop.collider.contactCollider(
          game.lanes[player - 1].floorColliders[0],
          0,
        );
        expect(contact === null || contact.distance >= -0.0001).toBe(true);
      }
      expect(tray.stop.openness).toBeGreaterThan(0.999);
      const feed = game.feeds[player - 1],
        lane = game.lanes[player - 1];
      const controller = new ShooterFeedControllerLab(
        feed,
        player,
        lane.plunger.body.collider(0),
      );
      const all = [
        { id: "service", ...ball },
        ...others.map((body, i) => ({
          id: `other-${i}`,
          body,
          collider: body.collider(0),
        })),
      ];
      controller.begin(all[0], 0);
      for (
        let i = 0;
        i < 4000 && controller.phase !== "done" && !controller.fault;
        i++
      ) {
        controller.beforeStep(
          world.timestep,
          Math.floor(i / game.microsteps),
          all,
        );
        lane.plunger.step();
        world.step();
        controller.afterStep(world);
      }
      expect(controller.fault).toBeNull();
      expect(controller.phase).toBe("done");
      expect(ball.body.isValid()).toBe(true);
      lane.flap.requestOpen(true);
      for (let i = 0; i < 150; i++) {
        lane.flap.step(world.timestep, [ball.body, ...others].map(sweep));
        world.step();
      }
      lane.plunger.release();
      let crossed = false;
      const frame = cornerFrame(player);
      for (let i = 0; i < 1920 && !crossed; i++) {
        lane.plunger.step();
        lane.flap.step(world.timestep, [ball.body, ...others].map(sweep));
        world.step();
        const p = ball.body.translation(),
          d = {
            x: p.x - frame.origin.x,
            y: p.y - frame.origin.y,
            z: p.z - frame.origin.z,
          };
        crossed =
          d.x * frame.inward.x + d.y * frame.inward.y + d.z * frame.inward.z >=
          0.46;
      }
      expect(crossed).toBe(true);
    } finally {
      game.dispose();
    }
  },
  30000,
);
