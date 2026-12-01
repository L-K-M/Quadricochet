import RAPIER from "@dimforge/rapier3d-compat";
import { bakeDrainMesh } from "../src/table/drain-mesh";
import { crownHeight } from "../src/table/crown";
import {
  installCornerBarriers,
  installSumps,
} from "../src/physics/corner-barriers";
await RAPIER.init();
let stuck = 0,
  drained = 0,
  escaped = 0,
  rolling = 0;
for (const x of [-0.9, -0.6, -0.3, 0.3, 0.6, 0.9])
  for (const z of [-0.45, -0.2, 0.2, 0.45]) {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const mesh = bakeDrainMesh();
      world.createCollider(
        RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices),
      );
      installCornerBarriers(world);
      installSumps(world);
      for (const xx of [-1.21, 1.21])
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.01, 0.23, 0.685).setTranslation(
            xx,
            0.22,
            0,
          ),
        );
      for (const zz of [-0.685, 0.685])
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(1.2, 0.23, 0.01).setTranslation(
            0,
            0.22,
            zz,
          ),
        );
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(x, crownHeight(x, z) + 0.014, z)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      let path = 0;
      let prior = body.translation();
      for (let i = 0; i < 2400; i++) {
        world.step();
        const p = body.translation();
        path += Math.hypot(p.x - prior.x, p.y - prior.y, p.z - prior.z);
        prior = p;
      }
      const p = body.translation(),
        v = body.linvel(),
        speed = Math.hypot(v.x, v.y, v.z);
      if (Math.abs(p.x) > 1.21 || Math.abs(p.z) > 0.685 || p.y < -0.2)
        escaped++;
      else if (p.y < -0.04) drained++;
      else if (path < 0.02 || speed < 0.03) {
        stuck++;
        console.log(
          JSON.stringify({ start: [x, z], end: [p.x, p.y, p.z], speed, path }),
        );
      } else rolling++;
    } finally {
      world.free();
    }
  }
console.log(
  JSON.stringify({
    seed: "grid",
    duration: 5,
    stuck,
    drained,
    escaped,
    rolling,
    scope: "provisional bare table; no bumpers or launchers",
  }),
);
