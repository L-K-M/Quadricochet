import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import {
  buildRampApproach,
  rampApproachPoints,
} from "../src/physics/ramp-approach";
await RAPIER.init();
const layout = {
  startX: -0.462,
  startZ: -0.272,
  endX: -0.08,
  endZ: -0.54,
  endHeight: 0.22,
};
for (const player of [1, 2, 3, 4] as const) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const ramp = buildRampApproach(world, player, layout).collider;
    const [a, b] = rampApproachPoints(player, layout),
      start = new THREE.Vector3(a.x, a.y, a.z),
      direction = new THREE.Vector3(b.x, b.y, b.z).sub(start).normalize(),
      normal = new THREE.Vector3(0, 1, 0)
        .addScaledVector(direction, -direction.y)
        .normalize(),
      p = start
        .clone()
        .addScaledVector(direction, 0.03)
        .addScaledVector(normal, 0.014);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setLinvel(direction.x * 3, direction.y * 3, direction.z * 3)
        .setCcdEnabled(true),
    );
    const ball = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
      body,
    );
    ramp.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    ball.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    const events = new RAPIER.EventQueue(true);
    let peak = -Infinity,
      maxProgress = -Infinity,
      highProgress = -Infinity,
      firstHigh: object | null = null,
      contactFrames = 0,
      maxImpulse = 0,
      collisionStarts = 0;
    for (let i = 0; i < 240; i++) {
      world.step(events);
      events.drainCollisionEvents((a, b, started) => {
        if (
          started &&
          ((a === ramp.handle && b === ball.handle) ||
            (b === ramp.handle && a === ball.handle))
        )
          collisionStarts++;
      });
      world.contactPair(ramp, ball, (manifold) => {
        if (manifold.numSolverContacts()) contactFrames++;
        for (let j = 0; j < manifold.numContacts(); j++)
          maxImpulse = Math.max(maxImpulse, manifold.contactImpulse(j));
      });
      const v = body.translation(),
        progress = new THREE.Vector3(v.x, v.y, v.z).sub(start).dot(direction);
      peak = Math.max(peak, v.y);
      maxProgress = Math.max(maxProgress, progress);
      if (v.y > 0.22) {
        highProgress = Math.max(highProgress, progress);
        firstHigh ??= { step: i, position: v, velocity: body.linvel() };
      }
    }
    console.log(
      JSON.stringify({
        player,
        peak,
        maxProgress,
        highProgress,
        firstHigh,
        contactFrames,
        maxImpulse,
        collisionStarts,
        final: body.translation(),
      }),
    );
    events.free();
  } finally {
    world.free();
  }
}
