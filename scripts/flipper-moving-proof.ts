import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { KinematicFlipper } from "../src/physics/kinematic-flipper";
import { RAISE_TIME_S, RETURN_TIME_S } from "../src/physics/flipper";
import { cornerFrame } from "../src/table/corners";

/** Seeded isolated moving-flipper impacts; it does not cover multiball. */
async function main(): Promise<void> {
  await RAPIER.init();
  const seed = 145;
  const microsteps = Number(process.env.FLIPPER_MICROSTEPS ?? 4);
  if (![2, 4, 8].includes(microsteps)) throw new Error("Invalid microsteps");
  const scale = microsteps / 2;
  // Stroke lengths in 480 Hz steps, from the calibrated pose curve.
  const raiseSteps = Math.ceil(RAISE_TIME_S * 480),
    returnSteps = Math.ceil(RETURN_TIME_S * 480);
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  let shots = 0,
    contacted = 0,
    crossedEnvelope = 0;
  for (const player of [1, 2, 3, 4] as const)
    for (const side of ["left", "right"] as const)
      for (const upper of [false, true]) {
        const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
        world.timestep = 1 / (240 * microsteps);
        try {
          const flipper = new KinematicFlipper(
            world,
            cornerFrame(player),
            side,
            upper,
            microsteps,
          );
          const body = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setCcdEnabled(true)
              .setCanSleep(false),
          );
          const ball = world.createCollider(
            RAPIER.ColliderDesc.ball(0.0135)
              .setMass(0.08)
              .setRestitution(0.2)
              .setFriction(0.1),
            body,
          );
          const length = upper ? 0.07 : 0.085;
          for (let sample = 0; sample < 1100; sample++) {
            body.setTranslation({ x: 0, y: 10, z: 0 }, true);
            body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            flipper.setPressed(false);
            for (let i = 0; i < (returnSteps + 1) * scale; i++) {
              flipper.advance();
              world.step();
            }
            const rising = random() < 0.5;
            if (!rising) {
              flipper.setPressed(true);
              for (let i = 0; i < raiseSteps * scale; i++) {
                flipper.advance();
                world.step();
              }
            }
            flipper.setPressed(rising);
            const phase = Math.floor(
              random() * (rising ? raiseSteps - 1 : returnSteps) * scale,
            );
            for (let i = 0; i < phase; i++) {
              flipper.advance();
              world.step();
            }
            const center = new THREE.Vector3().copy(flipper.body.translation()),
              rotation = new THREE.Quaternion().copy(flipper.body.rotation()),
              speed = 0.5 + random() * 11.5,
              angle = (random() * 2 - 1) * (Math.PI / 3),
              normalSpeed = speed * Math.cos(angle),
              alongSpeed = speed * Math.sin(angle),
              impactX = (random() * 2 - 1) * (length / 2 - 0.006),
              height = (random() * 2 - 1) * 0.008,
              travel = 0.05 - 0.026;
            const initial = new THREE.Vector3(
              impactX - (alongSpeed * travel) / normalSpeed,
              height,
              0.05,
            )
              .applyQuaternion(rotation)
              .add(center);
            const velocity = new THREE.Vector3(
              alongSpeed,
              0,
              -normalSpeed,
            ).applyQuaternion(rotation);
            body.setTranslation(initial, true);
            body.setLinvel(velocity, true);
            body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            let hit = false,
              enteredFront =
                Math.abs(impactX - (alongSpeed * travel) / normalSpeed) <
                  length / 2 - 0.01 && Math.abs(height) < 0.01,
              passed = false;
            let firstHit = -1;
            let passDetails: object | null = null;
            const steps =
              Math.ceil((travel / normalSpeed) * 240 * microsteps) + 24 * scale;
            for (let step = 0; step < steps; step++) {
              flipper.advance();
              world.step();
              for (const collider of flipper.colliders)
                world.contactPair(collider, ball, (manifold) => {
                  for (let i = 0; i < manifold.numContacts(); i++)
                    if (manifold.contactImpulse(i) > 1e-5) {
                      hit = true;
                      if (firstHit < 0) firstHit = step;
                    }
                });
              const currentCenter = new THREE.Vector3().copy(
                  flipper.body.translation(),
                ),
                inverse = new THREE.Quaternion()
                  .copy(flipper.body.rotation())
                  .invert(),
                local = new THREE.Vector3()
                  .copy(body.translation())
                  .sub(currentCenter)
                  .applyQuaternion(inverse);
              if (![local.x, local.y, local.z].every(Number.isFinite))
                throw new Error(`Non-finite flipper shot ${shots}`);
              const within =
                Math.abs(local.x) < length / 2 - 0.01 &&
                Math.abs(local.y) < 0.01;
              if (within && local.z > 0.026) enteredFront = true;
              if (enteredFront && within && local.z < -0.026 && !passed) {
                passed = true;
                passDetails = {
                  step,
                  local,
                  velocity: body.linvel(),
                  firstHit,
                };
              }
            }
            shots++;
            if (hit) contacted++;
            if (passed) {
              crossedEnvelope++;
              if (process.env.FLIPPER_TRACE)
                console.error(
                  JSON.stringify({
                    shots,
                    player,
                    side,
                    upper,
                    rising,
                    phase,
                    speed,
                    angle,
                    impactX,
                    height,
                    passDetails,
                  }),
                );
            }
          }
        } finally {
          world.free();
        }
      }
  console.log(
    JSON.stringify({
      kind: "moving-flipper-impact",
      seed,
      microsteps,
      shots,
      contacted,
      crossedEnvelope,
    }),
  );
  if (contacted < 10_000 || crossedEnvelope) process.exitCode = 1;
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
