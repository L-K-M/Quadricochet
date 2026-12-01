import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { frozenDrainMesh } from "../table/frozen-drain";
import { crownHeight } from "../table/crown";
import {
  createCrownWorld,
  spawnSteelBall,
} from "../simulation/physics/crownWorld";
import { FixedAccumulator } from "../core/accumulator";
import { HIT_FRACTION_SCALE, quantizeHitFraction } from "../core/events";
import { EventReducer, type GameEvent } from "../core/reducer";
import { ScoreLedger, serve } from "../core/scoring";
import { collectFlipperImpulses } from "./contacts";
import { drainCrossing } from "./drains";
import { installCornerBarriers, installSumps } from "./corner-barriers";
import { ShooterLane } from "./shooter-lane";
import { KinematicFlipper } from "./kinematic-flipper";
import { cornerFrame } from "../table/corners";
import { DEFAULT_KEYS } from "../input/bindings";
import type { PlayerId } from "../core/scoring";

/** Visible physics laboratory; no scoring or release gameplay is implied. */
export function createLab(scene: THREE.Scene): {
  frame(now: number): void;
  dispose(): void;
} {
  const { world, dispose } = createCrownWorld(true);
  const baked = frozenDrainMesh();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(baked.positions, 3),
  );
  geometry.setIndex(new THREE.BufferAttribute(baked.indices, 1));
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    color: 0x304b53,
    roughness: 0.6,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  const field = new THREE.Mesh(geometry, material);
  scene.add(field);
  const ballGeometry = new THREE.SphereGeometry(0.0135, 24, 16);
  const ballMaterial = new THREE.MeshStandardMaterial({
    color: 0xb6c2ce,
    metalness: 0.9,
    roughness: 0.18,
  });
  const balls = [
    [-0.4, -0.2],
    [0.4, -0.2],
    [0.4, 0.2],
    [-0.4, 0.2],
  ].map(([x, z], index) => {
    const physics = spawnSteelBall(world, {
      x,
      y: crownHeight(x, z) + 0.02,
      z,
    });
    const mesh = new THREE.Mesh(ballGeometry, ballMaterial);
    scene.add(mesh);
    return { id: `ball-${index + 1}`, physics, mesh };
  });
  const flipperMaterial = new THREE.MeshStandardMaterial({
    color: 0xd4c3a1,
    roughness: 0.4,
  });
  const flippers = ([1, 2, 3, 4] as PlayerId[]).flatMap((player) =>
    (["left", "right"] as const).flatMap((side) =>
      [false, true].map((upper) => {
        const physics = new KinematicFlipper(
          world,
          cornerFrame(player),
          side,
          upper,
        );
        const geometry = new THREE.BoxGeometry(
          upper ? 0.07 : 0.085,
          0.02,
          0.025,
        );
        const mesh = new THREE.Mesh(geometry, flipperMaterial);
        scene.add(mesh);
        return { player, side, upper, physics, mesh, geometry };
      }),
    ),
  );
  const keys = new Set<string>();
  const down = (event: KeyboardEvent): void => {
    keys.add(event.code);
  };
  const up = (event: KeyboardEvent): void => {
    keys.delete(event.code);
  };
  const clear = (): void => {
    keys.clear();
  };
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", clear);
  const lanes = ([1, 2, 3, 4] as PlayerId[]).map(
    (player) => new ShooterLane(world, player),
  );
  const cornerBarriers = installCornerBarriers(world);
  installSumps(world);
  const railMaterial = new THREE.MeshStandardMaterial({
    color: 0x88969f,
    metalness: 0.7,
    roughness: 0.35,
  });
  const rails = [
    [-1.21, 0, 0.01, 0.685],
    [1.21, 0, 0.01, 0.685],
    [0, -0.685, 1.2, 0.01],
    [0, 0.685, 1.2, 0.01],
  ].map(([x, z, hx, hz]) => {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, 0.23, hz).setTranslation(x, 0.22, z),
    );
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(hx * 2, 0.04, hz * 2),
      railMaterial,
    );
    mesh.position.set(x, 0.04, z);
    scene.add(mesh);
    return mesh;
  });
  const laneMeshes = lanes.flatMap((lane) =>
    lane.colliders.map((collider) => {
      const half = collider.halfExtents()!,
        p = collider.translation(),
        q = collider.rotation();
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(half.x * 2, half.y * 2, half.z * 2),
        railMaterial,
      );
      mesh.position.set(p.x, p.y, p.z);
      mesh.quaternion.set(q.x, q.y, q.z, q.w);
      scene.add(mesh);
      return mesh;
    }),
  );
  const fillerMeshes = cornerBarriers.map((collider) => {
    const p = collider.translation(),
      q = collider.rotation();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(Math.hypot(0.2, 0.5), 0.12, 0.01),
      railMaterial,
    );
    mesh.position.set(p.x, p.y, p.z);
    mesh.quaternion.set(q.x, q.y, q.z, q.w);
    scene.add(mesh);
    return mesh;
  });
  const light = new THREE.HemisphereLight(0xe8f3ff, 0x334050, 2);
  scene.add(light);
  const key = new THREE.DirectionalLight(0xffffff, 2);
  key.position.set(1, 3, -1);
  scene.add(key);
  const scheduler = new FixedAccumulator();
  const reducer = new EventReducer(new ScoreLedger(true));
  for (const [index, ball] of balls.entries())
    reducer.addBall(ball.id, serve((index + 1) as PlayerId));
  let tick = 0;
  return {
    frame(now) {
      scheduler.frame(now, () => {
        for (const flipper of flippers)
          flipper.physics.setPressed(
            keys.has(DEFAULT_KEYS[flipper.player][flipper.side]),
          );
        for (let microstep = 0; microstep < 2; microstep++) {
          const previous = balls.map((ball) => ball.physics.body.translation());
          for (const flipper of flippers) flipper.physics.advance();
          world.step();
          const contacts = collectFlipperImpulses(
            world,
            flippers.map((f) => ({
              id: `${f.player}-${f.side}-${f.upper ? "upper" : "lower"}`,
              player: f.player,
              colliders: f.physics.colliders,
            })),
            balls.map((b) => ({ id: b.id, collider: b.physics.collider })),
          );
          const events: GameEvent[] = contacts.map((contact, sequence) => ({
            kind: "flipper" as const,
            priority: "flipper" as const,
            tick,
            microstep,
            hitFraction: HIT_FRACTION_SCALE,
            featureId: contact.flipperId,
            ballId: contact.ballId,
            sequence,
            player: contact.player,
            impulse: contact.impulse,
          }));
          for (let i = 0; i < balls.length; i++)
            for (const player of [1, 2, 3, 4] as PlayerId[]) {
              const fraction = drainCrossing(
                previous[i],
                balls[i].physics.body.translation(),
                player,
              );
              if (fraction !== null)
                events.push({
                  kind: "drain",
                  priority: "drain",
                  tick,
                  microstep,
                  hitFraction: quantizeHitFraction(fraction),
                  featureId: `drain-${player}`,
                  ballId: balls[i].id,
                  sequence: 0,
                  eventId: `${balls[i].id}-${tick}-${microstep}`,
                  defending: player,
                });
            }
          reducer.reduce(events);
        }
        tick++;
      });
      for (const { physics, mesh } of flippers) {
        const p = physics.body.translation(),
          q = physics.body.rotation();
        mesh.position.set(p.x, p.y, p.z);
        mesh.quaternion.set(q.x, q.y, q.z, q.w);
      }
      for (const { physics, mesh } of balls) {
        const p = physics.body.translation();
        mesh.position.set(p.x, p.y, p.z);
        const q = physics.body.rotation();
        mesh.quaternion.set(q.x, q.y, q.z, q.w);
      }
    },
    dispose() {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      scene.remove(
        field,
        light,
        key,
        ...balls.map((b) => b.mesh),
        ...flippers.map((f) => f.mesh),
        ...rails,
        ...fillerMeshes,
        ...laneMeshes,
      );
      for (const flipper of flippers) flipper.geometry.dispose();
      flipperMaterial.dispose();
      for (const rail of [...rails, ...fillerMeshes, ...laneMeshes])
        rail.geometry.dispose();
      railMaterial.dispose();
      geometry.dispose();
      material.dispose();
      ballGeometry.dispose();
      ballMaterial.dispose();
      dispose();
    },
  };
}
