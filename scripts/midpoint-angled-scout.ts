/** Uninstalled, physical angled midpoint rail experiment. */
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { searchSwitchContact } from "../src/physics/contact-switch";
import { ContactCoil } from "../src/mechanisms/coil";
import { drainCrossing } from "../src/physics/drains";

await RAPIER.init();
const slope = Number(process.env.MIDPOINT_SLOPE ?? 0.1);
const impulse = Number(process.env.MIDPOINT_IMPULSE ?? 0.12);
const microsteps = Number(process.env.MIDPOINT_STEPS ?? 4);
if (
  !Number.isFinite(slope) ||
  slope <= 0 ||
  slope > 0.5 ||
  !Number.isFinite(impulse) ||
  impulse <= 0 ||
  impulse > 0.5 ||
  ![2, 4].includes(microsteps)
)
  throw new RangeError("Invalid angled midpoint options");
const game = new GameSimulation(null, 4, 144, 0, microsteps);
try {
  const world = game.world;
  for (const old of game.getBallBodies()) world.removeRigidBody(old.body);
  for (const kicker of game.kickers)
    if (kicker.collider) world.removeCollider(kicker.collider, true);
  const obstacles: RAPIER.Collider[] = [];
  world.forEachCollider((c) => {
    if (!c.parent()?.isDynamic()) obstacles.push(c);
  });
  const pieces = ([-1, 1] as const).flatMap((side) =>
    ([-1, 1] as const).map((end) => {
      const angle = Math.atan(-side * end * slope);
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.005, 0.06, 0.15 * Math.hypot(1, slope))
          .setTranslation(side * (1.193 - slope * 0.15), 0.06, end * 0.15)
          .setRotation({
            x: 0,
            y: Math.sin(angle / 2),
            z: 0,
            w: Math.cos(angle / 2),
          }),
      );
      return {
        side,
        end,
        collider,
        coil: new ContactCoil(`angled-${side}-${end}`, 240, impulse),
      };
    }),
  );
  const overlaps = pieces.map(({ side, end, collider }) => ({
    side,
    end,
    hits: obstacles
      .filter((other) =>
        collider.intersectsShape(
          other.shape,
          other.translation(),
          other.rotation(),
        ),
      )
      .map((other) => ({
        position: other.translation(),
        handle: other.handle,
      })),
  }));
  const balls = ([-1, 1] as const).flatMap((side) =>
    ([-1, 1] as const).map((end) => ({
      id: `${side}:${end}`,
      ...spawnSteelBall(world, {
        x: side * (1.1745257 - slope * 0.0631455 - 0.001),
        y: 0.0583,
        z: end * 0.0631455,
      }),
      drained: false,
      entered: false,
      clear: 0,
      escaped: false,
      pulses: 0,
    })),
  );
  for (let step = 0; step < 2400 * microsteps; step++) {
    const previous = balls.map((b) => b.body.translation());
    world.step();
    for (const piece of pieces)
      for (const b of balls) {
        const contact = searchSwitchContact(world, piece.collider, b);
        const direction = { x: -piece.side, y: 0, z: -piece.end * slope };
        if (
          contact &&
          contact.normal1.x * -piece.side > 0.5 &&
          piece.coil.fire(Math.floor(step / microsteps), b.body, {
            direction,
            point: contact.point1,
          })
        )
          b.pulses++;
      }
    for (const [i, b] of balls.entries()) {
      const p = b.body.translation();
      b.drained ||= ([1, 2, 3, 4] as const).some(
        (seat) => drainCrossing(previous[i], p, seat) !== null,
      );
      b.entered ||= Math.abs(p.x) < 0.9 && Math.abs(p.z) < 0.2;
      b.clear =
        b.entered && Math.abs(p.x) < 1 && Math.abs(p.z) < 0.22
          ? b.clear + 1
          : 0;
      b.escaped ||= b.clear >= 240 * microsteps;
    }
  }
  console.log(
    JSON.stringify({
      slope,
      impulse,
      microsteps,
      overlaps,
      balls: balls.map((b) => ({
        id: b.id,
        drained: b.drained,
        escaped: b.escaped,
        pulses: b.pulses,
        p: b.body.translation(),
      })),
    }),
  );
} finally {
  game.dispose();
}
