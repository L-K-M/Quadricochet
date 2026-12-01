import RAPIER from "@dimforge/rapier3d-compat";
import { ContactCoil } from "../mechanisms/coil";
import {
  contactSwitchEvidence,
  searchSwitchContact,
  type SwitchMotion,
} from "./contact-switch";
export interface BumperContact {
  readonly ballId: string;
  readonly body: RAPIER.RigidBody;
  readonly point: { x: number; y: number; z: number };
  readonly direction: { x: number; y: number; z: number };
  readonly impulse: number;
}
/** Fixed cylindrical rubber body plus contact-driven coil. */
export class PopBumper {
  readonly collider: RAPIER.Collider;
  private readonly coil: ContactCoil;
  private previousContacts = new Set<string>();
  constructor(
    world: RAPIER.World,
    readonly id: string,
    readonly center: { x: number; y: number; z: number },
  ) {
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cylinder(0.025, 0.035)
        .setTranslation(center.x, center.y, center.z)
        .setRestitution(0.7),
    );
    this.coil = new ContactCoil(id, 24, 0.08);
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
        if (manifold.numSolverContacts() === 0) return;
        const point = manifold.solverContactPoint(0);
        if (!point) return;
        const position = ball.body.translation(),
          dx = position.x - this.center.x,
          dz = position.z - this.center.z;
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
    const direction = { x: contact.normal1.x, y: 0, z: contact.normal1.z };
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
