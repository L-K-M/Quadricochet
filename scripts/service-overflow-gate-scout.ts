import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { MeterGate } from "../src/physics/meter-gate";
import { cornerFrame, cornerPoint } from "../src/table/corners";

// Empty-stroke probe only: no overflow floor, ball, transfer, or traffic proof.
await RAPIER.init();
const game = new GameSimulation(null, 4, 144, 0, 4, true);
try {
  const u = Number(process.env.OVERFLOW_U ?? 0.24);
  const s = Number(process.env.OVERFLOW_S ?? 0.43);
  const h = Number(process.env.OVERFLOW_H ?? 0.0735);
  if (![u, s, h].every(Number.isFinite))
    throw new RangeError("Invalid overflow position");
  const existing: RAPIER.Collider[] = [];
  game.world.forEachCollider((collider) => existing.push(collider));
  const gates = ([1, 2, 3, 4] as const).map((seat) => {
    const frame = cornerFrame(seat);
    const x = new THREE.Vector3(frame.inward.x, frame.inward.y, frame.inward.z);
    const y = new THREE.Vector3(frame.normal.x, frame.normal.y, frame.normal.z);
    const z = new THREE.Vector3().crossVectors(x, y);
    const rotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, z),
    );
    const side = seat === 1 || seat === 3 ? 1 : -1;
    return new MeterGate(
      game.world,
      cornerPoint(frame, u + 0.025, side * s, h + 0.0115),
      rotation,
      { x: 0.003, y: 0.025, z: 0.022 },
      0.07,
      0.1,
    );
  });
  for (const gate of gates) gate.requestOpen(true);
  const hits = new Map<string, object>();
  for (let step = 0; step <= 26 * game.microsteps; step++) {
    if (step > 0) {
      for (const gate of gates) gate.step(game.world.timestep, []);
      game.world.step();
    }
    if (step % 2) continue;
    for (const [index, gate] of gates.entries())
      for (const other of [
        ...existing,
        ...gates.filter((_, i) => i !== index).map((g) => g.collider),
      ])
        if (
          !other.isSensor() &&
          gate.collider.intersectsShape(
            other.shape,
            other.translation(),
            other.rotation(),
          )
        )
          hits.set(`${index}:${other.handle}`, {
            seat: index + 1,
            other: other.translation(),
            shape: other.shape.type,
            step,
          });
  }
  process.stdout.write(
    `${JSON.stringify({ hits: [...hits.values()] }, null, 2)}\n`,
  );
} finally {
  game.dispose();
}
