import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { BallSearchWatch } from "../core/ball-search";
import { MATCH_TICKS } from "../core/clock";
import { CradleWatch } from "../core/cradle";
import { FLIPPER_STROKE } from "../physics/flipper";
import {
  createCrownWorld,
  spawnSteelBall,
  BallSleep,
  BALL_RADIUS,
  type SteelBall,
} from "./physics/crownWorld";
import { installCornerBarriers } from "../physics/corner-barriers";
import { buildHiddenReturnSump } from "../physics/hidden-return-sump";
import {
  createReturnVisibility,
  hiddenBelowPlayfield,
  prepareReturnVisibility,
} from "../physics/return-visibility";
import {
  installOutlaneLab,
  outlaneCrossing,
  outlaneInsideSump,
} from "../physics/outlane-lab";
import { bakeDrainMesh } from "../table/drain-mesh";
import {
  installCornerFillers,
  type CornerFiller,
} from "../physics/corner-filler";
import { installThroatPlugs, ThroatKicker } from "../physics/throat-plug";
import { KinematicFlipper } from "../physics/kinematic-flipper";
import { SpinnerRotor } from "../physics/spinner-rotor";
import {
  RETURN_RAMP_LAYOUT,
  ReturnRamp,
  returnRampSections,
} from "../physics/return-ramp";
import { lockLaneLayout, RampLockHardware } from "../physics/ramp-lock";
import { LockController } from "./lock-controller";
import { Diverter } from "../mechanisms/diverter";
import { DropBank } from "../physics/drop-bank";
import { Slingshot } from "../physics/slingshot";
import { PopBumper, type BumperContact } from "../physics/pop-bumper";
import { crownHeight } from "../table/crown";
import { cornerPoint } from "../table/corners";
import { SideKicker } from "../physics/side-kicker";
import { ShooterLane } from "../physics/shooter-lane";
import { ShooterFeedLab } from "../physics/shooter-feed-lab";
import { ShooterFeedControllerLab } from "../physics/shooter-feed-controller-lab";
import { ServiceTrayLab } from "../physics/service-tray-lab";
import { ServiceTrayControllerLab } from "../physics/service-tray-controller-lab";
import { ServiceShieldPassageLab } from "../physics/service-shield-passage-lab";
import { ServiceChuteLab } from "../physics/service-chute-lab";
import { ServiceChuteEnclosureLab } from "../physics/service-chute-enclosure-lab";
import { ServiceOverflowLab } from "../physics/service-overflow-lab";
import { ServiceChuteControllerLab } from "../physics/service-chute-controller-lab";
import { sweptBox } from "../physics/swept-box";
import { collectFlipperImpulses } from "../physics/contacts";
import { drainCrossing } from "../physics/drains";
import { cornerFrame } from "../table/corners";
import { HIT_FRACTION_SCALE, quantizeHitFraction } from "../core/events";
import type { Serve } from "../core/shooter";
import { LockCycle } from "../core/lock";
import { SessionRules } from "../core/session-rules";
import type { GameEvent } from "../core/reducer";
import type { PlayerId } from "../core/scoring";
import type { Actions } from "../input/bindings";
import { replayBody } from "../physics/replay-body";
const players: PlayerId[] = [1, 2, 3, 4];
interface PhysicalBall {
  id: string;
  physics: SteelBall;
  lane: PlayerId | null;
  launched: boolean;
}
interface PreparedServiceBall {
  physics: SteelBall;
  overflow: boolean;
}
type ServiceController =
  | ShooterFeedControllerLab
  | ServiceTrayControllerLab
  | ServiceChuteControllerLab;
interface PhysicalFlipper {
  id: string;
  player: PlayerId;
  side: "left" | "right";
  upper: boolean;
  physics: KinematicFlipper;
}
export interface PresentationCue {
  kind:
    | "flipper"
    | "launch"
    | "impact"
    | "target"
    | "spinner"
    | "drain"
    | "bank"
    | "gate"
    | "target-reset"
    | "trough"
    | "ramp";
  x: number;
  strength: number;
  tick: number;
  player?: PlayerId;
  source: string;
}
/** Experimental integrated core: physical table, shooter lanes, flippers and drain ledger. */
/** Gap within which a ball counts as touching the playfield (m). */
const CROWN_TOUCH = 0.001;

export class GameSimulation {
  readonly world: RAPIER.World;
  readonly crownCollider: RAPIER.Collider;
  private readonly experimentalOutlaneMesh: {
    positions: Float32Array;
    indices: Uint32Array;
  } | null;
  private readonly returnHidden: typeof hiddenBelowPlayfield;
  readonly rules: SessionRules;
  readonly lanes: ShooterLane[];
  readonly feeds: ShooterFeedLab[];
  readonly serviceTrays: ServiceTrayLab[];
  readonly serviceChutes: ServiceChuteLab[];
  readonly serviceEnclosures: ServiceChuteEnclosureLab[];
  readonly serviceOverflows: ServiceOverflowLab[];
  readonly barriers: RAPIER.Collider[];
  readonly sumps: RAPIER.Collider[];
  readonly outlaneColliders: RAPIER.Collider[] = [];
  readonly cornerFillers: CornerFiller[];
  /** Solids sealing the gap between the lane exits at each side midpoint. */
  readonly throatPlugs: CornerFiller[];
  /** Sensed kickers clearing settled balls from in front of each plug. */
  readonly throatKickers = ([-1, 1] as const).map(
    (side) => new ThroatKicker(side),
  );
  readonly kickers: SideKicker[];
  readonly bumpers: PopBumper[];
  readonly slings: Slingshot[];
  readonly banks: DropBank[];
  readonly spinners: SpinnerRotor[];
  /** Spinner-fed return ramps, one per corner, with their inlane rails. */
  readonly ramps: ReturnRamp[];
  /** Each corner's lock lane beside its return ramp, by player index. */
  readonly lockLanes: RampLockHardware[];
  /** Each corner's lock sequence, driving its lane from its lock cycle. */
  readonly lockControllers: LockController[];
  readonly diverters: Diverter[];
  readonly locks: LockCycle[];
  private bumperContacts = new Map<string, BumperContact>();
  readonly flippers: PhysicalFlipper[];
  private readonly disposeWorld: () => void;
  private readonly balls = new Map<string, PhysicalBall>();
  private readonly pendingLoads = new Map<PlayerId, Serve>();
  private readonly pendingFeeds = new Map<
    PlayerId,
    { serve: Serve; controller: ShooterFeedControllerLab }
  >();
  private readonly pendingServices = new Map<
    PlayerId,
    {
      serve: Serve;
      controller: ServiceTrayControllerLab | ServiceChuteControllerLab;
    }
  >();
  private readonly serviceWaiting = new Map<string, PlayerId>();
  /** Subset of serviceWaiting physically held in a raised overflow pocket. */
  private readonly serviceOverflowWaiting = new Set<string>();
  /** Retain the source body until an experimental tray is free; it may be hidden. */
  private readonly pendingServiceSources = new Map<string, PlayerId>();
  private readonly pendingSourceControllers = new Map<
    string,
    ServiceController
  >();
  /** Old controller is still leased after its replacement body was committed. */
  private readonly clearingSourceControllers = new Set<ServiceController>();
  private readonly serviceSearches = new Map<
    string,
    { watch: BallSearchWatch; searchAt: number | null }
  >();
  private readonly actions: Actions[] = players.map(() => ({
    left: false,
    right: false,
    launch: false,
  }));
  private practiceOpening = false;
  private openingQueuedTick = -1;
  private readonly pendingManual = players.map(() => false);
  private readonly pendingOpening = players.map(() => false);
  private readonly blockedLaunchSince: (number | null)[] = players.map(
    () => null,
  );
  private readonly searches = new Map<
    string,
    { watch: BallSearchWatch; cradle: CradleWatch; searchAt: number | null }
  >();
  readonly recoveryLog: {
    ballId: string;
    tick: number;
    position: { x: number; y: number; z: number };
    feature: string;
    seed: number;
  }[] = [];
  private readonly laneProgress = new Map<
    string,
    { best: number; last: number; retry: number }
  >();
  private readonly blockedReturns = new Map<string, number>();
  /** An outlane return is not eligible for handoff before it reaches the sump. */
  private readonly pendingOutlaneSump = new Map<
    string,
    { seat: PlayerId; since: number }
  >();
  faultMessage: string | null = null;
  private resumeBlockReason: string | null = null;
  private readonly releasedIds = new Set<string>();
  private releaseCount = 0;
  private cues: PresentationCue[] = [];
  private cue(
    kind: PresentationCue["kind"],
    x: number,
    source: string,
    strength = 1,
    player?: PlayerId,
  ): void {
    this.cues.push({
      kind,
      x,
      source,
      strength,
      tick: this.rules.match.tick,
      player,
    });
    if (this.cues.length > 512) this.cues.shift();
  }
  takeCues(): PresentationCue[] {
    const cues = this.cues;
    this.cues = [];
    return cues;
  }
  constructor(
    readonly practiceSeat: PlayerId | null = null,
    readonly baseCount = 4,
    readonly seed = 0,
    readonly rotation = 0,
    readonly microsteps = 4,
    readonly experimentalService = false,
    readonly experimentalOverflow = false,
    readonly experimentalFeederCurb = false,
    readonly experimentalOutlane = false,
    readonly pocketPads = true,
  ) {
    if (microsteps !== 2 && microsteps !== 4)
      throw new RangeError("Unsupported simulation microstep count");
    if (typeof experimentalService !== "boolean")
      throw new RangeError("Invalid service-hardware mode");
    if (typeof experimentalFeederCurb !== "boolean")
      throw new RangeError("Invalid feeder-curb mode");
    if (typeof experimentalOutlane !== "boolean")
      throw new RangeError("Invalid outlane mode");
    if (
      typeof experimentalOverflow !== "boolean" ||
      (experimentalOverflow && !experimentalService)
    )
      throw new RangeError("Overflow requires experimental service hardware");
    prepareReturnVisibility();
    this.experimentalOutlaneMesh = experimentalOutlane
      ? bakeDrainMesh({ experimentalOutlane: true })
      : null;
    this.returnHidden = this.experimentalOutlaneMesh
      ? createReturnVisibility(this.experimentalOutlaneMesh)
      : hiddenBelowPlayfield;
    const lab = createCrownWorld(
      true,
      this.experimentalOutlaneMesh ?? undefined,
    );
    this.world = lab.world;
    this.crownCollider = lab.collider;
    this.world.timestep = 1 / (240 * microsteps);
    this.disposeWorld = lab.dispose;
    this.barriers = installCornerBarriers(this.world);
    this.sumps = players.flatMap((player) => {
      const sump = buildHiddenReturnSump(this.world, player);
      if (!this.experimentalOutlane) return sump;
      const { trough, sumpBase, sumpStrips } = installOutlaneLab(
        this.world,
        player,
        sump,
        { lowerAndClip: true },
      );
      this.outlaneColliders.push(...trough);
      return [...sumpBase, ...sumpStrips];
    });
    this.cornerFillers = installCornerFillers(this.world);
    this.throatPlugs = installThroatPlugs(this.world);
    for (const x of [-1.21, 1.21])
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.01, 0.23, 0.685).setTranslation(
          x,
          0.22,
          0,
        ),
      );
    for (const z of [-0.685, 0.685])
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(1.2, 0.23, 0.01).setTranslation(0, 0.22, z),
      );
    // Cabinet glass underside is at 0.45 m; balls remain physical when airborne.
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(1.2, 0.005, 0.675).setTranslation(0, 0.455, 0),
    );
    this.bumpers = [];
    for (const player of players)
      for (const side of [-1, 1]) {
        const p = cornerPoint(cornerFrame(player), 0.46, side * 0.085);
        this.bumpers.push(
          new PopBumper(this.world, `pop-${player}-${side}`, {
            x: p.x,
            y: crownHeight(p.x, p.z) + 0.025,
            z: p.z,
          }),
        );
      }
    for (const [x, z] of [
      [-0.12, -0.09],
      [0.12, -0.09],
      [0.12, 0.09],
      [-0.12, 0.09],
    ])
      this.bumpers.push(
        new PopBumper(this.world, `pop-center-${x}-${z}`, {
          x,
          y: crownHeight(x, z) + 0.025,
          z,
        }),
      );
    this.spinners = players.map(
      (player) => new SpinnerRotor(this.world, player),
    );
    this.ramps = [];
    this.lockLanes = [];
    for (const player of players) {
      const sections = returnRampSections(player),
        lane = lockLaneLayout(sections, RETURN_RAMP_LAYOUT.width);
      const ramp = new ReturnRamp(this.world, player, RETURN_RAMP_LAYOUT, {
        from: lane.gapFrom,
        to: lane.gapTo,
        side: lane.side,
      });
      this.ramps.push(ramp);
      this.lockLanes.push(
        new RampLockHardware(
          this.world,
          lane,
          ramp.geometry.sections,
          RETURN_RAMP_LAYOUT.width,
        ),
      );
    }
    this.diverters = players.map(() => new Diverter());
    this.banks = players.map((player) => new DropBank(this.world, player));
    this.slings = players.flatMap((player) =>
      ([-1, 1] as const).map(
        (side) =>
          new Slingshot(this.world, `sling-${player}-${side}`, player, side),
      ),
    );
    this.kickers = [
      new SideKicker(this.world, -1, {
        ...(experimentalOutlane ? { switchBottom: 0.03 } : {}),
        pockets: pocketPads && !experimentalOutlane && !experimentalFeederCurb,
      }),
      new SideKicker(this.world, 1, {
        ...(experimentalOutlane ? { switchBottom: 0.03 } : {}),
        pockets: pocketPads && !experimentalOutlane && !experimentalFeederCurb,
      }),
      // The top and bottom perimeter midpoints are also low-slope rail
      // sections; give them the same sensed inward kick.
      new SideKicker(this.world, -1, {
        axis: "z",
        pockets: false,
        halfLength: 0.1,
        maxSpeed: 0.1,
        colliderFree: true,
        senseRadius: 0.02,
      }),
      new SideKicker(this.world, 1, {
        axis: "z",
        pockets: false,
        halfLength: 0.1,
        maxSpeed: 0.1,
        colliderFree: true,
        senseRadius: 0.02,
      }),
    ];
    this.lanes = players.map(
      (player) => new ShooterLane(this.world, player, true),
    );
    this.feeds = players.map(
      (player) =>
        new ShooterFeedLab(
          this.world,
          player,
          experimentalFeederCurb
            ? { lowerWallEnd: 0.395, outerCurb: true }
            : {},
        ),
    );
    this.serviceTrays = experimentalService
      ? players.map(
          (player) =>
            new ServiceTrayLab(
              this.world,
              player,
              this.feeds[player - 1],
              this.lanes[player - 1],
            ),
        )
      : [];
    this.serviceChutes = experimentalOverflow
      ? this.serviceTrays.map(
          (tray) => new ServiceChuteLab(new ServiceShieldPassageLab(tray)),
        )
      : [];
    this.serviceEnclosures = this.serviceChutes.map(
      (chute) => new ServiceChuteEnclosureLab(chute),
    );
    this.serviceOverflows = experimentalOverflow
      ? this.serviceTrays.map(
          (tray) =>
            new ServiceOverflowLab(tray, { u: 0.22, s: 0.36, h: 0.2235 }),
        )
      : [];
    this.flippers = players.flatMap((player) =>
      (["left", "right"] as const).flatMap((side) =>
        [false, true].map((upper) => ({
          id: `${player}-${side}-${upper ? "upper" : "lower"}`,
          player,
          side,
          upper,
          physics: new KinematicFlipper(
            this.world,
            cornerFrame(player),
            side,
            upper,
            microsteps,
          ),
        })),
      ),
    );
    this.rules = new SessionRules(
      practiceSeat,
      baseCount,
      seed,
      rotation,
      (featureId, ballId, tick) => {
        const bank = this.banks.find((bank) =>
          bank.targets.some((target) => target.id === featureId),
        );
        if (bank) {
          const result = bank.knock(featureId, tick);
          if (result.accepted)
            this.cue(
              "target",
              bank.targets
                .find((target) => target.id === featureId)!
                .body.translation().x,
              featureId,
            );
          if (result.bank) {
            this.locks[bank.player - 1].light(tick);
            this.cue(
              "bank",
              bank.targets
                .find((target) => target.id === featureId)!
                .body.translation().x,
              `bank-${bank.player}`,
            );
          }
          return {
            accepted: result.accepted,
            bonus: result.bank ? "bank" : undefined,
          };
        }
        // Multiball is scored once, when the second capture commits.
        if (this.lockControllers.some((lock) => lock.id === featureId))
          return true;
        // A ramp score is only emitted for a completed ordered passage.
        const ramp = this.ramps.find((ramp) => ramp.id === featureId);
        if (ramp) {
          this.cue("ramp", ramp.exit.x, featureId);
          return true;
        }
        const bumper = [...this.bumpers, ...this.slings].find(
            (b) => b.id === featureId,
          ),
          contact = this.bumperContacts.get(`${featureId}:${ballId}`);
        const fired = !!bumper && !!contact && bumper.fire(tick, contact);
        if (fired)
          this.cue(
            "impact",
            bumper.center.x,
            featureId,
            Math.min(1, contact.impulse / 0.2),
          );
        return fired;
      },
      (ballId) => {
        const ball = this.balls.get(ballId);
        for (const ramp of this.ramps) ramp.passages.cancel(ballId);
        if (ball) this.cue("drain", ball.physics.body.translation().x, ballId);
        if (ball?.lane && ball.launched) {
          this.rules.shooters.confirmClear(ball.lane, ball.id);
          this.lanes[ball.lane - 1].flap.requestOpen(false);
          this.laneProgress.delete(ball.id);
          ball.lane = null;
        }
      },
      (featureId, ballId, impulse, attribution) => {
        const spinner = this.spinners.find(
          (rotor) => `spinner-${rotor.player}` === featureId,
        );
        spinner?.logic.contact([
          { ballId, impulse, controller: attribution.controller },
        ]);
      },
      (featureId) => {
        const spinner = this.spinners.find(
          (rotor) => `spinner-${rotor.player}` === featureId,
        );
        if (!spinner) throw new Error("Unknown spinner");
        const result = spinner.sample();
        if (result.toggle) this.diverters[spinner.player - 1].toggle();
        if (result.turns)
          this.cue(
            "spinner",
            spinner.body.translation().x,
            featureId,
            Math.min(1, result.turns / 3),
          );
        return result;
      },
    );
    this.locks = players.map(() => new LockCycle(this.rules.inventory));
    this.lockControllers = players.map(
      (player, i) =>
        new LockController(
          player,
          this.lockLanes[i],
          this.ramps[i],
          this.locks[i],
          this.rules,
        ),
    );
    for (let i = 0; i < baseCount; i++) {
      const seat = practiceSeat ?? ((i + 1) as PlayerId);
      this.rules.shooters.enqueue({
        ballId: `base-${i + 1}`,
        seat,
        readyTick: 0,
        reason: "opening",
      });
    }
    for (const seat of players) this.loadShooter(seat, 0);
    for (const lane of this.lanes) lane.flap.requestOpen(true);
    // Preflight the empty launch paths before placing the opening balls.
    for (let microstep = 0; microstep < 25 * microsteps; microstep++) {
      for (const lane of this.lanes) {
        lane.plunger.step();
        lane.flap.step(this.world.timestep, []);
      }
      this.world.step();
    }
    this.finishPendingLoads();
  }
  /** Call after the ready countdown; the first step releases the first opening ball. */
  start(): void {
    this.rules.match.start();
  }
  pause(): void {
    this.rules.match.pause();
    this.rules.shooters.cancelCharges();
    for (const action of this.actions) {
      action.left = false;
      action.right = false;
      action.launch = false;
    }
  }
  resume(): void {
    if (this.rules.match.phase !== "paused")
      throw new Error("Match is not paused");
    if (this.resumeBlockReason) {
      this.faultMessage = this.resumeBlockReason;
      return;
    }
    if (this.practiceSeat || this.rules.match.tick < MATCH_TICKS) {
      try {
        for (const pending of this.pendingFeeds.values())
          if (
            pending.controller.fault &&
            this.pendingSourceControllers.get(pending.serve.ballId) !==
              pending.controller
          )
            this.resumeFeedController(
              pending.controller,
              this.rules.match.tick,
            );
        for (const pending of this.pendingServices.values())
          if (
            pending.controller.fault &&
            this.pendingSourceControllers.get(pending.serve.ballId) !==
              pending.controller
          )
            this.resumeFeedController(
              pending.controller,
              this.rules.match.tick,
            );
      } catch (error) {
        if (this.clearingSourceControllers.size && error instanceof Error) {
          this.faultMessage = `Service clearance is still blocked: ${error.message}.`;
          return;
        }
        if (
          !(error instanceof Error) ||
          ![
            "Feed stroke requires physical restaging",
            "Service stroke requires physical restaging",
          ].includes(error.message)
        )
          throw error;
        this.faultMessage = `${error.message}. Reset practice or return to the lobby for service.`;
        return;
      }
    }
    this.rules.resume();
    this.cancelFeedsAtResults();
    this.acknowledgeFault();
  }
  private resumeFeedController(
    controller: ServiceController,
    tick: number,
  ): void {
    const failed = controller.replayState().failedPhase;
    if (
      this.clearingSourceControllers.has(controller) ||
      failed?.startsWith("clearing")
    )
      controller.clearAfterRemoval(tick);
    else controller.retry(tick);
  }
  acknowledgeFault(): void {
    this.faultMessage = null;
  }
  abandon() {
    // At the completed match boundary, Exit finalizes Results just like Resume.
    if (!this.practiceSeat && this.rules.match.tick >= MATCH_TICKS)
      this.acknowledgeFault();
    const result = this.rules.match.abandon();
    this.cancelFeedsAtResults();
    return result;
  }
  /** Development-only: recirculate an extra token for the pressure fixture. */
  debugExtra(seat: PlayerId): void {
    this.rules.debugExtra(seat, this.rules.match.tick);
  }
  setAction(player: PlayerId, action: keyof Actions, pressed: boolean): void {
    if (this.rules.match.phase !== "running") return;
    const state = this.actions[player - 1],
      previous = state[action];
    state[action] = pressed;
    if ((action === "left" || action === "right") && pressed && !previous)
      this.cue(
        "flipper",
        cornerFrame(player).origin.x,
        `${player}-${action}`,
        1,
        player,
      );
    if (action === "launch" && pressed && !previous)
      this.rules.shooters.charge(player, this.rules.match.tick);
    if (
      action === "launch" &&
      !pressed &&
      previous &&
      this.rules.shooters.finishCharge(player)
    )
      this.pendingManual[player - 1] = true;
  }
  get launchCount(): number {
    return this.releaseCount;
  }
  isBallFeeding(id: string): boolean {
    return [
      ...this.pendingFeeds.values(),
      ...this.pendingServices.values(),
    ].some((feed) => feed.serve.ballId === id);
  }
  get feederSearchSeats(): PlayerId[] {
    const searching = [...this.pendingFeeds, ...this.pendingServices]
      .filter(([, feed]) => feed.controller.searchRequested)
      .map(([seat]) => seat);
    for (const [id, tracking] of this.serviceSearches)
      if (tracking.searchAt !== null && this.serviceWaiting.has(id))
        searching.push(this.serviceWaiting.get(id)!);
    return [...new Set(searching)].sort((a, b) => a - b);
  }
  get releasedBallIds(): readonly string[] {
    return [...this.releasedIds];
  }
  getBallBodies(): readonly {
    id: string;
    body: RAPIER.RigidBody;
    controller: PlayerId | null;
  }[] {
    return [...this.balls.values()].map((b) => ({
      id: b.id,
      body: b.physics.body,
      controller: this.rules.reducer.attribution(b.id).controller,
    }));
  }
  /** Presentation telemetry from physical support contacts; never changes play. */
  surfaceMotion(): {
    id: string;
    x: number;
    speed: number;
    grounded: boolean;
    rolling: boolean;
  }[] {
    return [...this.balls.values()].map((ball) => {
      const position = ball.physics.body.translation();
      const velocity = ball.physics.body.linvel();
      const live = this.rules.inventory.get(ball.id).state === "live";
      let normal: { x: number; y: number; z: number } | null = null;
      let supportVelocity = { x: 0, y: 0, z: 0 };
      if (live)
        this.world.contactPairsWith(ball.physics.collider, (other) => {
          if (other.parent()?.isDynamic()) return;
          const contact = other.contactCollider(ball.physics.collider, 0);
          if (
            contact &&
            contact.distance <= 0 &&
            contact.normal1.y > 0.4 &&
            (!normal || contact.normal1.y > normal.y)
          ) {
            normal = contact.normal1;
            supportVelocity = other
              .parent()
              ?.velocityAtPoint(contact.point1) ?? { x: 0, y: 0, z: 0 };
          }
        });
      const n = normal as { x: number; y: number; z: number } | null;
      const relative = {
        x: velocity.x - supportVelocity.x,
        y: velocity.y - supportVelocity.y,
        z: velocity.z - supportVelocity.z,
      };
      const along = n
        ? relative.x * n.x + relative.y * n.y + relative.z * n.z
        : 0;
      const tangent = n
        ? {
            x: relative.x - along * n.x,
            y: relative.y - along * n.y,
            z: relative.z - along * n.z,
          }
        : { x: 0, y: 0, z: 0 };
      const speed = Math.hypot(tangent.x, tangent.y, tangent.z);
      const spin = ball.physics.body.angvel();
      const slip = n
        ? Math.hypot(
            tangent.x - BALL_RADIUS * (spin.y * n.z - spin.z * n.y),
            tangent.y - BALL_RADIUS * (spin.z * n.x - spin.x * n.z),
            tangent.z - BALL_RADIUS * (spin.x * n.y - spin.y * n.x),
          )
        : 0;
      return {
        id: ball.id,
        x: position.x,
        speed,
        grounded: n !== null,
        rolling: live && (!n || slip <= Math.max(0.03, speed * 0.6)),
      };
    });
  }
  /**
   * Detached diagnostics at a tick boundary. Rapier's internal solver caches
   * world settings, collider state and future mechanisms are not represented;
   * this is not a replay hash.
   */
  diagnosticState() {
    const byId = (
      [a]: readonly [string, unknown],
      [b]: readonly [string, unknown],
    ) => (a < b ? -1 : a > b ? 1 : 0);
    return {
      seed: this.seed,
      microsteps: this.microsteps,
      experimentalService: this.experimentalService,
      experimentalOverflow: this.experimentalOverflow,
      ...(this.experimentalFeederCurb ? { experimentalFeederCurb: true } : {}),
      ...(this.experimentalOutlane ? { experimentalOutlane: true } : {}),
      ...(this.experimentalOutlane
        ? {
            pendingOutlaneSump: [...this.pendingOutlaneSump]
              .sort(byId)
              .map(([id, pending]) => [id, { ...pending }] as const),
          }
        : {}),
      rules: this.rules.replayState(),
      locks: this.locks.map((lock) => lock.replayState()),
      balls: [...this.balls].sort(byId).map(([id, ball]) => ({
        id,
        lane: ball.lane,
        launched: ball.launched,
        body: replayBody(ball.physics.body),
      })),
      ballIterationOrder: [...this.balls.keys()],
      flippers: this.flippers.map((flipper) => ({
        id: flipper.id,
        player: flipper.player,
        side: flipper.side,
        upper: flipper.upper,
        state: flipper.physics.replayState(),
      })),
      spinners: this.spinners.map((spinner) => spinner.replayState()),
      ramps: this.ramps.map((ramp) => ramp.passages.replayState()),
      lockControllers: this.lockControllers.map((lock) => lock.replayState()),
      banks: this.banks.map((bank) => bank.replayState()),
      diverters: this.diverters.map((diverter) => diverter.replayState()),
      bumpers: this.bumpers.map((bumper) => bumper.replayState()),
      slings: this.slings.map((sling) => sling.replayState()),
      kickers: this.kickers.map((kicker) => kicker.replayState()),
      throatKickers: this.throatKickers.map((kicker) => kicker.replayState()),
      lanes: this.lanes.map((lane) => lane.replayState()),
      feeds: this.feeds.map((feed) => ({
        reservation: feed.reservationKind,
        gate: feed.gate.replayState(),
        pusher: feed.pusher.replayState(),
      })),
      serviceTrays: this.serviceTrays.map((tray) => ({
        gate: tray.gate.replayState(),
        entryGate: tray.entryGate.replayState(),
        stop: tray.stop.replayState(),
        pusher: tray.pusher.replayState(),
      })),
      serviceOverflows: this.serviceOverflows.map((pocket, index) => ({
        pocket: pocket.replayState(),
        walls: [
          this.serviceChutes[index].outerWall,
          ...this.serviceChutes[index].sideWalls,
        ].map((wall) => wall.replayState()),
      })),
      pendingFeeds: [...this.pendingFeeds]
        .sort(([a], [b]) => a - b)
        .map(([seat, feed]) => ({
          seat,
          serve:
            feed.serve.reason === "recovery"
              ? { ...feed.serve, attribution: { ...feed.serve.attribution } }
              : { ...feed.serve },
          controller: feed.controller.replayState(),
        })),
      pendingFeedOrder: [...this.pendingFeeds.keys()],
      pendingServices: [...this.pendingServices]
        .sort(([a], [b]) => a - b)
        .map(([seat, pending]) => ({
          seat,
          kind:
            pending.controller instanceof ServiceChuteControllerLab
              ? "overflow"
              : "primary",
          serve:
            pending.serve.reason === "recovery"
              ? {
                  ...pending.serve,
                  attribution: { ...pending.serve.attribution },
                }
              : { ...pending.serve },
          controller: pending.controller.replayState(),
        })),
      pendingServiceOrder: [...this.pendingServices.keys()],
      serviceWaiting: [...this.serviceWaiting].sort(byId),
      serviceOverflowWaiting: [...this.serviceOverflowWaiting].sort(),
      pendingServiceSources: [...this.pendingServiceSources].sort(byId),
      pendingSourceControllers: [...this.pendingSourceControllers]
        .sort(byId)
        .map(([id, controller]) => ({
          id,
          kind:
            controller instanceof ShooterFeedControllerLab
              ? "feed"
              : controller instanceof ServiceChuteControllerLab
                ? "overflow"
                : "service",
          seat:
            [...this.pendingFeeds, ...this.pendingServices].find(
              ([, entry]) => entry.controller === controller,
            )?.[0] ?? null,
        })),
      clearingSourceControllers: [...this.pendingFeeds, ...this.pendingServices]
        .filter(([, entry]) =>
          this.clearingSourceControllers.has(entry.controller),
        )
        .map(([seat, entry]) => ({ seat, id: entry.serve.ballId })),
      actions: this.actions.map((action) => ({ ...action })),
      practiceOpening: this.practiceOpening,
      openingQueuedTick: this.openingQueuedTick,
      pendingManual: [...this.pendingManual],
      pendingOpening: [...this.pendingOpening],
      blockedLaunchSince: [...this.blockedLaunchSince],
      pendingLoads: [...this.pendingLoads]
        .sort(([a], [b]) => a - b)
        .map(([seat, serve]) => ({
          seat,
          serve:
            serve.reason === "recovery"
              ? { ...serve, attribution: { ...serve.attribution } }
              : { ...serve },
        })),
      pendingLoadOrder: [...this.pendingLoads.keys()],
      searches: [...this.searches].sort(byId).map(([id, tracking]) => ({
        id,
        watch: tracking.watch.replayState(),
        cradle: tracking.cradle.replayState(),
        searchAt: tracking.searchAt,
      })),
      serviceSearches: [...this.serviceSearches]
        .sort(byId)
        .map(([id, tracking]) => ({
          id,
          watch: tracking.watch.replayState(),
          searchAt: tracking.searchAt,
        })),
      laneProgress: [...this.laneProgress]
        .sort(byId)
        .map(([id, progress]) => ({ id, ...progress })),
      blockedReturns: [...this.blockedReturns]
        .sort(byId)
        .map(([id, tick]) => ({ id, tick })),
      bumperContacts: [...this.bumperContacts].sort(byId).map(([id, c]) => ({
        id,
        ballId: c.ballId,
        point: { ...c.point },
        direction: { ...c.direction },
        impulse: c.impulse,
      })),
      faultMessage: this.faultMessage,
      resumeBlockReason: this.resumeBlockReason,
      releasedIds: [...this.releasedIds].sort(),
      releaseCount: this.releaseCount,
    };
  }
  step(): boolean {
    const completed = this.rules.step((tick, opening) => {
      for (const lock of this.locks) lock.advance(tick);
      if (opening && this.openingQueuedTick !== tick) {
        this.pendingOpening[opening - 1] = true;
        this.openingQueuedTick = tick;
      }
      if (this.practiceSeat && !this.practiceOpening) {
        this.pendingOpening[this.practiceSeat - 1] = true;
        this.practiceOpening = true;
      }
      if (this.experimentalService) this.resolveServiceSources(tick);
      if (this.rules.match.phase !== "running") return false;
      for (const seat of players) {
        this.loadShooter(seat, tick);
        if (this.rules.match.phase !== "running") return false;
        if (
          this.practiceSeat === seat &&
          this.practiceOpening &&
          this.rules.shooters.occupant(seat)?.reason === "opening" &&
          !this.rules.shooters.isLaunching(seat)
        )
          this.pendingOpening[seat - 1] = true;
        const automatic =
          this.pendingOpening[seat - 1] ||
          this.rules.shooters.autoDue(seat, tick);
        if (
          (automatic || this.pendingManual[seat - 1]) &&
          !this.rules.shooters.isLaunching(seat)
        ) {
          if (this.requestLaunch(seat, tick, automatic)) {
            this.pendingOpening[seat - 1] = false;
            this.pendingManual[seat - 1] = false;
            this.blockedLaunchSince[seat - 1] = null;
          } else if (this.rules.shooters.occupant(seat)) {
            this.blockedLaunchSince[seat - 1] ??= tick;
            if (tick - this.blockedLaunchSince[seat - 1]! >= 3600) {
              this.recoverBlockedShooter(seat, tick);
              return false;
            }
          }
        }
        const compression = this.rules.shooters.chargingCompression(seat, tick);
        if (compression !== null) {
          this.lanes[seat - 1].plunger.charge(compression);
          this.rules.shooters.recordCompression(seat, compression);
        }
      }
      for (const flipper of this.flippers)
        flipper.physics.setPressed(
          this.actions[flipper.player - 1][flipper.side],
        );
      const feedFaults = new Map<PlayerId, string>();
      for (let microstep = 0; microstep < this.microsteps; microstep++) {
        const previous = new Map(
          [...this.balls].map(([id, b]) => [id, b.physics.body.translation()]),
        );
        const previousVelocity = new Map(
          [...this.balls].map(([id, b]) => [id, b.physics.body.linvel()]),
        );
        for (const f of this.flippers) f.physics.advance();
        for (const lane of this.lanes) lane.plunger.step();
        const sweeps = [...this.balls.values()].map((ball) => {
          const p = ball.physics.body.translation(),
            v = ball.physics.body.linvel(),
            dt = this.world.timestep;
          return {
            from: p,
            to: { x: p.x + v.x * dt, y: p.y + v.y * dt, z: p.z + v.z * dt },
            radius: 0.0135,
          };
        });
        for (const lane of this.lanes)
          lane.flap.step(this.world.timestep, sweeps);
        const lockBalls = [...this.balls.values()].map((ball) => ({
          id: ball.id,
          body: ball.physics.body,
        }));
        for (const lock of this.lockLanes)
          lock.step(this.world.timestep, lockBalls);
        const feedBalls = [...this.balls.values()].map((ball) => ({
          id: ball.id,
          body: ball.physics.body,
          collider: ball.physics.collider,
        }));
        for (let i = 0; i < this.serviceOverflows.length; i++) {
          const pocket = this.serviceOverflows[i];
          pocket.synchronize(feedBalls);
          const seat = (i + 1) as PlayerId;
          const id = [...this.serviceOverflowWaiting].find(
            (candidate) => this.serviceWaiting.get(candidate) === seat,
          );
          const ball = id
            ? feedBalls.find((candidate) => candidate.id === id)
            : undefined;
          const active = this.pendingServices.get(seat);
          if (
            ball &&
            !(
              active?.controller instanceof ServiceChuteControllerLab &&
              active.serve.ballId === id
            ) &&
            !pocket.protects(ball)
          ) {
            try {
              pocket.reserve(ball);
            } catch (error) {
              if (
                !(error instanceof Error) ||
                ![
                  "Overflow pocket is reserved",
                  "Overflow ball is not safely held",
                ].includes(error.message)
              )
                throw error;
            }
          }
        }
        for (const [seat, pending] of this.pendingFeeds) {
          const previous = pending.controller.phase;
          pending.controller.beforeStep(this.world.timestep, tick, feedBalls);
          if (pending.controller.phase !== previous)
            this.cue(
              "gate",
              this.feeds[seat - 1].gate.body.translation().x,
              `feed-${seat}`,
              0.45,
            );
        }
        for (const pending of this.pendingServices.values())
          pending.controller.beforeStep(this.world.timestep, tick, feedBalls);
        for (const bank of this.banks)
          if (
            bank.step(
              tick,
              [...this.balls.values()].map((b) => b.physics.body.translation()),
            )
          )
            this.cue(
              "target-reset",
              bank.targets[0].body.translation().x,
              `reset-${bank.player}`,
              0.7,
            );
        this.world.step();
        this.finishPendingLoads();
        for (const [seat, pending] of this.pendingFeeds) {
          pending.controller.afterStep(this.world);
          if (pending.controller.phase === "aborted") {
            this.clearingSourceControllers.delete(pending.controller);
            this.pendingFeeds.delete(seat);
            continue;
          }
          if (pending.controller.fault) {
            if (
              this.pendingSourceControllers.get(pending.serve.ballId) ===
              pending.controller
            )
              continue;
            pending.controller.holdFaultTick(tick);
            feedFaults.set(seat, pending.controller.fault);
            continue;
          }
          if (pending.controller.phase === "done") {
            const loaded = this.rules.shooters.load(
              seat,
              tick,
              true,
              pending.serve.ballId,
            );
            if (!loaded || loaded.ballId !== pending.serve.ballId)
              throw new Error("Feed queue changed during physical transfer");
            this.rules.loadBase(loaded.ballId, seat);
            if (this.actions[seat - 1].launch)
              this.rules.shooters.charge(seat, tick);
            this.pendingFeeds.delete(seat);
          }
        }
        for (const [seat, pending] of this.pendingServices) {
          pending.controller.afterStep();
          if (pending.controller.phase === "aborted") {
            this.clearingSourceControllers.delete(pending.controller);
            this.pendingServices.delete(seat);
            continue;
          }
          if (pending.controller.fault) {
            if (
              this.pendingSourceControllers.get(pending.serve.ballId) ===
              pending.controller
            )
              continue;
            pending.controller.holdFaultTick(tick);
            feedFaults.set(seat, pending.controller.fault);
            continue;
          }
          if (pending.controller.phase === "done") {
            const loaded = this.rules.shooters.load(
              seat,
              tick,
              true,
              pending.serve.ballId,
            );
            if (!loaded || loaded.ballId !== pending.serve.ballId)
              throw new Error("Service queue changed during physical transfer");
            this.rules.loadBase(loaded.ballId, seat);
            if (this.actions[seat - 1].launch)
              this.rules.shooters.charge(seat, tick);
            this.serviceWaiting.delete(loaded.ballId);
            this.serviceOverflowWaiting.delete(loaded.ballId);
            this.pendingServices.delete(seat);
          }
        }
        const active = [...this.balls.values()].filter(
          (b) => this.rules.inventory.get(b.id).state === "live",
        );
        const contacts = collectFlipperImpulses(
          this.world,
          this.flippers.map((f) => ({
            id: f.id,
            player: f.player,
            colliders: f.physics.colliders,
          })),
          active.map((b) => ({ id: b.id, collider: b.physics.collider })),
        );
        const events: GameEvent[] = contacts.map((c, sequence) => ({
          kind: "flipper",
          priority: "flipper",
          tick,
          microstep,
          hitFraction: HIT_FRACTION_SCALE,
          featureId: c.flipperId,
          ballId: c.ballId,
          sequence,
          player: c.player,
          impulse: c.impulse,
        }));
        const outlaneDrains = new Map<string, PlayerId>();
        for (const ball of active)
          for (const seat of players) {
            const from = previous.get(ball.id)!,
              to = ball.physics.body.translation();
            const mainFraction = drainCrossing(from, to, seat);
            const outlaneFraction = this.experimentalOutlane
              ? outlaneCrossing(from, to, seat)
              : null;
            const fraction =
              mainFraction === null
                ? outlaneFraction
                : outlaneFraction === null
                  ? mainFraction
                  : Math.min(mainFraction, outlaneFraction);
            if (
              outlaneFraction !== null &&
              (mainFraction === null || outlaneFraction < mainFraction)
            )
              outlaneDrains.set(ball.id, seat);
            if (fraction !== null)
              events.push({
                kind: "drain",
                priority: "drain",
                tick,
                microstep,
                hitFraction: quantizeHitFraction(fraction),
                featureId: `drain-${seat}`,
                ballId: ball.id,
                sequence: 0,
                eventId: `${ball.id}-${tick}-${microstep}`,
                defending: seat,
              });
          }
        // A ball reserved for a lock is still on the ramp until it enters
        // the lock lane, and may yet complete an ordinary return.
        const onRamps = [...this.balls.values()].filter((b) =>
          ["live", "capturing"].includes(this.rules.inventory.get(b.id).state),
        );
        for (const ball of onRamps)
          for (const ramp of this.ramps)
            for (const crossing of ramp.crossings(
              previous.get(ball.id)!,
              ball.physics.body.translation(),
            )) {
              const completed = ramp.record(ball.id, crossing);
              const lock = this.lockControllers[ramp.player - 1];
              if (
                crossing.feature === "crest" &&
                !crossing.reverse &&
                this.rules.inventory.get(ball.id).state === "live"
              )
                lock.offer(ball.id, tick);
              // A shot too weak for the turn rolls back over the crest.
              if (crossing.feature === "crest" && crossing.reverse)
                lock.abandon(ball.id);
              if (!completed) continue;
              lock.abandon(ball.id);
              events.push({
                kind: "score",
                priority: "score",
                tick,
                microstep,
                hitFraction: quantizeHitFraction(crossing.fraction),
                featureId: ramp.id,
                ballId: ball.id,
                sequence: 0,
                eventId: `${ramp.id}:${ball.id}:${tick}:${microstep}`,
                feature: "ramp",
              });
            }
        // A ball past the crest that touches the playfield outside the
        // ramp's outline has left the ramp (the return's lower end meets the
        // crown, so contact inside it is normal): that passage can no
        // longer complete, and only a new entry starts another.
        for (const ball of onRamps)
          for (const ramp of this.ramps) {
            const stage = ramp.passages.stage(ball.id);
            if (stage === null || stage === "entry") continue;
            let touching = false;
            this.world.contactPair(
              this.crownCollider,
              ball.physics.collider,
              (manifold) => {
                for (let i = 0; i < manifold.numContacts(); i++)
                  touching ||= manifold.contactDist(i) < CROWN_TOUCH;
              },
            );
            if (touching && !ramp.covers(ball.physics.body.translation())) {
              ramp.passages.cancel(ball.id);
              this.lockControllers[ramp.player - 1].abandon(ball.id);
            }
          }
        const lockBodies = [...this.balls.values()].map((b) => ({
          id: b.id,
          body: b.physics.body,
        }));
        for (const lock of this.lockControllers) {
          const result = lock.step(tick, lockBodies, previous);
          if (result.captured)
            this.cue("gate", lock.hardware.flap.body.translation().x, lock.id);
          if (result.multiball) {
            events.push({
              kind: "score",
              priority: "score",
              tick,
              microstep,
              hitFraction: quantizeHitFraction(1),
              featureId: lock.id,
              ballId: result.multiball,
              sequence: 0,
              eventId: `${lock.id}:${result.multiball}:${tick}:${microstep}`,
              feature: "multiball",
            });
            this.cue("bank", lock.hardware.flap.body.translation().x, lock.id);
          }
        }
        this.bumperContacts.clear();
        for (const bumper of this.bumpers)
          for (const contact of bumper.contacts(
            this.world,
            active.map((b) => ({
              id: b.id,
              body: b.physics.body,
              collider: b.physics.collider,
              motion: {
                from: previous.get(b.id)!,
                velocity: previousVelocity.get(b.id)!,
                dt: this.world.timestep,
              },
            })),
          )) {
            this.bumperContacts.set(`${bumper.id}:${contact.ballId}`, contact);
            events.push({
              kind: "score",
              priority: "score",
              tick,
              microstep,
              hitFraction: HIT_FRACTION_SCALE,
              featureId: bumper.id,
              ballId: contact.ballId,
              sequence: 0,
              eventId: `${bumper.id}:${contact.ballId}:${tick}:${microstep}`,
              feature: "pop",
            });
          }
        for (const sling of this.slings)
          for (const contact of sling.contacts(
            this.world,
            active.map((b) => ({
              id: b.id,
              body: b.physics.body,
              collider: b.physics.collider,
              motion: {
                from: previous.get(b.id)!,
                velocity: previousVelocity.get(b.id)!,
                dt: this.world.timestep,
              },
            })),
          )) {
            this.bumperContacts.set(`${sling.id}:${contact.ballId}`, contact);
            events.push({
              kind: "score",
              priority: "score",
              tick,
              microstep,
              hitFraction: HIT_FRACTION_SCALE,
              featureId: sling.id,
              ballId: contact.ballId,
              sequence: 0,
              eventId: `${sling.id}:${contact.ballId}:${tick}:${microstep}`,
              feature: "sling",
            });
          }
        for (const bank of this.banks)
          for (const contact of bank.contacts(
            this.world,
            active.map((b) => ({ id: b.id, collider: b.physics.collider })),
          ))
            events.push({
              kind: "score",
              priority: "score",
              tick,
              microstep,
              hitFraction: HIT_FRACTION_SCALE,
              featureId: contact.featureId,
              ballId: contact.ballId,
              sequence: 0,
              eventId: `${contact.featureId}:${contact.ballId}:${tick}:${microstep}`,
              feature: "target",
            });
        for (const spinner of this.spinners) {
          const featureId = `spinner-${spinner.player}`;
          for (const contact of spinner.contacts(
            this.world,
            active.map((b) => ({ id: b.id, collider: b.physics.collider })),
          ))
            events.push({
              kind: "rotor-contact",
              priority: "score",
              tick,
              microstep,
              hitFraction: HIT_FRACTION_SCALE,
              featureId,
              ballId: contact.ballId,
              sequence: 0,
              impulse: contact.impulse,
            });
          // Gameplay ball IDs are ASCII. This sentinel orders the rotor sample
          // after all same-bucket contacts without moving it to a later bucket.
          events.push({
            kind: "rotor-step",
            priority: "score",
            tick,
            microstep,
            hitFraction: HIT_FRACTION_SCALE,
            featureId,
            ballId: "\uffff",
            sequence: 0,
          });
        }
        this.rules.reducer.reduce(events);
        for (const [id, seat] of outlaneDrains) {
          const state = this.rules.inventory.get(id).state;
          if (state === "trough" || state === "retired")
            this.pendingOutlaneSump.set(id, { seat, since: tick });
        }
        for (const [id, pending] of this.pendingOutlaneSump) {
          const ball = this.balls.get(id);
          if (
            ball &&
            outlaneInsideSump(ball.physics.body.translation(), pending.seat)
          )
            this.pendingOutlaneSump.delete(id);
        }
        // Retired extra balls still travel through the visible drain and sump.
        // Remove their body only after the entire sphere is under the cover.
        for (const [id, ball] of this.balls) {
          if (
            this.rules.inventory.get(id).state === "retired" &&
            !this.pendingOutlaneSump.has(id) &&
            this.returnHidden(ball.physics.body)
          ) {
            this.world.removeRigidBody(ball.physics.body);
            this.balls.delete(id);
            this.searches.delete(id);
            this.laneProgress.delete(id);
          }
        }
        const liveBalls = active
          .filter((b) => this.rules.inventory.get(b.id).state === "live")
          .map((b) => ({
            id: b.id,
            body: b.physics.body,
            collider: b.physics.collider,
          }));
        for (const kicker of this.kickers)
          kicker.step(this.world, tick, liveBalls);
        for (const kicker of this.throatKickers) kicker.step(tick, liveBalls);
        for (const ball of this.balls.values())
          if (
            ball.lane &&
            ball.launched &&
            !this.pendingServiceSources.has(ball.id)
          ) {
            const frame = cornerFrame(ball.lane),
              p = ball.physics.body.translation();
            const u =
              (p.x - frame.origin.x) * frame.inward.x +
              (p.y - frame.origin.y) * frame.inward.y +
              (p.z - frame.origin.z) * frame.inward.z;
            if (u >= 0.46) {
              this.rules.shooters.confirmClear(ball.lane, ball.id);
              this.lanes[ball.lane - 1].flap.requestOpen(false);
              this.laneProgress.delete(ball.id);
              ball.lane = null;
            }
          }
      }
      this.checkShooters(tick);
      if (this.rules.match.phase === "running") this.checkLiveBalls(tick);
      if (this.rules.match.phase === "running") this.checkServiceWaiting(tick);
      if (this.rules.match.phase === "running")
        for (const [id, pending] of this.pendingOutlaneSump)
          if (
            this.rules.inventory.get(id).state === "retired" &&
            tick - pending.since >= 3600
          ) {
            this.resumeBlockReason = `Retired ball ${id} did not reach the outlane sump. Reset practice or return to the lobby for service.`;
            this.faultMessage = this.resumeBlockReason;
            this.pause();
            break;
          }
      if (feedFaults.size) {
        // Finish the complete tick and its event buckets before pausing. A
        // resume must never replay a partially reduced physics tick.
        const canRecover =
          this.experimentalService &&
          this.rules.match.phase === "running" &&
          !this.resumeBlockReason;
        if (canRecover) this.recoverFailedFeeds(tick);
        const details = [...feedFaults]
          .sort(([a], [b]) => a - b)
          .map(([seat, fault]) => `Shooter ${seat} feed stopped: ${fault}.`)
          .join(" ");
        this.faultMessage = [
          this.faultMessage,
          details,
          this.resumeBlockReason
            ? null
            : canRecover
              ? "Resume to clear held mechanisms and make room in service trays."
              : this.experimentalService
                ? "Resume to retry."
                : this.practiceSeat
                  ? "Reset practice or return to the lobby for service."
                  : "Return to the lobby for service.",
        ]
          .filter(Boolean)
          .join(" ");
        this.pause();
        return;
      }
    });
    this.cancelFeedsAtResults();
    return completed;
  }
  private cancelFeedsAtResults(): void {
    if (this.rules.match.phase === "results") {
      for (const [seat, pending] of this.pendingFeeds) {
        pending.controller.cancel();
        this.rules.shooters.releaseHead(seat, pending.serve.ballId);
      }
      this.pendingFeeds.clear();
      for (const [seat, pending] of this.pendingServices) {
        pending.controller.cancel();
        this.rules.shooters.releaseHead(seat, pending.serve.ballId);
      }
      this.pendingServices.clear();
      this.clearingSourceControllers.clear();
      const retired = new Set(
        this.rules.inventory
          .replayState()
          .tokens.filter((token) => token.state === "retired")
          .map((token) => token.id),
      );
      for (const [id, seat] of this.serviceWaiting) {
        if (!retired.has(id)) continue;
        this.serviceWaiting.delete(id);
        this.serviceSearches.delete(id);
        if (this.serviceOverflowWaiting.delete(id)) {
          const pocket = this.serviceOverflows[seat - 1];
          if (pocket?.replayState().heldId === id) pocket.release(id);
        }
      }
      // Results freezes physics. Keep any visible unlaunched extra in place
      // instead of making it disappear when its inventory token is retired.
    }
  }
  dispose(): void {
    this.disposeWorld();
    this.balls.clear();
    this.pendingOutlaneSump.clear();
  }
  private loadShooter(seat: PlayerId, tick: number): void {
    const lane = this.lanes[seat - 1];
    const next = this.rules.shooters.next(seat);
    if (
      this.experimentalService &&
      next?.reason === "recovery" &&
      !this.balls.has(next.ballId)
    ) {
      const destination = this.selectServiceSeat(seat, next.ballId);
      if (destination !== seat) {
        if (!this.rules.shooters.moveRecovery(next.ballId, destination))
          throw new Error("Recovery queue changed while reassigning service");
        this.stageServiceBall(next.ballId, destination);
        return;
      }
      this.stageServiceBall(next.ballId, seat);
    }
    if (
      !lane.plunger.readyToCharge ||
      this.pendingFeeds.has(seat) ||
      this.pendingServices.has(seat)
    )
      return;
    const frame = cornerFrame(seat);
    const clear =
      !this.pendingLoads.has(seat) &&
      ![...this.balls.values()].some((b) => {
        const p = b.physics.body.translation(),
          dx = p.x - frame.origin.x,
          dy = p.y - frame.origin.y,
          dz = p.z - frame.origin.z;
        const u =
            dx * frame.inward.x + dy * frame.inward.y + dz * frame.inward.z,
          s = dx * frame.right.x + dy * frame.right.y + dz * frame.right.z,
          h = dx * frame.normal.x + dy * frame.normal.y + dz * frame.normal.z;
        return (
          b.lane === seat ||
          (u > 0.02 &&
            u < 0.44 &&
            Math.abs(s - lane.side * 0.26) < 0.05 &&
            h > -0.02 &&
            h < 0.09)
        );
      });
    const oldBall = next ? this.balls.get(next.ballId) : undefined;
    if (this.experimentalService && next?.reason === "recovery") {
      if (
        !oldBall ||
        this.serviceWaiting.get(next.ballId) !== seat ||
        !clear ||
        tick < next.readyTick ||
        !this.feedPathClear(seat, next.ballId)
      )
        return;
      const p = oldBall.physics.body.translation(),
        v = oldBall.physics.body.linvel();
      const tray = this.serviceTrays[seat - 1],
        start = tray.ballStart;
      const overflow = this.serviceOverflowWaiting.has(next.ballId);
      if (
        (!overflow &&
          (Math.hypot(p.x - start.x, p.y - start.y, p.z - start.z) > 0.006 ||
            Math.hypot(v.x, v.y, v.z) > 0.05)) ||
        (overflow &&
          !this.serviceOverflows[seat - 1].protects({
            id: next.ballId,
            ...oldBall.physics,
          })) ||
        tray.gate.openness > 0.001 ||
        this.feeds[seat - 1].reservationKind !== null
      )
        return;
      const controller = overflow
        ? new ServiceChuteControllerLab(
            this.serviceOverflows[seat - 1],
            this.serviceEnclosures[seat - 1],
            this.serviceOverflows,
          )
        : new ServiceTrayControllerLab(tray, this.serviceOverflows);
      this.rules.shooters.reserveHead(seat, next.ballId);
      try {
        controller.begin({ id: next.ballId, ...oldBall.physics }, tick);
      } catch (error) {
        try {
          controller.rollbackUnsteppedStart();
        } catch (rollbackError) {
          if (
            !(controller instanceof ServiceChuteControllerLab
              ? controller.ownsFeedLease
              : this.feeds[seat - 1].isOwnedBy(controller))
          )
            throw rollbackError;
          // A moved mechanism cannot be discarded: keep its existing ball,
          // queue pin and controller available for the guarded fault path.
          controller.cancel();
          this.pendingServices.set(seat, { serve: next, controller });
          this.resumeBlockReason = `Service ${seat} moved during startup. Reset practice or return to the lobby for service.`;
          this.faultMessage = this.resumeBlockReason;
          this.pause();
          return;
        }
        this.rules.shooters.releaseHead(seat, next.ballId);
        throw error;
      }
      lane.plunger.charge(0.65);
      oldBall.lane = seat;
      this.serviceSearches.delete(next.ballId);
      this.pendingServices.set(seat, { serve: next, controller });
      return;
    }
    if (
      oldBall &&
      (this.pendingOutlaneSump.has(oldBall.id) ||
        !this.returnHidden(oldBall.physics.body))
    ) {
      if (next && tick >= next.readyTick) {
        if (!this.blockedReturns.has(next.ballId))
          this.blockedReturns.set(next.ballId, tick);
        if (tick - this.blockedReturns.get(next.ballId)! >= 3600) {
          const p = oldBall.physics.body.translation();

          const { held, ruleFailed } = this.retireForService(
            next.ballId,
            seat,
            (destination) =>
              this.rules.recoverTrough(next.ballId, seat, tick, destination),
          );
          if (ruleFailed) return;
          this.recoveryLog.push({
            ballId: next.ballId,
            tick,
            position: { x: p.x, y: p.y, z: p.z },
            feature: `return-${seat}`,
            seed: this.seed,
          });
          this.blockedReturns.delete(next.ballId);
          this.faultMessage = held
            ? `Ball ${next.ballId} stalled in the return; waiting for an open service tray.`
            : `Ball ${next.ballId} stalled in the return; moved to the service queue.`;
          this.pause();
        }
      }
      return;
    }
    if (next) this.blockedReturns.delete(next.ballId);
    // Only the opening balls already in their troughs before countdown are
    // placed directly. Later balls emerge under the feed hood and enter the
    // lane by contact with the striker.
    if (this.rules.match.phase !== "ready") {
      if (
        !next ||
        !clear ||
        tick < next.readyTick ||
        this.feeds[seat - 1].reservationKind !== null ||
        !this.feedPathClear(seat, next.ballId)
      )
        return;
      const controller = new ShooterFeedControllerLab(
        this.feeds[seat - 1],
        seat,
        lane.plunger.body.collider(0),
      );
      this.rules.shooters.reserveHead(seat, next.ballId);
      let physics: ReturnType<typeof spawnSteelBall> | null = null;
      try {
        // Keep the old fully covered body until the replacement and its
        // controller have both started successfully.
        physics = spawnSteelBall(
          this.world,
          this.feeds[seat - 1].ballStart,
          BallSleep.Never,
        );
        controller.begin({ id: next.ballId, ...physics }, tick);
      } catch (error) {
        try {
          controller.rollbackUnsteppedStart();
        } catch (rollbackError) {
          if (!physics || !this.feeds[seat - 1].isOwnedBy(controller))
            throw rollbackError;
          // The old body is fully covered here. Retain the replacement and
          // controller under their lease if an actuator has actually moved.
          if (oldBall) this.world.removeRigidBody(oldBall.physics.body);
          this.rules.prepareTroughBall(next.ballId, seat);
          this.balls.set(next.ballId, {
            id: next.ballId,
            physics,
            lane: seat,
            launched: false,
          });
          lane.plunger.charge(0.65);
          controller.cancel();
          this.pendingFeeds.set(seat, { serve: next, controller });
          this.resumeBlockReason = `Feeder ${seat} moved during startup. Reset practice or return to the lobby for service.`;
          this.faultMessage = this.resumeBlockReason;
          this.pause();
          return;
        }
        if (physics?.body.isValid()) this.world.removeRigidBody(physics.body);
        this.rules.shooters.releaseHead(seat, next.ballId);
        throw error;
      }
      if (oldBall) this.world.removeRigidBody(oldBall.physics.body);
      this.cue(
        "trough",
        this.feeds[seat - 1].ballStart.x,
        `trough-${seat}`,
        0.55,
      );
      this.rules.prepareTroughBall(next.ballId, seat);
      this.balls.set(next.ballId, {
        id: next.ballId,
        physics,
        lane: seat,
        launched: false,
      });
      lane.plunger.charge(0.65);
      this.pendingFeeds.set(seat, { serve: next, controller });
      return;
    }
    const serve = this.rules.shooters.load(seat, tick, clear);
    if (!serve) return;
    const old = this.balls.get(serve.ballId);
    if (old) {
      this.world.removeRigidBody(old.physics.body);
      this.balls.delete(serve.ballId);
      this.pendingOutlaneSump.delete(serve.ballId);
    }
    lane.plunger.charge(0.65);
    this.pendingLoads.set(seat, serve);
  }
  /** Stage a recovered token only into an empty experimental service tray. */
  private stageServiceBall(id: string, seat: PlayerId): boolean {
    if (this.balls.has(id)) return false;
    const prepared = this.prepareServiceBall(id, seat);
    if (!prepared) return false;
    this.commitServiceBall(id, seat, prepared);
    return true;
  }
  /** Prepare the destination before retiring an existing source body. */
  private prepareServiceBall(
    id: string,
    seat: PlayerId,
    freshTick?: number,
  ): PreparedServiceBall | null {
    const primary = this.serviceTrayAvailable(seat, id);
    const overflow =
      !primary && this.serviceOverflowAvailable(seat, id, freshTick);
    if (!primary && !overflow) return null;
    const start = overflow
      ? this.serviceOverflows[seat - 1].ballStart
      : this.serviceTrays[seat - 1].ballStart;
    const physics = spawnSteelBall(this.world, start, BallSleep.Never);
    if (overflow) {
      try {
        this.serviceOverflows[seat - 1].reserve({ id, ...physics });
      } catch (error) {
        this.world.removeRigidBody(physics.body);
        throw error;
      }
    }
    return { physics, overflow };
  }
  private commitServiceBall(
    id: string,
    seat: PlayerId,
    prepared: PreparedServiceBall,
  ): void {
    this.balls.set(id, {
      id,
      physics: prepared.physics,
      lane: null,
      launched: false,
    });
    this.serviceWaiting.set(id, seat);
    if (prepared.overflow) this.serviceOverflowWaiting.add(id);
    else this.serviceOverflowWaiting.delete(id);
    this.serviceSearches.set(id, {
      watch: new BallSearchWatch(),
      searchAt: null,
    });
  }
  private discardPreparedServiceBall(
    id: string,
    seat: PlayerId,
    prepared: PreparedServiceBall,
  ): void {
    try {
      if (prepared.overflow) {
        const pocket = this.serviceOverflows[seat - 1];
        if (pocket.replayState().heldId === id) pocket.release(id);
      }
    } finally {
      if (prepared.physics.body.isValid())
        this.world.removeRigidBody(prepared.physics.body);
    }
  }
  private serviceTrayAvailable(seat: PlayerId, excluded: string): boolean {
    if (
      !this.experimentalService ||
      [...this.serviceWaiting.values()].includes(seat) ||
      this.feeds[seat - 1].reservationKind !== null
    )
      return false;
    const start = this.serviceTrays[seat - 1].ballStart;
    return ![...this.balls.values()].some(({ id, physics }) => {
      if (id === excluded) return false;
      const p = physics.body.translation(),
        v = physics.body.linvel();
      return sweptBox(
        {
          from: p,
          to: { x: p.x + 0.25 * v.x, y: p.y + 0.25 * v.y, z: p.z + 0.25 * v.z },
          radius: 0.0185,
        },
        { x: start.x - 0.0135, y: start.y - 0.0135, z: start.z - 0.0135 },
        { x: start.x + 0.0135, y: start.y + 0.0135, z: start.z + 0.0135 },
      );
    });
  }
  private serviceOverflowAvailable(
    seat: PlayerId,
    excluded: string,
    freshTick?: number,
  ): boolean {
    if (
      !this.experimentalOverflow ||
      [...this.serviceOverflowWaiting].some(
        (id) => this.serviceWaiting.get(id) === seat,
      ) ||
      this.feeds[seat - 1].reservationKind !== null
    )
      return false;
    const pocket = this.serviceOverflows[seat - 1];
    const primary = [...this.serviceWaiting].find(
      ([id, assigned]) =>
        assigned === seat && !this.serviceOverflowWaiting.has(id),
    )?.[0];
    if (
      primary &&
      this.rules.shooters.reservedHead(seat) !== primary &&
      (freshTick === undefined
        ? (this.rules.shooters.compareQueued(excluded, primary) ?? 0)
        : (this.rules.shooters.compareProspective(freshTick, primary) ?? 0)) < 0
    )
      return false;
    if (!pocket.gate.closedForProtection || !pocket.pusher.safeForGateClosure)
      return false;
    const start = pocket.ballStart;
    return ![...this.balls.values()].some(({ id, physics }) => {
      if (id === excluded) return false;
      const p = physics.body.translation(),
        v = physics.body.linvel();
      return sweptBox(
        {
          from: p,
          to: { x: p.x + 0.25 * v.x, y: p.y + 0.25 * v.y, z: p.z + 0.25 * v.z },
          radius: 0.0185,
        },
        { x: start.x - 0.0135, y: start.y - 0.0135, z: start.z - 0.0135 },
        { x: start.x + 0.0135, y: start.y + 0.0135, z: start.z + 0.0135 },
      );
    });
  }
  private selectServiceSeat(preferred: PlayerId, excluded: string): PlayerId {
    return this.availableServiceSeat(preferred, excluded) ?? preferred;
  }
  private availableServiceSeat(
    preferred: PlayerId,
    excluded: string,
    freshTick?: number,
  ): PlayerId | null {
    if (!this.experimentalService) return preferred;
    const order = [preferred, ...players.filter((seat) => seat !== preferred)];
    return (
      order.find((seat) => this.serviceTrayAvailable(seat, excluded)) ??
      order.find((seat) =>
        this.serviceOverflowAvailable(seat, excluded, freshTick),
      ) ??
      null
    );
  }
  private retireForService(
    id: string,
    preferred: PlayerId,
    applyRules?: (destination: PlayerId) => void,
    freshTick?: number,
  ): { destination: PlayerId; held: boolean; ruleFailed?: true } {
    const ball = this.balls.get(id);
    if (!ball) throw new Error("Missing service source");
    // A recovered ball keeps its ID; it must not resume a ramp passage.
    for (const ramp of this.ramps) ramp.passages.cancel(id);
    const available = this.availableServiceSeat(preferred, id, freshTick);
    let held = this.experimentalService && available === null;
    let prepared: PreparedServiceBall | null = null;
    if (this.experimentalService && !held) {
      try {
        prepared = this.prepareServiceBall(id, available!, freshTick);
      } catch {
        prepared = null;
      }
      if (!prepared) held = true;
    }
    const destination = held ? preferred : (available ?? preferred);
    let rollbackRules: (() => void) | null = null;
    try {
      if (applyRules) rollbackRules = this.rules.recoveryCheckpoint();
      applyRules?.(destination);
    } catch (error) {
      let restored = true;
      try {
        rollbackRules?.();
      } catch {
        restored = false;
      }
      try {
        if (prepared)
          this.discardPreparedServiceBall(id, destination, prepared);
      } catch {
        restored = false;
      }
      const message = `Recovery state could not be committed: ${error instanceof Error ? error.message : String(error)}.`;
      this.resumeBlockReason = restored
        ? null
        : `${message} Reset practice or return to the lobby for service.`;
      this.faultMessage =
        this.resumeBlockReason ?? `${message} Resume to retry.`;
      this.pause();
      return { destination, held: true, ruleFailed: true };
    }
    if (held) {
      this.pendingServiceSources.set(id, preferred);
      return { destination, held: true };
    }
    const wasOverflow = this.serviceOverflowWaiting.has(id);
    this.world.removeRigidBody(ball.physics.body);
    this.balls.delete(id);
    this.pendingOutlaneSump.delete(id);
    this.serviceWaiting.delete(id);
    this.serviceOverflowWaiting.delete(id);
    this.serviceSearches.delete(id);
    if (prepared) this.commitServiceBall(id, destination, prepared);
    if (wasOverflow)
      for (const pocket of this.serviceOverflows)
        pocket.synchronize(
          [...this.balls.values()].map((b) => ({ id: b.id, ...b.physics })),
        );
    return { destination, held: false };
  }
  private resolveServiceSources(tick: number): void {
    for (const [id, preferred] of this.pendingServiceSources) {
      const controller = this.pendingSourceControllers.get(id);
      controller?.holdFaultTick(tick);
      const destination = this.availableServiceSeat(preferred, id);
      if (destination === null) continue;
      const ball = this.balls.get(id);
      if (!ball || !ball.physics.body.isValid())
        throw new Error("Missing waiting service source");
      let prepared: PreparedServiceBall | null;
      try {
        prepared = this.prepareServiceBall(id, destination);
      } catch {
        continue;
      }
      if (!prepared) continue;
      let moved: boolean;
      let rollbackQueue: (() => void) | null = null;
      try {
        rollbackQueue = this.rules.shooters.recoveryCheckpoint();
        moved = this.rules.shooters.moveRecovery(id, destination);
        if (!moved) {
          rollbackQueue();
          this.discardPreparedServiceBall(id, destination, prepared);
        }
      } catch (error) {
        let restored = true;
        try {
          rollbackQueue?.();
        } catch {
          restored = false;
        }
        try {
          this.discardPreparedServiceBall(id, destination, prepared);
        } catch {
          restored = false;
        }
        const message = `Service queue move failed: ${error instanceof Error ? error.message : String(error)}.`;
        this.resumeBlockReason = restored
          ? null
          : `${message} Reset practice or return to the lobby for service.`;
        this.faultMessage =
          this.resumeBlockReason ?? `${message} Resume to retry.`;
        this.pause();
        return;
      }
      if (!moved) continue;
      const wasOverflow = this.serviceOverflowWaiting.has(id);
      this.world.removeRigidBody(ball.physics.body);
      this.balls.delete(id);
      this.pendingOutlaneSump.delete(id);
      this.serviceWaiting.delete(id);
      this.serviceOverflowWaiting.delete(id);
      this.serviceSearches.delete(id);
      this.commitServiceBall(id, destination, prepared);
      if (wasOverflow)
        for (const pocket of this.serviceOverflows)
          pocket.synchronize(
            [...this.balls.values()].map((b) => ({ id: b.id, ...b.physics })),
          );
      this.pendingServiceSources.delete(id);
      this.pendingSourceControllers.delete(id);
      if (controller) {
        this.clearingSourceControllers.add(controller);
        try {
          controller.clearAfterRemoval(tick);
        } catch (error) {
          this.faultMessage = `Service clearance stopped: ${error instanceof Error ? error.message : String(error)}.`;
          this.pause();
          return;
        }
      }
    }
  }
  /** Retire a jammed feeder body, then clear its actuators under the lease. */
  private recoverFailedFeeds(tick: number): void {
    for (const [seat, pending] of [
      ...this.pendingFeeds,
      ...this.pendingServices,
    ]) {
      if (!pending.controller.fault) continue;
      if (this.clearingSourceControllers.has(pending.controller)) continue;
      const failed = pending.controller.replayState().failedPhase;
      // The old target has already been replaced; never retire that new body
      // for a later obstruction while the old hardware is being cleared.
      if (failed?.startsWith("clearing")) continue;
      const id = pending.serve.ballId;
      const ball = this.balls.get(id);
      if (!ball || this.rules.inventory.get(id).state !== "trough") continue;
      const p = ball.physics.body.translation();

      const { held, ruleFailed } = this.retireForService(
        id,
        seat,
        (destination) => this.rules.recoverTrough(id, seat, tick, destination),
      );
      if (ruleFailed) return;
      this.recoveryLog.push({
        ballId: id,
        tick,
        position: { x: p.x, y: p.y, z: p.z },
        feature: `feed-${seat}`,
        seed: this.seed,
      });
      if (!held) {
        this.clearingSourceControllers.add(pending.controller);
        try {
          pending.controller.clearAfterRemoval(tick);
        } catch (error) {
          this.faultMessage = `Service clearance stopped: ${error instanceof Error ? error.message : String(error)}.`;
          this.pause();
        }
      } else this.pendingSourceControllers.set(id, pending.controller);
    }
  }
  private checkServiceWaiting(tick: number): void {
    for (const [id, seat] of this.serviceWaiting) {
      if (this.pendingServices.has(seat) || this.pendingServiceSources.has(id))
        continue;
      const ball = this.balls.get(id),
        tracking = this.serviceSearches.get(id);
      if (!ball || !tracking) continue;
      const p = ball.physics.body.translation(),
        v = ball.physics.body.linvel();
      const queued = this.rules.shooters.next(seat);
      const awaitingTurn = queued?.ballId !== id || tick < queued.readyTick;
      const due = tracking.watch.sample(
        p,
        Math.hypot(v.x, v.y, v.z),
        false,
        awaitingTurn,
      );
      if (!due) {
        tracking.searchAt = null;
        continue;
      }
      tracking.searchAt ??= tick;
      if (tick - tracking.searchAt < 2400) continue;

      const { held, ruleFailed } = this.retireForService(
        id,
        seat,
        (destination) => this.rules.recoverTrough(id, seat, tick, destination),
      );
      if (ruleFailed) return;
      this.recoveryLog.push({
        ballId: id,
        tick,
        position: { x: p.x, y: p.y, z: p.z },
        feature: `service-${seat}`,
        seed: this.seed,
      });
      this.faultMessage = held
        ? `Ball ${id} stalled in service ${seat}; waiting for an open service tray.`
        : `Ball ${id} stalled in service ${seat}; moved to the service queue.`;
      this.pause();
      return;
    }
  }
  private feedPathClear(seat: PlayerId, excluded: string): boolean {
    const frame = cornerFrame(seat),
      side = this.lanes[seat - 1].side;
    const local = (p: { x: number; y: number; z: number }) => {
      const d = {
        x: p.x - frame.origin.x,
        y: p.y - frame.origin.y,
        z: p.z - frame.origin.z,
      };
      return {
        x: d.x * frame.inward.x + d.y * frame.inward.y + d.z * frame.inward.z,
        y: d.x * frame.normal.x + d.y * frame.normal.y + d.z * frame.normal.z,
        z:
          side *
          (d.x * frame.right.x + d.y * frame.right.y + d.z * frame.right.z),
      };
    };
    return [...this.balls.values()].every((ball) => {
      if (ball.id === excluded) return true;
      const p = ball.physics.body.translation(),
        v = ball.physics.body.linvel();
      return !sweptBox(
        {
          from: local(p),
          to: local({
            x: p.x + v.x * 0.25,
            y: p.y + v.y * 0.25,
            z: p.z + v.z * 0.25,
          }),
          radius: 0.0185,
        },
        { x: 0.15, y: -0.01, z: 0.29 },
        { x: 0.26, y: 0.12, z: 0.44 },
      );
    });
  }
  private checkLiveBalls(tick: number): void {
    for (const ball of [...this.balls.values()]) {
      if (ball.lane || this.rules.inventory.get(ball.id).state !== "live")
        continue;
      // A ball waiting at a lock stop is held on purpose; its controller
      // releases it on the lock's own deadlines.
      if (
        this.lockLanes.some((lane) =>
          lane.inLane(ball.physics.body.translation()),
        )
      ) {
        this.searches.delete(ball.id);
        continue;
      }
      const p = ball.physics.body.translation(),
        v = ball.physics.body.linvel(),
        speed = Math.hypot(v.x, v.y, v.z);
      let tracking = this.searches.get(ball.id);
      if (!tracking) {
        tracking = {
          watch: new BallSearchWatch(),
          cradle: new CradleWatch(),
          searchAt: null,
        };
        this.searches.set(ball.id, tracking);
      }
      let support: string | null = null;
      if (speed < 0.1)
        for (const flipper of this.flippers) {
          if (
            !this.actions[flipper.player - 1][flipper.side] ||
            flipper.physics.motion.angle < FLIPPER_STROKE * 0.9
          )
            continue;
          const f = flipper.physics.body.translation(),
            q = flipper.physics.body.rotation(),
            local = new THREE.Vector3(
              p.x - f.x,
              p.y - f.y,
              p.z - f.z,
            ).applyQuaternion(
              new THREE.Quaternion(q.x, q.y, q.z, q.w).invert(),
            );
          if (local.x < 0 || local.x > 0.055 || Math.abs(local.z) > 0.04)
            continue;
          let touching = false;
          for (const collider of flipper.physics.colliders)
            this.world.contactPair(
              collider,
              ball.physics.collider,
              (m, flipped) => {
                const normal = m.normal(),
                  upward = normal.y * (flipped ? -1 : 1);
                for (let i = 0; i < m.numContacts(); i++)
                  if (m.contactImpulse(i) > 0 && upward > 0.01) touching = true;
              },
            );
          if (touching) {
            support = flipper.id;
            break;
          }
        }
      const cradle = tracking.cradle.sample(p, speed, support),
        due = tracking.watch.sample(p, speed, false, cradle);
      if (!due) {
        tracking.searchAt = null;
        continue;
      }
      if (tracking.searchAt === null) tracking.searchAt = tick;
      if ((tick - tracking.searchAt) % 240 === 0) {
        const all = [...this.balls.values()];
        for (const device of [...this.bumpers, ...this.slings]) {
          const safe = all.every((other) => {
            if (other.id === ball.id) return true;
            const q = other.physics.body.translation();
            return (
              Math.hypot(
                q.x - device.center.x,
                q.y - device.center.y,
                q.z - device.center.z,
              ) > 0.12
            );
          });
          if (!safe) continue;
          const contact = device.searchContact(this.world, {
            id: ball.id,
            body: ball.physics.body,
            collider: ball.physics.collider,
          });
          if (contact && device.fire(tick, contact)) break;
        }
      }
      if (tick - tracking.searchAt >= 2400) {
        const preferred: PlayerId =
          p.z < 0 ? (p.x < 0 ? 1 : 2) : p.x < 0 ? 4 : 3;

        const { held, ruleFailed } = this.retireForService(
          ball.id,
          preferred,
          (destination) => this.rules.recover(ball.id, destination, tick),
          tick,
        );
        if (ruleFailed) return;
        this.recoveryLog.push({
          ballId: ball.id,
          tick,
          position: { x: p.x, y: p.y, z: p.z },
          feature: "live-search",
          seed: this.seed,
        });
        this.searches.delete(ball.id);
        this.faultMessage = held
          ? `Ball ${ball.id} was stuck; waiting for an open service tray.`
          : `Ball ${ball.id} was stuck; it has been moved to the service queue.`;
        this.pause();
        return;
      }
    }
  }
  private checkShooters(tick: number): void {
    for (const ball of [...this.balls.values()]) {
      if (this.pendingServiceSources.has(ball.id)) continue;
      if (!ball.lane || !ball.launched) continue;
      const state = this.rules.inventory.get(ball.id).state;
      if (state !== "live") {
        this.rules.shooters.confirmClear(ball.lane, ball.id);
        this.laneProgress.delete(ball.id);
        ball.lane = null;
        continue;
      }
      const frame = cornerFrame(ball.lane),
        p = ball.physics.body.translation();
      const u =
        (p.x - frame.origin.x) * frame.inward.x +
        (p.y - frame.origin.y) * frame.inward.y +
        (p.z - frame.origin.z) * frame.inward.z;
      const progress = this.laneProgress.get(ball.id)!;
      if (u > progress.best + 0.01) {
        progress.best = u;
        progress.last = tick;
      }
      if (tick - progress.last >= 3600) {
        const seat = ball.lane;

        const { held, ruleFailed } = this.retireForService(
          ball.id,
          seat,
          (destination) => {
            this.rules.shooters.removeForRecovery(seat, ball.id, false);
            this.rules.recover(ball.id, destination, tick);
          },
          tick,
        );
        if (ruleFailed) return;
        this.recoveryLog.push({
          ballId: ball.id,
          tick,
          position: { x: p.x, y: p.y, z: p.z },
          feature: `shooter-${seat}`,
          seed: this.seed,
        });
        this.laneProgress.delete(ball.id);
        this.faultMessage = held
          ? `Ball ${ball.id} stalled in shooter ${seat}; waiting for an open service tray.`
          : `Ball ${ball.id} stalled in shooter ${seat}; moved to the service queue.`;
        this.pause();
        return;
      }
      if (
        tick - progress.last >= 720 &&
        tick - progress.retry >= 240 &&
        u < 0.16 &&
        this.lanes[ball.lane - 1].plunger.readyToCharge
      ) {
        if (
          this.shooterPathClear(ball.lane, ball.id) &&
          this.lanes[ball.lane - 1].flap.openness > 0.999
        ) {
          this.rules.shooters.retry(ball.lane, ball.id, tick);
          progress.best = u;
          this.requestLaunch(ball.lane, tick, true);
          progress.retry = tick;
        }
      }
    }
  }
  private recoverBlockedShooter(seat: PlayerId, tick: number): void {
    const serve = this.rules.shooters.occupant(seat);
    const ball = serve ? this.balls.get(serve.ballId) : undefined;
    if (!serve || !ball) throw new Error("Missing blocked shooter ball");
    const p = ball.physics.body.translation();

    const { held, ruleFailed } = this.retireForService(
      ball.id,
      seat,
      (destination) =>
        this.rules.recoverShooter(ball.id, seat, tick, destination),
    );
    if (ruleFailed) return;
    this.recoveryLog.push({
      ballId: ball.id,
      tick,
      position: { x: p.x, y: p.y, z: p.z },
      feature: `shooter-${seat}`,
      seed: this.seed,
    });
    this.pendingManual[seat - 1] = false;
    this.pendingOpening[seat - 1] = false;
    this.blockedLaunchSince[seat - 1] = null;
    this.faultMessage = held
      ? `Ball ${ball.id} waited behind an obstructed shooter; waiting for an open service tray.`
      : `Ball ${ball.id} waited behind an obstructed shooter; moved to the service queue.`;
    this.pause();
  }
  private finishPendingLoads(): void {
    for (const [seat, serve] of this.pendingLoads) {
      const physics = spawnSteelBall(
        this.world,
        this.lanes[seat - 1].ballPosition(),
        BallSleep.Never,
      );
      this.balls.set(serve.ballId, {
        id: serve.ballId,
        physics,
        lane: seat,
        launched: false,
      });
      this.rules.loadBase(serve.ballId, seat);
    }
    this.pendingLoads.clear();
  }
  private requestLaunch(
    seat: PlayerId,
    tick: number,
    automatic: boolean,
  ): boolean {
    const occupant = this.rules.shooters.occupant(seat);
    if (!occupant || !this.balls.has(occupant.ballId)) return false;
    const flap = this.lanes[seat - 1].flap;
    if (!this.shooterPathClear(seat, occupant.ballId)) {
      flap.requestOpen(false);
      return false;
    }
    flap.requestOpen(true);
    if (flap.openness < 0.999) return false;
    const command = this.rules.shooters.release(seat, tick, automatic);
    if (!command) return false;
    const ball = this.balls.get(command.serve.ballId);
    if (!ball) throw new Error("Missing shooter ball");
    this.lanes[seat - 1].plunger.charge(command.compression);
    this.lanes[seat - 1].plunger.release();
    if (this.rules.inventory.get(ball.id).state === "shooter")
      this.rules.launchBase(
        ball.id,
        seat,
        command.serve.reason === "recovery"
          ? command.serve.attribution
          : command.serve.reason === "new-multiball"
            ? { controller: command.serve.controller, attackEligible: false }
            : undefined,
      );
    ball.launched = true;
    if (!this.laneProgress.has(ball.id))
      this.laneProgress.set(ball.id, { best: 0, last: tick, retry: tick });
    this.releasedIds.add(ball.id);
    this.releaseCount++;
    this.cue(
      "launch",
      this.lanes[seat - 1].plunger.body.translation().x,
      `shooter-${seat}`,
    );
    return true;
  }
  private shooterPathClear(seat: PlayerId, excluded: string): boolean {
    const frame = cornerFrame(seat),
      lane = this.lanes[seat - 1];
    return [...this.balls.values()].every((ball) => {
      if (ball.id === excluded) return true;
      const p = ball.physics.body.translation(),
        v = ball.physics.body.linvel();
      const coordinate = (x: number, y: number, z: number) => {
        const dx = x - frame.origin.x,
          dy = y - frame.origin.y,
          dz = z - frame.origin.z;
        return {
          x: dx * frame.inward.x + dy * frame.inward.y + dz * frame.inward.z,
          z: dx * frame.right.x + dy * frame.right.y + dz * frame.right.z,
          y: dx * frame.normal.x + dy * frame.normal.y + dz * frame.normal.z,
        };
      };
      const a = coordinate(p.x, p.y, p.z),
        b = coordinate(p.x + v.x * 0.25, p.y + v.y * 0.25, p.z + v.z * 0.25);
      return !sweptBox(
        { from: a, to: b, radius: BALL_RADIUS + 0.005 },
        { x: 0.02, y: 0.01, z: lane.side * 0.26 - 0.037 },
        { x: 0.44, y: 0.09, z: lane.side * 0.26 + 0.037 },
      );
    });
  }
}
