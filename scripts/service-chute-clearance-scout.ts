import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { ServiceChuteEnclosureLab } from "../src/physics/service-chute-enclosure-lab";
import { ServiceChuteLab } from "../src/physics/service-chute-lab";
import { ServiceShieldPassageLab } from "../src/physics/service-shield-passage-lab";
import { cornerFrame } from "../src/table/corners";

// Diagnostic: open tray roofs and static chute walls are not safe for live play.
await RAPIER.init();
const game = new GameSimulation(null, 4, 144, 0, 4, true);
try {
  for (const old of game.getBallBodies()) game.world.removeRigidBody(old.body);
  const baseline: RAPIER.Collider[] = [];
  game.world.forEachCollider((part) => baseline.push(part));
  const groups = game.serviceTrays.map((tray) => {
    const passage = new ServiceShieldPassageLab(tray);
    const chute = new ServiceChuteLab(passage);
    const pocket = new ServiceOverflowLab(tray, {
      u: 0.22,
      s: 0.36,
      h: 0.2235,
    });
    const enclosure = process.argv.includes("--enclosure")
      ? new ServiceChuteEnclosureLab(chute)
      : null;
    const parts = [
      ...chute.fixed,
      ...(enclosure?.colliders ?? []),
      chute.outerWall.collider,
      ...chute.sideWalls.map((wall) => wall.collider),
    ];
    return { parts, passage, pocket, chute };
  });
  const hits: object[] = [];
  for (const [i, group] of groups.entries())
    for (const [j, part] of group.parts.entries()) {
      const others = [
        ...baseline.map((collider, index) => ({
          collider,
          label: `baseline:${index}`,
        })),
        ...groups.flatMap((g, k) => [
          ...g.parts.map((collider, n) => ({
            collider,
            label: `chute:${k}:${n}`,
          })),
          ...[
            g.passage.lower,
            g.passage.upper,
            ...g.passage.tunnel,
            ...g.pocket.fixed,
            g.pocket.gate.collider,
            g.pocket.pusher.collider,
          ].map((collider, n) => ({ collider, label: `assembly:${k}:${n}` })),
        ]),
      ];
      for (const { collider: other, label } of others) {
        if (
          part === other ||
          !other.isValid() ||
          other.isSensor() ||
          !part.intersectsShape(
            other.shape,
            other.translation(),
            other.rotation(),
          )
        )
          continue;
        const distance = part.contactCollider(other, 0.001)?.distance;
        if (distance !== undefined && distance < -0.00001)
          hits.push({
            seat: i + 1,
            part: j,
            other: label,
            distance,
            location: other.translation(),
            matching: game.serviceTrays.flatMap((tray, seat) =>
              [
                ["gate", tray.gate.collider],
                ["entryGate", tray.entryGate.collider],
                ["stop", tray.stop.collider],
                ["pusher", tray.pusher.collider],
              ]
                .filter(([, collider]) => collider === other)
                .map(([name]) => `${seat + 1}:${name}`),
            ),
          });
      }
    }
  const moving = game.serviceTrays.flatMap((tray, seat) => [
    ...[tray.gate, tray.entryGate, tray.stop, tray.feed.gate].map(
      (gate, index) => ({
        name: `${seat + 1}:gate:${index}`,
        collider: gate.collider,
      }),
    ),
    { name: `${seat + 1}:pusher`, collider: tray.pusher.collider },
    { name: `${seat + 1}:feed-pusher`, collider: tray.feed.pusher.collider },
  ]);
  for (const group of groups)
    for (const wall of [group.chute.outerWall, ...group.chute.sideWalls])
      wall.requestOpen(true);
  const openingHits = new Map<string, object>();
  for (let step = 0; step < 200; step++) {
    for (const group of groups)
      for (const wall of [group.chute.outerWall, ...group.chute.sideWalls])
        wall.step(game.world.timestep, []);
    game.world.step();
    if (step % 2) continue;
    for (const [seat, group] of groups.entries()) {
      for (const gate of [group.chute.outerWall, ...group.chute.sideWalls]) {
        const wall = gate.collider;
        const obstacles = [
          ...baseline.map((collider, i) => ({
            collider,
            name: `baseline:${i}`,
          })),
          ...groups.flatMap((peer, i) =>
            [
              ...peer.parts,
              peer.passage.lower,
              peer.passage.upper,
              ...peer.passage.tunnel,
              ...peer.pocket.fixed,
              peer.pocket.gate.collider,
              peer.pocket.pusher.collider,
            ].map((collider, j) => ({ collider, name: `group:${i}:${j}` })),
          ),
        ];
        for (const { collider, name } of obstacles) {
          if (
            wall === collider ||
            !collider.isValid() ||
            collider.isSensor() ||
            !wall.intersectsShape(
              collider.shape,
              collider.translation(),
              collider.rotation(),
            )
          )
            continue;
          const distance = wall.contactCollider(collider, 0.001)?.distance;
          if (distance !== undefined && distance < -0.00001) {
            const key = `${seat + 1}:${name}`;
            const previous = openingHits.get(key) as
              { distance: number } | undefined;
            if (!previous || distance < previous.distance)
              openingHits.set(key, { key, step, distance });
          }
        }
      }
    }
  }
  for (const tray of game.serviceTrays) {
    for (const gate of [tray.gate, tray.entryGate, tray.stop, tray.feed.gate])
      gate.requestOpen(true);
    tray.pusher.stage();
    tray.feed.pusher.stage();
  }
  const movingHits = new Map<string, object>();
  for (let step = 0; step < 1200; step++) {
    for (const tray of game.serviceTrays) {
      for (const gate of [tray.gate, tray.entryGate, tray.stop, tray.feed.gate])
        gate.step(game.world.timestep, []);
      if (tray.pusher.phase === "staged") tray.pusher.drive();
      tray.pusher.step(game.world.timestep, []);
      if (tray.feed.pusher.phase === "staged") tray.feed.pusher.drive();
      tray.feed.pusher.step(game.world.timestep, []);
    }
    game.world.step();
    if (step % 2) continue;
    for (const [seat, group] of groups.entries())
      for (const [index, part] of group.parts.entries())
        for (const actuator of moving) {
          if (
            !part.intersectsShape(
              actuator.collider.shape,
              actuator.collider.translation(),
              actuator.collider.rotation(),
            )
          )
            continue;
          const distance = part.contactCollider(
            actuator.collider,
            0.001,
          )?.distance;
          if (distance !== undefined && distance < -0.00001) {
            const key = `${seat + 1}:${index}:${actuator.name}`;
            const previous = movingHits.get(key) as
              { distance: number } | undefined;
            if (!previous || distance < previous.distance)
              movingHits.set(
                key,
                (() => {
                  const frame = cornerFrame(game.serviceTrays[seat].player);
                  const side = seat === 0 || seat === 2 ? 1 : -1;
                  const p = actuator.collider.translation();
                  const delta = {
                    x: p.x - frame.origin.x,
                    y: p.y - frame.origin.y,
                    z: p.z - frame.origin.z,
                  };
                  const dot = (v: typeof delta) =>
                    delta.x * v.x + delta.y * v.y + delta.z * v.z;
                  return {
                    key,
                    step,
                    distance,
                    position: actuator.collider.translation(),
                    localPosition: {
                      u: dot(frame.inward),
                      s: side * dot(frame.right),
                      h: dot(frame.normal),
                    },
                    phase: game.serviceTrays[seat].pusher.phase,
                  };
                })(),
              );
          }
        }
  }
  process.stdout.write(
    JSON.stringify(
      {
        staticHits: hits,
        openingHits: [...openingHits.values()],
        movingHits: [...movingHits.values()],
        wallOpenness: groups.map(({ chute }) =>
          [chute.outerWall, ...chute.sideWalls].map((wall) => wall.openness),
        ),
        actuatorPhases: game.serviceTrays.map((tray) => ({
          service: tray.pusher.phase,
          feed: tray.feed.pusher.phase,
          gates: [tray.gate, tray.entryGate, tray.stop, tray.feed.gate].map(
            (gate) => gate.openness,
          ),
        })),
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  game.dispose();
}
