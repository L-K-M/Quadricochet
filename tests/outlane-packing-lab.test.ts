import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { physicalOverlap } from "./helpers/physical-overlap";

beforeAll(async () => {
  await RAPIER.init();
});

it("keeps the lowered outlane solids clear of the playfield, guards and shooter hardware", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true, true, false, true);
  try {
    const hardware = [
      game.crownCollider,
      ...game.barriers,
      ...game.kickers.flatMap((kicker) =>
        kicker.collider ? [kicker.collider] : [],
      ),
      ...game.lanes.flatMap((lane) => lane.colliders),
      ...game.feeds.flatMap((feed) => [
        ...feed.fixed,
        feed.gate.collider,
        feed.pusher.collider,
      ]),
      ...game.serviceTrays.flatMap((tray) => [
        ...tray.fixed,
        tray.roof,
        tray.gate.collider,
        tray.entryGate.collider,
        tray.stop.collider,
        tray.pusher.collider,
      ]),
      ...game.serviceChutes.flatMap((chute) => [
        ...chute.fixed,
        ...chute.passage.tunnel,
      ]),
      ...game.serviceEnclosures.flatMap((enclosure) => enclosure.colliders),
      ...game.serviceOverflows.flatMap((pocket) => [
        ...pocket.fixed,
        pocket.roof,
        pocket.gate.collider,
      ]),
    ].filter((c) => c && c.isValid());
    expect(game.outlaneColliders).toHaveLength(40);
    const hits = game.outlaneColliders.flatMap((part, i) =>
      hardware.flatMap((other, j) =>
        physicalOverlap(part, other) ? [{ part: i, hardware: j }] : [],
      ),
    );
    expect(hits).toEqual([]);
    const sumpHits = game.sumps.flatMap((part, i) =>
      hardware.flatMap((other, j) =>
        physicalOverlap(part, other) ? [{ part: i, hardware: j }] : [],
      ),
    );
    expect(sumpHits).toEqual([]);
    // The outer wall and its upper continuation intentionally join the same
    // corner filler; no other outlane part may penetrate a filler.
    for (const [i, part] of game.outlaneColliders.entries())
      for (const [corner, filler] of game.cornerFillers.entries())
        if (physicalOverlap(part, filler.collider)) {
          expect([5, 8]).toContain(i % 10);
          expect(corner).toBe(Math.floor(i / 10));
        }
  } finally {
    game.dispose();
  }
}, 60000);

it("samples aligned feeder pusher strokes against the outlane and sump", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true, true, false, true);
  try {
    const obstacles = [...game.outlaneColliders, ...game.sumps];
    const zero = { x: 0, y: 0, z: 0 };
    const hits: object[] = [];
    for (const player of [1, 2, 3, 4] as const) {
      {
        const pusher = game.feeds[player - 1].pusher;
        const original = pusher.replayState().holding;
        for (let sample = 0; sample < 17; sample++) {
          const angle = (sample * Math.PI * 2) / 16;
          const radius = sample === 16 ? 0 : 0.01199;
          pusher.align({
            x: original.x + Math.cos(angle) * radius,
            y: original.y,
            z: original.z + Math.sin(angle) * radius,
          });
          const { parked, staged, driven } = pusher.replayState();
          const length = Math.hypot(driven.x - staged.x, driven.z - staged.z);
          for (const setback of [0, 0.0065]) {
            const stage = {
              x: staged.x - ((driven.x - staged.x) / length) * setback,
              y: staged.y,
              z: staged.z - ((driven.z - staged.z) / length) * setback,
            };
            for (const [start, end] of [
              [parked, stage],
              [stage, driven],
            ] as const) {
              const delta = {
                x: end.x - start.x,
                y: end.y - start.y,
                z: end.z - start.z,
              };
              for (const [part, obstacle] of obstacles.entries()) {
                if (
                  pusher.collider.shape.castShape(
                    start,
                    pusher.collider.rotation(),
                    delta,
                    obstacle.shape,
                    obstacle.translation(),
                    obstacle.rotation(),
                    zero,
                    0,
                    1,
                    true,
                  )
                )
                  hits.push({ player, sample, setback, part });
              }
            }
          }
        }
      }
    }
    expect(hits).toEqual([]);
  } finally {
    game.dispose();
  }
}, 60000);

it("bounds every permitted feeder alignment and setback away from the outlane and sump", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true, true, false, true);
  try {
    const zero = { x: 0, y: 0, z: 0 };
    const hits: object[] = [];
    for (const player of [1, 2, 3, 4] as const) {
      const pusher = game.feeds[player - 1].pusher;
      const { parked, staged, driven } = pusher.replayState();
      const half = pusher.collider.halfExtents()!;
      // In the pusher's local axes, the permitted 12 mm horizontal
      // alignment lies inside this square. The extra 6.5 mm in the forward
      // direction also bounds the adaptive staging setback.
      const envelope = new RAPIER.Cuboid(
        half.x + 0.0185,
        half.y,
        half.z + 0.012,
      );
      for (const [start, end] of [
        [parked, staged],
        [staged, driven],
      ] as const) {
        const delta = {
          x: end.x - start.x,
          y: end.y - start.y,
          z: end.z - start.z,
        };
        for (const [part, obstacle] of [
          ...game.outlaneColliders,
          ...game.sumps,
        ].entries()) {
          if (
            envelope.castShape(
              start,
              pusher.collider.rotation(),
              delta,
              obstacle.shape,
              obstacle.translation(),
              obstacle.rotation(),
              zero,
              0,
              1,
              true,
            )
          )
            hits.push({ player, part });
        }
      }
    }
    expect(hits).toEqual([]);
  } finally {
    game.dispose();
  }
}, 60000);

it("clears nominal feeder and service actuator strokes at all four corners", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true, true, false, true);
  try {
    for (const ball of game.getBallBodies())
      game.world.removeRigidBody(ball.body);
    const zero = { x: 0, y: 0, z: 0 };
    const hits: {
      player: number;
      moving: number;
      part: number;
      step: number;
    }[] = [];
    for (const player of [1, 2, 3, 4] as const) {
      const feed = game.feeds[player - 1],
        tray = game.serviceTrays[player - 1];
      const moving = [
        feed.gate.collider,
        feed.pusher.collider,
        tray.gate.collider,
        tray.entryGate.collider,
        tray.stop.collider,
        tray.pusher.collider,
      ];
      feed.gate.requestOpen(true);
      tray.gate.requestOpen(true);
      tray.entryGate.requestOpen(true);
      tray.stop.requestOpen(true);
      feed.pusher.stage();
      tray.pusher.stage();
      let feedDrove = false,
        trayDrove = false;
      for (let step = 0; step < 3000; step++) {
        if (!feedDrove && feed.pusher.phase === "staged") {
          feed.pusher.drive();
          feedDrove = true;
        }
        if (!trayDrove && tray.pusher.phase === "staged") {
          tray.pusher.drive();
          trayDrove = true;
        }
        const previous = moving.map((part) => part.translation());
        feed.gate.step(game.world.timestep, []);
        tray.gate.step(game.world.timestep, []);
        tray.entryGate.step(game.world.timestep, []);
        tray.stop.step(game.world.timestep, []);
        feed.pusher.step(game.world.timestep, []);
        tray.pusher.step(game.world.timestep, []);
        game.world.step();
        for (const [index, part] of moving.entries()) {
          const before = previous[index],
            after = part.translation(),
            delta = {
              x: after.x - before.x,
              y: after.y - before.y,
              z: after.z - before.z,
            };
          if (Math.hypot(delta.x, delta.y, delta.z) < 1e-10) continue;
          for (const [partIndex, outlane] of [
            ...game.outlaneColliders,
            ...game.sumps,
          ].entries()) {
            const hit = part.shape.castShape(
              before,
              part.rotation(),
              delta,
              outlane.shape,
              outlane.translation(),
              outlane.rotation(),
              zero,
              0,
              1,
              true,
            );
            if (hit)
              hits.push({ player, moving: index, part: partIndex, step });
          }
        }
        if (
          feedDrove &&
          trayDrove &&
          feed.pusher.phase === "parked" &&
          tray.pusher.phase === "parked"
        )
          break;
      }
      expect(feedDrove && trayDrove).toBe(true);
      expect(feed.pusher.phase).toBe("parked");
      expect(tray.pusher.phase).toBe("parked");
      for (const gate of [feed.gate, tray.gate, tray.entryGate, tray.stop])
        expect(gate.openness).toBeGreaterThan(0.999);
    }
    expect(hits).toEqual([]);
  } finally {
    game.dispose();
  }
}, 60000);
