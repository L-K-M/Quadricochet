import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { KinematicFlipper } from "../src/physics/kinematic-flipper";
import { cornerFrame } from "../src/table/corners";

beforeAll(async () => {
  await RAPIER.init();
});

// Seeded moving-flipper shots (scripts/flipper-moving-proof.ts, seed 145).
// `phase` is the number of 480 Hz steps the flipper has been rising before
// the shot. The second shot crosses the 45 ms stroke at two microsteps; both
// are contained at four. The first crossed only the earlier 70 ms stroke.
const cases = [
  {
    speed: 11.693454276304692,
    angle: -0.1923114095516515,
    x: 0.02415047454973683,
    y: 0.006549668539315462,
    phase: 12,
    crossesAtTwo: false,
  },
  {
    speed: 11.578470392385498,
    angle: -0.019183355467564927,
    x: 0.016290883317589763,
    y: 0.004336914654821157,
    phase: 7,
    crossesAtTwo: true,
  },
];

function replay(shot: (typeof cases)[number], microsteps: number) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / (240 * microsteps);
  try {
    const flipper = new KinematicFlipper(
      world,
      cornerFrame(3),
      "right",
      false,
      microsteps,
    );
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true),
    );
    const ball = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135)
        .setMass(0.08)
        .setRestitution(0.2)
        .setFriction(0.1),
      body,
    );
    body.setTranslation({ x: 0, y: 10, z: 0 }, true);
    flipper.setPressed(true);
    for (let i = 0; i < shot.phase * (microsteps / 2); i++) {
      flipper.advance();
      world.step();
    }
    const rotation = new THREE.Quaternion().copy(flipper.body.rotation()),
      center = new THREE.Vector3().copy(flipper.body.translation()),
      normalSpeed = shot.speed * Math.cos(shot.angle),
      alongSpeed = shot.speed * Math.sin(shot.angle),
      initial = new THREE.Vector3(
        shot.x - (alongSpeed * 0.024) / normalSpeed,
        shot.y,
        0.05,
      )
        .applyQuaternion(rotation)
        .add(center),
      velocity = new THREE.Vector3(alongSpeed, 0, -normalSpeed).applyQuaternion(
        rotation,
      );
    body.setTranslation(initial, true);
    body.setLinvel(velocity, true);
    let contact = false,
      crossed = false;
    for (let step = 0; step < 24 * (microsteps / 2); step++) {
      flipper.advance();
      world.step();
      for (const collider of flipper.colliders)
        world.contactPair(collider, ball, (manifold) => {
          for (let i = 0; i < manifold.numContacts(); i++)
            if (manifold.contactImpulse(i) > 1e-5) contact = true;
        });
      const inverse = new THREE.Quaternion()
          .copy(flipper.body.rotation())
          .invert(),
        local = new THREE.Vector3()
          .copy(body.translation())
          .sub(new THREE.Vector3().copy(flipper.body.translation()))
          .applyQuaternion(inverse);
      if (
        Math.abs(local.x) < 0.0325 &&
        Math.abs(local.y) < 0.01 &&
        local.z < -0.026
      )
        crossed = true;
    }
    return { contact, crossed };
  } finally {
    world.free();
  }
}

it.each(cases)(
  "reproduces the sampled crossing outcome at two microsteps",
  (shot) => {
    expect(replay(shot, 2)).toEqual({
      contact: true,
      crossed: shot.crossesAtTwo,
    });
  },
);

it.each(cases)("contains the sampled shot at four microsteps", (shot) => {
  expect(replay(shot, 4)).toEqual({ contact: true, crossed: false });
});
