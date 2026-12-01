import RAPIER from "@dimforge/rapier3d-compat";
import type { PlayerId } from "../src/core/scoring";
import { RAISE_TIME_S } from "../src/physics/flipper";
import { GameSimulation } from "../src/simulation/game";
import {
  BALL_RADIUS,
  spawnSteelBall,
} from "../src/simulation/physics/crownWorld";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { crownHeight } from "../src/table/crown";

const players: PlayerId[] = [1, 2, 3, 4];
const launchUs = [0.58, 0.6, 0.62];
const lateralOffsets = [-0.08, 0.08];
const launchSpeed = 2;
const trialSeconds = 1;
const pressHoldSeconds = 0.2;
const impulseThreshold = 0.0025;
const redirectDistance = 0.03;
const pressLead = Number(process.env.ARRIVAL_PRESS_LEAD ?? RAISE_TIME_S - 0.03);
const action = process.env.ARRIVAL_ACTION ?? "both";
const targetOffset = Number(process.env.ARRIVAL_TARGET_OFFSET ?? 0);
if (!Number.isFinite(pressLead) || pressLead < 0 || pressLead > 1)
  throw new RangeError("Invalid experimental press lead");
if (!["left", "right", "both"].includes(action))
  throw new RangeError("Invalid experimental action");
if (!Number.isFinite(targetOffset) || Math.abs(targetOffset) > 0.3)
  throw new RangeError("Invalid experimental target offset");

interface Vector {
  x: number;
  y: number;
  z: number;
}

function dot(a: Vector, b: Vector): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function normalize(v: Vector): Vector {
  const length = Math.hypot(v.x, v.y, v.z);
  if (!Number.isFinite(length) || length <= 0)
    throw new Error("Invalid launch direction");
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

function round(value: number | null): number | null {
  return value === null ? null : Number(value.toFixed(6));
}

interface TrialResult {
  receiver: PlayerId;
  mode: "resting" | "timed";
  launchU: number;
  launchS: number;
  launchSpeed: number;
  inputPressTimeS: number | null;
  inputReleaseTimeS: number | null;
  upperZoneTimeS: number | null;
  lowerZoneTimeS: number | null;
  firstFlipperContactTimeS: number | null;
  lastFlipperContactTimeS: number | null;
  flipperContactSteps: number;
  maxStepImpulseNs: number;
  totalImpulseNs: number;
  maxImpulseFlipper: string | null;
  qualifyingContactTimeS: number | null;
  qualifyingInwardBeforeMps: number | null;
  qualifyingInwardAfterMps: number | null;
  redirect30mm: boolean;
  redirectTravelM: number;
}

function runTrial(
  receiver: PlayerId,
  launchU: number,
  launchS: number,
  pressTime: number | null,
): TrialResult {
  const game = new GameSimulation(null, 4, 144);
  try {
    const world = game.world;
    const frame = cornerFrame(receiver);
    const planar = cornerPoint(frame, launchU, launchS);
    const start = {
      x: planar.x,
      y: crownHeight(planar.x, planar.z) + BALL_RADIUS + 0.002,
      z: planar.z,
    };
    const ball = spawnSteelBall(world, start);
    const targetS = targetOffset * (receiver % 2 ? -1 : 1);
    const direction = normalize({
      x: -frame.inward.x * launchU + frame.right.x * (targetS - launchS),
      y: -frame.inward.y * launchU + frame.right.y * (targetS - launchS),
      z: -frame.inward.z * launchU + frame.right.z * (targetS - launchS),
    });
    ball.body.setLinvel(
      {
        x: direction.x * launchSpeed,
        y: direction.y * launchSpeed,
        z: direction.z * launchSpeed,
      },
      true,
    );

    const receiverFlippers = game.flippers.filter(
      (flipper) => flipper.player === receiver,
    );
    const receiverColliderHandles = new Set(
      receiverFlippers.flatMap((flipper) =>
        flipper.physics.colliders.map((collider) => collider.handle),
      ),
    );
    const steps = Math.round(trialSeconds / world.timestep);
    const pressStep =
      pressTime === null ? null : Math.round(pressTime / world.timestep);
    const holdSteps = Math.round(pressHoldSeconds / world.timestep);
    const releaseStep = pressStep === null ? null : pressStep + holdSteps;

    let upperZoneStep: number | null = null;
    let lowerZoneStep: number | null = null;
    let firstContactStep: number | null = null;
    let lastContactStep: number | null = null;
    let flipperContactSteps = 0;
    let maxStepImpulse = 0;
    let totalImpulse = 0;
    let maxImpulseFlipper: string | null = null;
    let qualifyingContactStep: number | null = null;
    let qualifyingInwardBefore: number | null = null;
    let qualifyingInwardAfter: number | null = null;
    let attempt: {
      origin: number;
      previous: number;
      flipper: string;
      step: number;
      before: number;
      after: number;
    } | null = null;
    let redirectTravel = 0;
    let redirect30mm = false;

    for (let step = 0; step < steps; step++) {
      const pressed =
        pressStep !== null &&
        releaseStep !== null &&
        step >= pressStep &&
        step < releaseStep;
      for (const flipper of game.flippers) {
        flipper.physics.setPressed(
          flipper.player === receiver &&
            pressed &&
            (action === "both" || flipper.side === action),
        );
        flipper.physics.advance();
      }
      const before = ball.body.linvel();
      world.step();
      const after = ball.body.linvel();
      const position = ball.body.translation();
      const offset = {
        x: position.x - frame.origin.x,
        y: position.y - frame.origin.y,
        z: position.z - frame.origin.z,
      };
      const u = dot(offset, frame.inward);
      if (upperZoneStep === null && u <= 0.35) upperZoneStep = step;
      if (lowerZoneStep === null && u <= 0.11) lowerZoneStep = step;

      let otherImpulse = 0;
      world.contactPairsWith(ball.collider, (other) => {
        if (receiverColliderHandles.has(other.handle)) return;
        world.contactPair(ball.collider, other, (manifold) => {
          for (let i = 0; i < manifold.numContacts(); i++)
            otherImpulse += Math.max(0, manifold.contactImpulse(i));
        });
      });
      const interrupted = otherImpulse > impulseThreshold;
      if (interrupted) {
        attempt = null;
        if (!redirect30mm) redirectTravel = 0;
      }

      let strongestStepImpulse = 0;
      let totalFlipperStepImpulse = 0;
      let strongestFlipper: string | null = null;
      for (const flipper of receiverFlippers) {
        let impulse = 0;
        for (const collider of flipper.physics.colliders)
          world.contactPair(collider, ball.collider, (manifold) => {
            for (let i = 0; i < manifold.numContacts(); i++)
              impulse += Math.max(0, manifold.contactImpulse(i));
          });
        if (impulse <= 0) continue;
        totalImpulse += impulse;
        totalFlipperStepImpulse += impulse;
        if (impulse > strongestStepImpulse) {
          strongestStepImpulse = impulse;
          strongestFlipper = flipper.id;
        }
      }
      if (strongestStepImpulse > 0) {
        flipperContactSteps++;
        if (strongestStepImpulse > impulseThreshold) lastContactStep = step;
        if (
          firstContactStep === null &&
          strongestStepImpulse > impulseThreshold
        )
          firstContactStep = step;
        if (strongestStepImpulse > maxStepImpulse) {
          maxStepImpulse = strongestStepImpulse;
          maxImpulseFlipper = strongestFlipper;
        }
        const inwardBefore = dot(before, frame.inward);
        const inwardAfter = dot(after, frame.inward);
        const otherFlippers =
          totalFlipperStepImpulse - strongestStepImpulse > impulseThreshold;
        if (otherFlippers) {
          attempt = null;
          if (!redirect30mm) redirectTravel = 0;
        }
        if (
          attempt &&
          strongestStepImpulse > impulseThreshold &&
          strongestFlipper !== attempt.flipper
        ) {
          attempt = null;
          if (!redirect30mm) redirectTravel = 0;
        }
        if (
          !interrupted &&
          !otherFlippers &&
          strongestStepImpulse > impulseThreshold &&
          inwardBefore < 0 &&
          inwardAfter > 0.1 &&
          inwardAfter - inwardBefore > 0.1
        ) {
          if (!attempt && strongestFlipper)
            attempt = {
              origin: u,
              previous: u,
              flipper: strongestFlipper,
              step,
              before: inwardBefore,
              after: inwardAfter,
            };
        }
      }
      if (attempt && !redirect30mm) {
        if (u < attempt.previous - 0.0001) {
          attempt = null;
          redirectTravel = 0;
        } else {
          attempt.previous = u;
          redirectTravel = Math.max(0, u - attempt.origin);
          if (redirectTravel >= redirectDistance) {
            redirect30mm = true;
            qualifyingContactStep = attempt.step;
            qualifyingInwardBefore = attempt.before;
            qualifyingInwardAfter = attempt.after;
          }
        }
      }
    }

    return {
      receiver,
      mode: pressTime === null ? "resting" : "timed",
      launchU,
      launchS,
      launchSpeed,
      inputPressTimeS: pressStep === null ? null : pressStep * world.timestep,
      inputReleaseTimeS:
        releaseStep === null ? null : releaseStep * world.timestep,
      upperZoneTimeS:
        upperZoneStep === null ? null : (upperZoneStep + 1) * world.timestep,
      lowerZoneTimeS:
        lowerZoneStep === null ? null : (lowerZoneStep + 1) * world.timestep,
      firstFlipperContactTimeS:
        firstContactStep === null
          ? null
          : (firstContactStep + 1) * world.timestep,
      lastFlipperContactTimeS:
        lastContactStep === null
          ? null
          : (lastContactStep + 1) * world.timestep,
      flipperContactSteps,
      maxStepImpulseNs: maxStepImpulse,
      totalImpulseNs: totalImpulse,
      maxImpulseFlipper,
      qualifyingContactTimeS:
        qualifyingContactStep === null
          ? null
          : (qualifyingContactStep + 1) * world.timestep,
      qualifyingInwardBeforeMps: qualifyingInwardBefore,
      qualifyingInwardAfterMps: qualifyingInwardAfter,
      redirect30mm,
      redirectTravelM: redirectTravel,
    };
  } finally {
    game.dispose();
  }
}

async function main(): Promise<void> {
  await RAPIER.init();
  const results: TrialResult[] = [];
  for (const receiver of players)
    for (const launchU of launchUs)
      for (const launchS of lateralOffsets) {
        const resting = runTrial(receiver, launchU, launchS, null);
        results.push(resting);
        // Use the actual resting-contact time as an exploratory timing cue;
        // changes in the moving flipper can alter the subsequent trajectory.
        const pressAt =
          resting.firstFlipperContactTimeS === null
            ? 0.2
            : Math.max(0, resting.firstFlipperContactTimeS - pressLead);
        results.push(runTrial(receiver, launchU, launchS, pressAt));
      }

  for (const result of results)
    console.log(
      JSON.stringify({
        ...result,
        inputPressTimeS: round(result.inputPressTimeS),
        inputReleaseTimeS: round(result.inputReleaseTimeS),
        upperZoneTimeS: round(result.upperZoneTimeS),
        lowerZoneTimeS: round(result.lowerZoneTimeS),
        firstFlipperContactTimeS: round(result.firstFlipperContactTimeS),
        lastFlipperContactTimeS: round(result.lastFlipperContactTimeS),
        maxStepImpulseNs: round(result.maxStepImpulseNs),
        totalImpulseNs: round(result.totalImpulseNs),
        qualifyingContactTimeS: round(result.qualifyingContactTimeS),
        qualifyingInwardBeforeMps: round(result.qualifyingInwardBeforeMps),
        qualifyingInwardAfterMps: round(result.qualifyingInwardAfterMps),
        redirectTravelM: round(result.redirectTravelM),
      }),
    );

  const byKey = new Map(
    results.map((result) => [
      `${result.receiver}:${result.launchU}:${result.launchS}:${result.mode}`,
      result,
    ]),
  );
  const comparison = {
    restingRedirects: results.filter(
      (result) => result.mode === "resting" && result.redirect30mm,
    ).length,
    timedRedirects: results.filter(
      (result) => result.mode === "timed" && result.redirect30mm,
    ).length,
    restingFalseTimedTrue: 0,
    restingTrueTimedFalse: 0,
    bothTrue: 0,
    bothFalse: 0,
  };
  for (const receiver of players)
    for (const launchU of launchUs)
      for (const launchS of lateralOffsets) {
        const resting = byKey.get(`${receiver}:${launchU}:${launchS}:resting`)!;
        const timed = byKey.get(`${receiver}:${launchU}:${launchS}:timed`)!;
        if (resting.redirect30mm && timed.redirect30mm) comparison.bothTrue++;
        else if (!resting.redirect30mm && !timed.redirect30mm)
          comparison.bothFalse++;
        else if (timed.redirect30mm) comparison.restingFalseTimedTrue++;
        else comparison.restingTrueTimedFalse++;
      }
  console.log(
    JSON.stringify({
      kind: "crossfire-arrival-scan-summary",
      candidatesPerMode:
        players.length * launchUs.length * lateralOffsets.length,
      trialSeconds,
      pressHoldSeconds,
      pressLead,
      action,
      targetOffset,
      impulseThreshold,
      redirectDistance,
      comparison,
      scope:
        "Direct local crown launches with passive game hardware and kinematic flipper motion only; timed presses are chosen from the matching resting trial. This does not prove upstream route reachability, real coil/driver behavior, release readiness, or scoring outcomes.",
    }),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
