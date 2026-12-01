import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { cornerFrame, cornerPoint } from "../table/corners";
import { MeterGate, type BallSweep } from "./meter-gate";
import { ServiceTrayLab } from "./service-tray-lab";
import {
  ServiceOverflowPusherLab,
  type OverflowBall,
} from "./service-overflow-pusher-lab";
import {
  hasFiniteBallMotion,
  isCenteredBall,
  noPendingTranslation,
} from "./ball-identity";

const installed = new WeakSet<ServiceTrayLab>();
export interface OverflowLayout {
  readonly u: number;
  readonly s: number;
  readonly h: number;
}

/** Prevent the moving stop and striker from entering one another's path. */
class OverflowGate extends MeterGate {
  private requestedOpen = false;
  private closingRequested = false;

  constructor(
    world: RAPIER.World,
    position: { x: number; y: number; z: number },
    rotation: { x: number; y: number; z: number; w: number },
    half: { x: number; y: number; z: number },
    travel: number,
    duration: number,
    private readonly canClose: () => boolean,
    private readonly onUnseal: () => void,
  ) {
    super(world, position, rotation, half, travel, duration);
  }

  override requestOpen(open: boolean): void {
    if (open) this.onUnseal();
    this.requestedOpen = open;
    this.closingRequested = !open;
    super.requestOpen(open);
  }
  override hold(): void {
    this.requestedOpen = false;
    this.closingRequested = false;
    super.hold();
  }
  get readyForStriker(): boolean {
    return (
      this.requestedOpen &&
      this.openness > 0.999 &&
      noPendingTranslation(this.body)
    );
  }
  get closedForProtection(): boolean {
    return (
      !this.requestedOpen &&
      this.openness < 0.001 &&
      noPendingTranslation(this.body)
    );
  }
  override replayState() {
    return {
      ...super.replayState(),
      requestedOpen: this.requestedOpen,
      closingRequested: this.closingRequested,
    };
  }
  override step(dt: number, balls: readonly BallSweep[]): boolean {
    if (this.closingRequested && !this.canClose()) {
      super.hold();
      try {
        super.step(dt, balls);
      } finally {
        super.requestOpen(false);
      }
      return true;
    }
    return super.step(dt, balls);
  }
}

/** Experimental raised holding pocket; its outlet is not connected to a feed. */
export class ServiceOverflowLab {
  readonly fixed: RAPIER.Collider[] = [];
  readonly gate: OverflowGate;
  readonly roof: RAPIER.Collider;
  readonly pusher: ServiceOverflowPusherLab;
  readonly ballStart: { x: number; y: number; z: number };
  readonly layout: OverflowLayout;
  private held: OverflowBall | null = null;

  constructor(
    readonly tray: ServiceTrayLab,
    layout: OverflowLayout = { u: 0.24, s: 0.43, h: 0.0735 },
  ) {
    if (
      ![layout.u, layout.s, layout.h].every(Number.isFinite) ||
      layout.u < 0.1 ||
      layout.u > 0.45 ||
      layout.s < 0.2 ||
      layout.s > 0.45 ||
      layout.h < 0.03 ||
      layout.h > 0.25
    )
      throw new RangeError("Invalid overflow layout");
    this.layout = { ...layout };
    if (installed.has(tray))
      throw new Error("Overflow pocket already installed");
    installed.add(tray);
    const { world, player } = tray;
    const frame = cornerFrame(player);
    const x = new THREE.Vector3(frame.inward.x, frame.inward.y, frame.inward.z);
    const y = new THREE.Vector3(frame.normal.x, frame.normal.y, frame.normal.z);
    const z = new THREE.Vector3().crossVectors(x, y);
    const rotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, z),
    );
    const side = player === 1 || player === 3 ? 1 : -1;
    const fixed = (
      u: number,
      s: number,
      h: number,
      hx: number,
      hy: number,
      hz: number,
    ) => {
      const p = cornerPoint(frame, u, side * s, h);
      this.fixed.push(
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(hx, hy, hz)
            .setTranslation(p.x, p.y, p.z)
            .setRotation(rotation)
            .setFriction(0.1),
        ),
      );
    };
    const { u, s, h } = this.layout;
    fixed(u, s, h - 0.0185, 0.022, 0.005, 0.022);
    // A short continuation supports the ball while its full diameter clears
    // the outlet gate; it is not yet a connected route to the primary tray.
    fixed(u + 0.031, s, h - 0.0185, 0.009, 0.005, 0.01);
    fixed(u, s + 0.025, h + 0.0115, 0.022, 0.025, 0.003);
    fixed(u, s - 0.025, h + 0.0115, 0.022, 0.025, 0.003);
    // A ball cannot pass the 18 mm gap, but a 12 mm striker can enter it.
    fixed(u - 0.018, s - 0.0155, h + 0.0115, 0.003, 0.025, 0.0065);
    fixed(u - 0.018, s + 0.0155, h + 0.0115, 0.003, 0.025, 0.0065);
    // The roof ends at the gate's vertical stroke. It must be rendered as a
    // clear cover if this laboratory becomes an installed mechanism.
    fixed(u, s, h + 0.0565, 0.022, 0.002, 0.022);
    this.roof = this.fixed[this.fixed.length - 1];
    this.gate = new OverflowGate(
      world,
      cornerPoint(frame, u + 0.025, side * s, h + 0.0115),
      rotation,
      { x: 0.003, y: 0.025, z: 0.022 },
      0.07,
      0.1,
      () => this.pusher.safeForGateClosure,
      () => {
        this.held = null;
      },
    );
    this.ballStart = cornerPoint(frame, u, side * s, h);
    this.pusher = new ServiceOverflowPusherLab(this);
  }

  /** Reserve an actually settled body before treating it as sheltered traffic. */
  reserve(ball: OverflowBall): void {
    if (this.held) throw new Error("Overflow pocket is reserved");
    this.held = { ...ball };
    if (!this.protects(ball)) {
      this.held = null;
      throw new Error("Overflow ball is not safely held");
    }
  }

  release(ballId: string): void {
    if (!this.held || this.held.id !== ballId)
      throw new Error("Overflow reservation mismatch");
    this.held = null;
  }

  replayState() {
    return {
      layout: { ...this.layout },
      heldId: this.held?.id ?? null,
      gate: this.gate.replayState(),
      pusher: this.pusher.replayState(),
    };
  }

  /** Call every active physics step with the authoritative nearby inventory. */
  synchronize(balls: readonly OverflowBall[]): void {
    if (!this.held) return;
    const held = balls.find(
      (ball) =>
        ball.id === this.held!.id &&
        ball.body === this.held!.body &&
        ball.collider === this.held!.collider,
    );
    if (!held) this.held = null;
    else this.protects(held);
  }

  /** True only while the reserved ball stays inside a closed, idle pocket. */
  protects(ball: OverflowBall): boolean {
    const held = this.held,
      world = this.tray.world;
    if (
      !held ||
      ball.id !== held.id ||
      ball.body !== held.body ||
      ball.collider !== held.collider
    )
      return false;
    if (
      !isCenteredBall(world, ball, true) ||
      !hasFiniteBallMotion(ball.body) ||
      !this.gate.closedForProtection ||
      !this.pusher.safeForGateClosure
    ) {
      this.held = null;
      return false;
    }
    const frame = cornerFrame(this.tray.player),
      p = ball.body.translation(),
      v = ball.body.linvel();
    if (
      ![p.x, p.y, p.z, v.x, v.y, v.z].every(Number.isFinite) ||
      Math.hypot(v.x, v.y, v.z) > 0.03
    ) {
      this.held = null;
      return false;
    }
    const within = (point: { x: number; y: number; z: number }) => {
      const d = {
        x: point.x - this.ballStart.x,
        y: point.y - this.ballStart.y,
        z: point.z - this.ballStart.z,
      };
      const dot = (axis: typeof d) =>
        d.x * axis.x + d.y * axis.y + d.z * axis.z;
      return (
        Math.abs(dot(frame.inward)) < 0.006 &&
        Math.abs(dot(frame.right)) < 0.006 &&
        Math.abs(dot(frame.normal)) < 0.006
      );
    };
    const protectedNow =
      within(p) &&
      within({ x: p.x + v.x * 0.25, y: p.y + v.y * 0.25, z: p.z + v.z * 0.25 });
    if (!protectedNow) this.held = null;
    return protectedNow;
  }
}
