import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import {
  buildRampApproach,
  rampApproachPoints,
} from "../src/physics/ramp-approach";
import { crownGradient, crownHeight } from "../src/table/crown";

await RAPIER.init();
for (const speed of [2, 3, 4, 5]) {
  for (const offset of [
    -0.04, -0.03, -0.02, -0.01, 0, 0.01, 0.02, 0.03, 0.04,
  ]) {
    const game = new GameSimulation(1),
      world = game.world;
    try {
      const ramp = buildRampApproach(world, 1);
      if (process.env.SPINNER_MASS)
        game.spinners[0].collider.setMass(Number(process.env.SPINNER_MASS));
      if (process.env.NO_BUMPERS)
        for (const bumper of game.bumpers)
          world.removeCollider(bumper.collider, true);
      if (process.env.NO_SPINNER) world.removeRigidBody(game.spinners[0].body);
      const points = rampApproachPoints(1),
        start = new THREE.Vector3(points[0].x, points[0].y, points[0].z);
      const direction = new THREE.Vector3(
        points[1].x - start.x,
        0,
        points[1].z - start.z,
      ).normalize();
      const side = new THREE.Vector3(-direction.z, 0, direction.x);
      const x = start.x - direction.x * 0.12 + side.x * offset,
        z = start.z - direction.z * 0.12 + side.z * offset;
      const slope = crownGradient(x, z),
        h = crownHeight(x, z);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(x, h + 0.0135, z)
          .setLinvel(
            direction.x * speed,
            (slope.x * direction.x + slope.z * direction.z) * speed,
            direction.z * speed,
          )
          .setCcdEnabled(true),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
        body,
      );
      const trace = !!process.env.TRACE_RAMP && speed === 4 && offset === 0;
      const queue = trace ? new RAPIER.EventQueue(true) : null;
      if (trace) collider.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
      let spinner = false,
        crest = false;
      for (let step = 0; step < 300; step++) {
        world.step(queue ?? undefined);
        if (queue)
          queue.drainCollisionEvents((a, b, started) => {
            const handle = a === collider.handle ? b : a;
            const other = world.getCollider(handle);
            console.error(
              JSON.stringify({
                step,
                started,
                handle,
                shape: other?.shapeType(),
                position: other?.translation(),
              }),
            );
          });
        if (
          process.env.TRACE_RAMP &&
          speed === 4 &&
          offset === 0 &&
          step < 80
        ) {
          console.error(
            JSON.stringify({
              step,
              position: body.translation(),
              velocity: body.linvel(),
            }),
          );
          const candidates = [
            ["ramp", ramp.collider] as const,
            ["spinner", game.spinners[0].collider] as const,
            ...game.bumpers.map((b) => [b.id, b.collider] as const),
            ...game.slings.map((s) => [s.id, s.collider] as const),
            ...game.flippers.flatMap((f) =>
              f.physics.colliders.map((c) => [f.id, c] as const),
            ),
            ...game.lanes.flatMap((lane, i) =>
              lane.colliders.map((c) => [`lane-${i}`, c] as const),
            ),
            ...game.barriers.map((c, i) => [`barrier-${i}`, c] as const),
            ...game.banks.flatMap((bank) =>
              bank.targets.map(
                (target) => [target.id, target.collider] as const,
              ),
            ),
          ];
          for (const [id, surface] of candidates)
            world.contactPair(surface, collider, (manifold) => {
              let impulse = 0;
              for (let i = 0; i < manifold.numContacts(); i++)
                impulse += manifold.contactImpulse(i);
              if (impulse > 0.001)
                console.error(
                  JSON.stringify({
                    step,
                    id,
                    impulse,
                    pos: body.translation(),
                    vel: body.linvel(),
                  }),
                );
            });
        }
        if (!process.env.NO_SPINNER)
          spinner ||= game.spinners[0]
            .contacts(world, [{ id: "scan", collider }])
            .some((c) => c.impulse > 0.001);
        const p = body.translation(),
          relative = new THREE.Vector3(p.x - start.x, 0, p.z - start.z);
        if (
          relative.dot(direction) > 0.34 &&
          Math.abs(relative.dot(side)) < 0.02 &&
          p.y > 0.21 &&
          p.y < 0.26
        )
          crest = true;
      }
      console.log(JSON.stringify({ speed, offset, spinner, crest }));
      queue?.free();
    } finally {
      game.dispose();
    }
  }
}
