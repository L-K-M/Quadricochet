import RAPIER from "@dimforge/rapier3d-compat";
import type { PlayerId } from "../core/scoring";
import { cornerFrame, cornerPoint } from "../table/corners";
import { ContactCoil } from "../mechanisms/coil";
import type { BumperContact } from "./pop-bumper";
import {
  contactSwitchEvidence,
  searchSwitchContact,
  type SwitchMotion,
} from "./contact-switch";
/** Fixed triangular rubber face with a contact-driven coil. */
export class Slingshot {
  readonly collider: RAPIER.Collider;
  readonly vertices: Float32Array;
  readonly center: { x: number; y: number; z: number };
  private readonly coil: ContactCoil;
  private previousContacts = new Set<string>();
  constructor(
    world: RAPIER.World,
    readonly id: string,
    player: PlayerId,
    side: -1 | 1,
  ) {
    const frame = cornerFrame(player),
      vertices: number[] = [];
    for (const height of [0.004, 0.035])
      for (const [u, s] of [
        [-0.05, -0.03],
        [0.05, 0],
        [-0.05, 0.03],
      ]) {
        const p = cornerPoint(frame, 0.24 + u, side * (0.16 + s), height);
        vertices.push(p.x, p.y, p.z);
      }
    this.vertices = new Float32Array(vertices);
    this.center = {
      x: (vertices[0] + vertices[3] + vertices[6]) / 3,
      y: (vertices[1] + vertices[4] + vertices[7]) / 3,
      z: (vertices[2] + vertices[5] + vertices[8]) / 3,
    };
    const shape = RAPIER.ColliderDesc.convexHull(this.vertices);
    if (!shape) throw new Error("Invalid slingshot hull");
    this.collider = world.createCollider(shape.setRestitution(0.7));
    this.coil = new ContactCoil(id, 29, 0.05);
  }
  contacts(
    world: RAPIER.World,
    balls: readonly {
      id: string;
      body: RAPIER.RigidBody;
      collider: RAPIER.Collider;
      motion?: SwitchMotion;
    }[],
    edgeOnly = true,
  ): BumperContact[] {
    const result: BumperContact[] = [];
    const current = new Set<string>();
    for (const ball of balls) {
      if (
        this.previousContacts.has(ball.id) &&
        contactSwitchEvidence(world, this.collider, ball.collider, 0).inside
      )
        current.add(ball.id);
      world.contactPair(this.collider, ball.collider, (manifold) => {
        if (!manifold.numSolverContacts()) return;
        const point = manifold.solverContactPoint(0);
        if (!point) return;
        const p = ball.body.translation(),
          dx = p.x - point.x,
          dz = p.z - point.z;
        let impulse = 0;
        for (let i = 0; i < manifold.numContacts(); i++)
          impulse += Math.max(0, manifold.contactImpulse(i));
        const evidence = contactSwitchEvidence(
          world,
          this.collider,
          ball.collider,
          impulse,
          ball.motion,
        );
        if (evidence.impact && Math.hypot(dx, dz) > 1e-6) {
          current.add(ball.id);
          result.push({
            ballId: ball.id,
            body: ball.body,
            point,
            direction: { x: dx, y: 0, z: dz },
            impulse,
          });
        }
      });
    }
    if (!edgeOnly) return result;
    const entered = result.filter(
      (contact) => !this.previousContacts.has(contact.ballId),
    );
    this.previousContacts = current;
    return entered;
  }
  fire(tick: number, contact: BumperContact): boolean {
    return this.coil.fire(tick, contact.body, contact);
  }
  searchContact(
    world: RAPIER.World,
    ball: { id: string; body: RAPIER.RigidBody; collider: RAPIER.Collider },
  ): BumperContact | null {
    const contact = searchSwitchContact(world, this.collider, ball);
    if (!contact) return null;
    const direction = {
      x: contact.normal1.x,
      y: 0,
      z: contact.normal1.z,
    };
    return Math.hypot(direction.x, direction.z) > 1e-6
      ? {
          ballId: ball.id,
          body: ball.body,
          point: contact.point1,
          direction,
          impulse: 0,
        }
      : null;
  }
  replayState() {
    return {
      id: this.id,
      previousContacts: [...this.previousContacts].sort(),
      coil: this.coil.replayState(),
    };
  }
}
