import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { KinematicFlipper } from "../src/physics/kinematic-flipper";
import { cornerFrame } from "../src/table/corners";

/** Isolated stationary-pose CCD impacts. Moving flippers need separate proof. */
async function main(): Promise<void> {
  await RAPIER.init();
  const seed = 144;
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  let shots = 0,
    escaped = 0,
    missedResponse = 0,
    deepest = 0;
  for (const player of [1, 2, 3, 4] as const)
    for (const side of ["left", "right"] as const)
      for (const upper of [false, true]) {
        const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
        world.timestep = 1 / 480;
        try {
          const flipper = new KinematicFlipper(
            world,
            cornerFrame(player),
            side,
            upper,
          );
          const body = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setCcdEnabled(true)
              .setCanSleep(false),
          );
          const ballCollider = world.createCollider(
            RAPIER.ColliderDesc.ball(0.0135)
              .setMass(0.08)
              .setRestitution(0.2)
              .setFriction(0.1),
            body,
          );
          for (const raised of [false, true]) {
            flipper.setPressed(raised);
            for (let i = 0; i < 50; i++) {
              flipper.advance();
              world.step();
            }
            world.step();
            const center = new THREE.Vector3().copy(flipper.body.translation()),
              rotation = new THREE.Quaternion().copy(flipper.body.rotation()),
              inverse = rotation.clone().invert(),
              length = upper ? 0.07 : 0.085;
            for (let sample = 0; sample < 313; sample++) {
              const speed = 0.5 + random() * 11.5,
                angle = (random() * 2 - 1) * (Math.PI / 3),
                normalSpeed = speed * Math.cos(angle),
                alongSpeed = speed * Math.sin(angle),
                impactX = (random() * 2 - 1) * (length / 2 - 0.006),
                height = (random() * 2 - 1) * 0.008,
                travel = 0.08 - 0.026;
              const initial = new THREE.Vector3(
                impactX - (alongSpeed * travel) / normalSpeed,
                height,
                0.08,
              )
                .applyQuaternion(rotation)
                .add(center);
              const velocity = new THREE.Vector3(
                alongSpeed,
                0,
                -normalSpeed,
              ).applyQuaternion(rotation);
              body.setTranslation(initial, true);
              body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
              body.setLinvel(velocity, true);
              body.setAngvel({ x: 0, y: 0, z: 0 }, true);
              let passed = false,
                responded = false,
                contacted = false;
              const steps = Math.ceil((travel / normalSpeed) * 480) + 30;
              for (let step = 0; step < steps; step++) {
                world.step();
                const position = new THREE.Vector3()
                  .copy(body.translation())
                  .sub(center)
                  .applyQuaternion(inverse);
                const v = new THREE.Vector3()
                  .copy(body.linvel())
                  .applyQuaternion(inverse);
                for (const collider of flipper.colliders)
                  world.contactPair(collider, ballCollider, (manifold) => {
                    for (let i = 0; i < manifold.numContacts(); i++)
                      if (manifold.contactImpulse(i) > 1e-5) contacted = true;
                  });
                if (
                  ![position.x, position.y, position.z, v.x, v.y, v.z].every(
                    Number.isFinite,
                  )
                )
                  throw new Error(`Non-finite flipper shot ${shots}`);
                deepest = Math.max(deepest, 0.026 - position.z);
                if (
                  position.z < -0.026 &&
                  Math.abs(position.x) <= length / 2 + 0.0135 &&
                  Math.abs(position.y) <= 0.0235
                )
                  passed = true;
                if (
                  contacted &&
                  v.z > -normalSpeed + Math.max(0.02, 0.05 * normalSpeed)
                ) {
                  responded = true;
                }
                if (responded && v.z > 0.01) break;
              }
              shots++;
              if (passed) escaped++;
              if (!responded) {
                missedResponse++;
                if (process.env.FLIPPER_TRACE)
                  console.error(
                    JSON.stringify({
                      shot: shots,
                      player,
                      side,
                      upper,
                      raised,
                      speed,
                      angle,
                      impactX,
                      height,
                      position: new THREE.Vector3()
                        .copy(body.translation())
                        .sub(center)
                        .applyQuaternion(inverse),
                      velocity: new THREE.Vector3()
                        .copy(body.linvel())
                        .applyQuaternion(inverse),
                    }),
                  );
              }
            }
          }
        } finally {
          world.free();
        }
      }
  console.log(
    JSON.stringify({
      kind: "stationary-flipper-impact",
      seed,
      shots,
      escaped,
      missedResponse,
      deepestPenetrationM: Math.max(0, deepest),
    }),
  );
  if (escaped || missedResponse) process.exitCode = 1;
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
