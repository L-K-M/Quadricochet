import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import {
  buildRampApproach,
  rampApproachPoints,
} from "../src/physics/ramp-approach";
import { crownGradient, crownHeight } from "../src/table/crown";

beforeAll(async () => {
  await RAPIER.init();
});
const layout = {
  startX: -0.462,
  startZ: -0.272,
  endX: -0.08,
  endZ: -0.54,
  endHeight: 0.215,
};
it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [3, 8].map((speed) => [player, speed] as const),
  ),
)(
  "routes a %s corner shot at %s m/s through its spinner to the crest without junction intersections",
  (player, speed) => {
    const game = new GameSimulation(player);
    try {
      const world = game.world;
      new CrossoverLab(world, { continuousInlets: true });
      const existing: RAPIER.Collider[] = [];
      world.forEachCollider((c) => existing.push(c));
      const ramp = buildRampApproach(world, player, layout).collider;
      const intersections = existing.filter(
        (c) =>
          c.handle !== game.crownCollider.handle &&
          c.handle !== game.spinners[player - 1].collider.handle &&
          ramp.intersectsShape(c.shape, c.translation(), c.rotation()),
      );
      expect(
        intersections.map((c) => ({ at: c.translation(), handle: c.handle })),
      ).toEqual([]);
      const [entry, crest] = rampApproachPoints(1, layout),
        direction = new THREE.Vector3(
          crest.x - entry.x,
          0,
          crest.z - entry.z,
        ).normalize(),
        side = new THREE.Vector3(-direction.z, 0, direction.x);
      const sx = player === 1 || player === 4 ? 1 : -1,
        sz = player <= 2 ? 1 : -1;
      const x = (entry.x - direction.x * 0.12 - side.x * 0.04) * sx,
        z = (entry.z - direction.z * 0.12 - side.z * 0.04) * sz,
        dx = direction.x * sx,
        dz = direction.z * sz,
        gradient = crownGradient(x, z);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(x, crownHeight(x, z) + 0.0135, z)
          .setLinvel(
            dx * speed,
            (gradient.x * dx + gradient.z * dz) * speed,
            dz * speed,
          )
          .setCcdEnabled(true),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
        body,
      );
      let hit = false,
        reached = false,
        rampContact = false,
        exited = false,
        furthest = -Infinity,
        closest: object | null = null,
        exitVelocity: object | null = null;
      const fullLength = Math.hypot(crest.x - entry.x, crest.z - entry.z);
      for (let i = 0; i < 480 * game.microsteps; i++) {
        const before = body.linvel();
        world.step();
        const after = body.linvel();
        const response = Math.hypot(
          after.x - before.x,
          after.y - before.y + 9.81 * world.timestep,
          after.z - before.z,
        );
        const forward = ramp.contactCollider(collider, 0.0003);
        const reverse = collider.contactCollider(ramp, 0.0003);
        if (
          hit &&
          !reached &&
          response > 0.001 &&
          forward &&
          reverse &&
          forward.distance <= 0.0003 &&
          reverse.distance <= 0.0003 &&
          forward.distance >= -0.001 &&
          reverse.distance >= -0.001
        ) {
          let otherContact = false;
          world.forEachCollider((other) => {
            if (
              other.handle === ramp.handle ||
              other.handle === collider.handle ||
              other.isSensor() ||
              !other.isEnabled()
            )
              return;
            const contact = other.contactCollider(collider, 0.0003);
            if (contact && contact.distance <= 0.0003) otherContact = true;
          });
          if (!otherContact) rampContact = true;
        }
        hit ||= game.spinners[player - 1]
          .contacts(world, [{ id: "candidate", collider }])
          .some((c) => c.impulse > 0.001);
        const p = body.translation(),
          relative = new THREE.Vector3(
            p.x * sx - entry.x,
            0,
            p.z * sz - entry.z,
          );
        reached ||=
          relative.dot(direction) > 0.34 &&
          Math.abs(relative.dot(side)) < 0.02 &&
          p.y > 0.21 &&
          p.y < 0.26;
        const crossing =
          relative.dot(direction) >= fullLength &&
          Math.abs(relative.dot(side)) < 0.02 &&
          p.y >= crest.y &&
          p.y < crest.y + 0.06;
        if (!exited && crossing) exitVelocity = body.linvel();
        exited ||= crossing;
        const progress = relative.dot(direction);
        if (progress > furthest) {
          furthest = progress;
          closest = {
            progress,
            lateral: relative.dot(side),
            y: p.y,
            velocity: body.linvel(),
          };
        }
      }
      expect(hit, "spinner contact").toBe(true);
      expect(rampContact, "positive ramp contact before crest").toBe(true);
      expect(reached, "crest passage").toBe(true);
      if (!exited && process.env.RAMP_TRACE)
        process.stderr.write(
          JSON.stringify({ player, speed, fullLength, closest }) + "\n",
        );
      if (process.env.RAMP_TRACE && exited)
        process.stderr.write(
          JSON.stringify({ player, speed, exitVelocity }) + "\n",
        );
      expect(exited, "physical approach exit").toBe(true);
    } finally {
      game.dispose();
    }
  },
);
