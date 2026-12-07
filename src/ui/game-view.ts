import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GameSimulation } from "../simulation/game";
import { DiagnosticReplaySession } from "../simulation/diagnostic-replay";
import { browserReplayIdentity } from "../build-identity";
import type { ReplayV2 } from "../input/replay-v2";
import { downloadReplay } from "./download-replay";
import { openingOrder, type AbandonedMatch } from "../core/match";
import { frozenDrainMesh } from "../table/frozen-drain";
import { HALF_DEPTH, HALF_WIDTH } from "../table/crown";
import { cornerFrame, cornerPoint } from "../table/corners";
import { collaredHeight } from "../table/collared-height";
import {
  DRAIN_S_MAX,
  DRAIN_S_MIN,
  DRAIN_U_MAX,
  DRAIN_U_MIN,
} from "../table/drain-aperture";
import { hiddenBelowPlayfield } from "../physics/return-visibility";
import { FixedAccumulator } from "../core/accumulator";
import { TICKS_PER_SECOND, MATCH_TICKS } from "../core/clock";
import { InputObserver } from "../input/observer";
import {
  gamepadButtonPressed,
  type GamepadHysteresis,
} from "../input/bindings";
import { CommandQueue, type InputCommand } from "../input/commands";
import { MIN_COMPRESSION } from "../core/shooter";
import { deviceValue, parseDeviceValue } from "../input/seats";
import {
  COMPUTER_LEVEL_NAMES,
  ComputerPlayer,
  type ComputerLevel,
} from "../ai/computer-player";
import { seatView } from "../ai/seat-view";
import { TouchPads, type TouchChange } from "./touch-pads";
import type { LobbyStart } from "./lobby";
import type { LedgerEntry, PlayerId } from "../core/scoring";
import type { Preferences } from "../settings/preferences";
import { defaultPreferences, savePreferences } from "../settings/preferences";
import { GameAudio } from "../audio/game-audio";
import { focusedKey, restoreFocus } from "./focus";
import { formatClock, HudMode, hudRails, SCORE_REELS, writeReels } from "./hud";
import { resultRows } from "./results";
import { DEVELOPMENT_SCOPE_NOTE, RULES_PARAGRAPHS } from "./rules-text";
import { SEAT_GLYPHS } from "./brand";
import { isRenderableCuboid, renderableCuboids } from "./renderable-colliders";
import { SPINNER_BLADE_HALF } from "../physics/spinner-rotor";
import {
  CENTER_DISC_RADIUS,
  PLAYFIELD_ART_HEIGHT,
  PLAYFIELD_ART_WIDTH,
  SEAT_COLORS,
  insertSpots,
  paintPlayfield,
  type ArtFootprints,
} from "./playfield-art";
const players: PlayerId[] = [1, 2, 3, 4];
/**
 * A rail push-button label whose key word stays visible on short screens.
 * The words around it are hidden there only visually, so the button keeps
 * its full accessible name. One wrapper keeps the label a single grid item
 * under the button's knob.
 */
function cabLabel(before: string, key: string, after = ""): string {
  const more = (text: string) =>
    text ? `<span class="cab-more">${text}</span>` : "";
  return `<span class="cab-label">${more(before)}${key}${more(after)}</span>`;
}
/** One launch power tube per seat, with its fill cached and last-write state. */
interface LaunchMeter {
  readonly root: HTMLElement;
  readonly fill: HTMLElement;
  lastHidden: boolean;
  lastHeight: string | null;
}
interface Pose {
  body: object;
  position: THREE.Vector3;
  rotation: THREE.Quaternion;
  controller: PlayerId | null;
}
interface Snapshot {
  flippers: Pose[];
  targets: Pose[];
  spinners: Pose[];
  balls: Map<string, Pose>;
}
const colors = [0xe8aa43, 0x49c8dc, 0xe15ca3, 0x74cb81];
/** Status shown when no playfield paint could be drawn at all. */
const PLAIN_SURFACE_MESSAGE =
  "Playfield paint could not be drawn; a plain surface is shown.";
/** Deeper enamel versions of the seat colors for the corner plates. */
const ENAMEL_COLORS: Readonly<Record<PlayerId, string>> = {
  1: "#d4861a",
  2: "#1f9db6",
  3: "#c3307d",
  4: "#3e9a52",
};
const VIEW_HALF_WIDTH = 1.27;
/** Longest the start countdown waits for shader compilation and artwork. */
const PREWARM_TIMEOUT_MS = 3000;
const VIEW_HALF_DEPTH = 0.714375;
// Rolling-audio contact queries are the expensive part of the frame's audio
// work; take a fresh sample on this frame interval and reuse it in between.
const ROLLING_TELEMETRY_SAMPLE_FRAMES = 3;
/** Score pops shown per frame; a fixture or long stall can add many entries. */
const MAX_SCORE_POPS_PER_FRAME = 6;
interface DevelopmentFixture {
  state(): { tick: number; phase: string };
  useRealClock(): void;
  advance(ticks: number): { tick: number; phase: string };
  setMissingElapsed(ms: number): void;
  appliedCommands(): InputCommand[];
  markerProjection(): {
    expectedX: number;
    expectedY: number;
    actualX: number;
    actualY: number;
  }[];
  renderStats(): {
    drawCalls: number;
    triangles: number;
    geometries: number;
    textures: number;
    programs: number;
  };
  mechanismAlignment(): {
    targetErrors: number[];
    spinnerErrors: number[];
    railErrors: number[];
  };
  frameTimings(): {
    now: number;
    frameMs: number;
    simulationMs: number;
    renderMs: number;
    ticks: number;
    performancePause: boolean;
  }[];
}
declare global {
  interface Window {
    __quadricochetFixture?: DevelopmentFixture;
  }
}
/** Greybox game view. Production mechanisms, art and release UI are still in progress. */
/** Development builds step deterministically when tests ask via storage. */
function integrationFixtureRequested(): boolean {
  try {
    return (
      window.localStorage.getItem("quadricochet:fixture") === "integration"
    );
  } catch {
    // Storage may be disabled; play normally.
    return false;
  }
}

/** A fixed pause or results row for a computer seat, which is always ready. */
function computerRow(player: PlayerId, level: ComputerLevel): HTMLDivElement {
  const row = seatRow(player);
  row.dataset.computer = "";
  const label = document.createElement("span");
  label.className = "seat-name";
  label.textContent = `Player ${player} · Computer (${COMPUTER_LEVEL_NAMES[level]})`;
  const ready = document.createElement("span");
  ready.className = "seat-ready";
  ready.textContent = "Ready ✓";
  row.append(label, ready);
  return row;
}

/** A pause or results row headed by the seat's enamel identity plate. */
function seatRow(player: PlayerId): HTMLDivElement {
  const row = document.createElement("div");
  row.className = "seat-row";
  row.dataset.seatColor = String(player);
  const enamel = document.createElement("span");
  enamel.className = "enamel";
  enamel.dataset.seat = String(player);
  enamel.setAttribute("aria-hidden", "true");
  row.append(enamel);
  return row;
}

export class GameView {
  private readonly game: GameSimulation;
  private readonly recording: DiagnosticReplaySession | null;
  private audioUnavailable = false;
  private resultsRecovery = false;
  private replayPublished = false;
  private publishedReplay: ReplayV2 | null = null;
  private recordingErrorShown = false;
  private readonly audio: GameAudio;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(
    -VIEW_HALF_WIDTH,
    VIEW_HALF_WIDTH,
    VIEW_HALF_DEPTH,
    -VIEW_HALF_DEPTH,
    0.01,
    10,
  );
  private readonly scheduler = new FixedAccumulator();
  private frameWidth = 0;
  private frameHeight = 0;
  private readonly commandQueue = new CommandQueue();
  private input: InputObserver;
  private pauseReady = new Set<PlayerId>();
  private readonly computers = new Map<PlayerId, ComputerPlayer>();
  private touchPads: TouchPads | null = null;
  private padIndices: number[] = [];
  private readonly padMenuHeld = new Map<number, boolean>();
  private missingSince: number | null = null;
  private abandonUnlocked = false;
  private pauseLaunchHeld = new Map<PlayerId, boolean>();
  private readonly launchNeedsRelease = new Set<PlayerId>();
  /** Inherited gamepad launch holds are ignored until physically released. */
  private readonly freshPadLaunchHolds = new Map<PlayerId, number>();
  private readonly freshPadLaunchUnknown = new Map<PlayerId, number>();
  private readonly physicalKeys = new Set<string>();
  private readonly rematchReady = new Set<PlayerId>();
  private readonly resultsLaunchHeld = new Map<PlayerId, boolean>();
  private resultsRendered = false;
  /** A rematch start is pending; guards against queuing it twice. */
  private rematchQueued = false;
  private readonly balls = new Map<string, THREE.Mesh>();
  private readonly ballShadows = new Map<string, THREE.Sprite>();
  private shadowTexture: THREE.CanvasTexture | null = null;
  private readonly markers = new Map<string, HTMLElement>();
  private readonly markerSizes = new Map<
    string,
    { width: number; height: number }
  >();
  private readonly markerIds = new WeakMap<Element, string>();
  private markerObserver: ResizeObserver | null = null;
  private readonly flippers: THREE.Mesh[] = [];
  private readonly plungers: THREE.Object3D[] = [];
  private readonly launchMeters: LaunchMeter[] = [];
  private readonly shooterFlaps: THREE.Group[] = [];
  private readonly feedParts: THREE.Mesh[] = [];
  /** Front and rear well lamps for each corner's lock. */
  private readonly lockLamps: THREE.MeshStandardMaterial[][] = [];
  private readonly targets: THREE.Mesh[] = [];
  private readonly spinnerMeshes: THREE.Mesh[] = [];
  private readonly ballGeometry = new THREE.SphereGeometry(0.0135, 20, 12);
  // A chrome ball mostly mirrors the dark cabinet around it, so it reads as
  // a dark sphere with bright highlights against the light ivory playfield.
  private readonly ballMaterial = new THREE.MeshStandardMaterial({
    color: 0x8c959a,
    metalness: 0.95,
    roughness: 0.16,
  });
  private paused = false;
  private pauseReason: string | null = null;
  private restoreInput: InputCommand[] | null = null;
  private alpha = 1;
  private previous!: Snapshot;
  private current!: Snapshot;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private environmentTarget: THREE.WebGLRenderTarget | null = null;
  private readonly instances: THREE.InstancedMesh[] = [];
  private readonly frame: HTMLElement;
  private readonly overlay: HTMLElement;
  /** Score numerals on the rail plates, written only when a score changes. */
  private readonly scoreCells = new Map<PlayerId, HTMLElement>();
  private readonly clockCell: HTMLElement;
  /** The countdown numeral currently shown, reused while its value holds. */
  private countdownDial: HTMLElement | null = null;
  /** Whether the pause panel's rules help is expanded. */
  private pauseHelpOpen = false;
  private countdownStart: number | null = null;
  private countdownMode: "start" | "resume" | null = "start";
  /** Shaders are compiled and textures settled; the start countdown may run. */
  private warm = false;
  private animation = 0;
  private lastHud = "";
  /** Ledger entries already shown as score pops. */
  private ledgerSeen = 0;
  private disposed = false;
  private rollingTelemetry: ReturnType<GameSimulation["surfaceMotion"]> | null =
    null;
  private rollingTelemetryAge = 0;
  // Last written marker styles, so unchanged frames skip style writes.
  private readonly markerPositions = new Map<string, string>();
  private readonly markerOffsets = new Map<string, string>();
  private fullscreenAttempt = 0;
  private fixture: DevelopmentFixture | null = null;
  private deterministicFixture =
    import.meta.env.DEV && integrationFixtureRequested();
  private fixtureClock = 0;
  private readonly fixtureCommands: InputCommand[] = [];
  private readonly fixtureFrames: ReturnType<
    DevelopmentFixture["frameTimings"]
  > = [];
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (
      event.target instanceof HTMLSelectElement &&
      [
        "ArrowDown",
        "ArrowUp",
        "ArrowLeft",
        "ArrowRight",
        "Home",
        "End",
        "PageUp",
        "PageDown",
        "Space",
      ].includes(event.code)
    ) {
      // Keep menu navigation native, but retain a held flipper key for the
      // resume snapshot. Launch keys must not acknowledge from a selector.
      const flipper = this.activePlayers().some((player) => {
        const device = this.selection.devices[player - 1];
        if (device?.kind !== "keyboard") return false;
        const binding = this.preferences.keys[device.layout];
        return event.code === binding.left || event.code === binding.right;
      });
      if (flipper && !event.repeat) {
        this.physicalKeys.add(event.code);
        this.input.key(event.code, true, event.timeStamp);
      }
      return;
    }
    if (
      (this.game.rules.match.phase === "running" || event.code === "Space") &&
      this.activePlayers().some((player) => {
        const device = this.selection.devices[player - 1];
        return (
          device?.kind === "keyboard" &&
          Object.values(this.preferences.keys[device.layout]).includes(
            event.code,
          )
        );
      })
    )
      event.preventDefault();
    if (event.repeat) return;
    const wasHeld = this.physicalKeys.has(event.code);
    this.physicalKeys.add(event.code);
    this.tryAudio(() => this.audio.unlock());
    if (event.code === "Escape") {
      this.pause();
      return;
    }
    // KeyM is the quick mute; skip it when a keyboard seat remapped onto it.
    if (
      event.code === "KeyM" &&
      !this.activePlayers().some((player) => {
        const device = this.selection.devices[player - 1];
        return (
          device?.kind === "keyboard" &&
          Object.values(this.preferences.keys[device.layout]).includes(
            event.code,
          )
        );
      })
    ) {
      this.toggleMute();
      return;
    }
    this.input.key(event.code, true, event.timeStamp);
    if (!wasHeld)
      for (const player of this.activePlayers()) {
        const device = this.selection.devices[player - 1];
        if (
          device?.kind !== "keyboard" ||
          this.preferences.keys[device.layout].launch !== event.code ||
          this.launchNeedsRelease.has(player)
        )
          continue;
        if (this.paused) {
          this.pauseLaunchHeld.set(player, true);
          this.acknowledge(player);
        } else if (
          this.resultsRendered &&
          this.game.rules.match.phase === "results"
        ) {
          this.resultsLaunchHeld.set(player, true);
          this.readyRematch(player);
        }
      }
  };
  /** A touch seat's on-screen buttons changed; mirrors the launch-key rules. */
  private readonly onTouch: TouchChange = (player, actions, previous, time) =>
    this.guardAction(() => {
      if (this.selection.devices[player - 1]?.kind !== "touch") return;
      this.tryAudio(() => this.audio.unlock());
      this.input.touch(player, actions, time);
      if (!actions.launch) {
        this.launchNeedsRelease.delete(player);
        return;
      }
      if (previous.launch || this.launchNeedsRelease.has(player)) return;
      if (this.paused) {
        this.pauseLaunchHeld.set(player, true);
        this.acknowledge(player);
      } else if (
        this.resultsRendered &&
        this.game.rules.match.phase === "results"
      ) {
        this.resultsLaunchHeld.set(player, true);
        this.readyRematch(player);
      }
    });
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.physicalKeys.delete(event.code);
    for (const player of this.activePlayers()) {
      const device = this.selection.devices[player - 1];
      if (
        device?.kind === "keyboard" &&
        this.preferences.keys[device.layout].launch === event.code
      )
        this.launchNeedsRelease.delete(player);
    }
    this.input.key(event.code, false, event.timeStamp);
  };
  private readonly onPadDisconnect = (event: GamepadEvent): void => {
    const missing = this.activePlayers().filter((player) => {
      const device = this.selection.devices[player - 1];
      return device?.kind === "gamepad" && device.index === event.gamepad.index;
    });
    this.padIndices = this.padIndices.filter(
      (index) => index !== event.gamepad.index,
    );
    this.padMenuHeld.delete(event.gamepad.index);
    this.handleMissing(missing);
    if (!missing.length && this.paused) this.renderPause();
    else if (!missing.length && this.resultsRendered) this.renderResults();
  };
  private readonly onBlur = (): void => {
    this.physicalKeys.clear();
    if (this.game.rules.match.phase === "results") {
      this.tryAudio(() => this.audio.stop());
      this.stopVibration();
      this.input.clear();
      this.resultsLaunchHeld.clear();
      this.launchNeedsRelease.clear();
      for (const player of this.activePlayers())
        if (this.selection.devices[player - 1]?.kind === "gamepad")
          this.launchNeedsRelease.add(player);
    } else {
      this.pause();
      this.input.clear();
    }
  };
  private readonly onPointerDown = (): void =>
    this.tryAudio(() => this.audio.unlock());
  private readonly onVisibility = (): void => {
    if (document.hidden) this.onBlur();
  };
  private guardAction(action: () => void): void {
    if (this.disposed) return;
    try {
      action();
    } catch (error) {
      this.showFatalFrameError(error);
    }
  }
  private tryAudio(action: () => void): void {
    if (this.audioUnavailable) return;
    try {
      action();
    } catch {
      this.audioUnavailable = true;
      try {
        this.audio.stop();
      } catch {
        // Audio is optional and must not stop a match.
      }
    }
  }
  private readonly guardedKeyDown = (event: KeyboardEvent): void =>
    this.guardAction(() => this.onKeyDown(event));
  private readonly guardedKeyUp = (event: KeyboardEvent): void =>
    this.guardAction(() => this.onKeyUp(event));
  private readonly guardedPointerDown = (): void =>
    this.guardAction(this.onPointerDown);
  private readonly guardedBlur = (): void => this.guardAction(this.onBlur);
  private readonly guardedPadDisconnect = (event: GamepadEvent): void =>
    this.guardAction(() => this.onPadDisconnect(event));
  private readonly guardedVisibility = (): void =>
    this.guardAction(this.onVisibility);
  private readonly guardedResize = (): void => this.guardAction(this.resize);
  private readonly onFullscreenChange = (): void => {
    if (this.disposed) return;
    this.fullscreenAttempt++;
    const shell = this.root.querySelector<HTMLElement>(".game-shell");
    const button =
      this.root.querySelector<HTMLButtonElement>("[data-fullscreen]");
    if (!shell || !button) return;
    const active = document.fullscreenElement === shell;
    button.innerHTML = cabLabel(active ? "Exit " : "Enter ", "fullscreen");
    const status = this.root.querySelector<HTMLElement>(
      "[data-fullscreen-status]",
    );
    if (status) {
      status.hidden = true;
      status.textContent = "";
    }
    this.guardAction(this.resize);
  };
  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.disposed) return;
    this.showFatalFrameError(new Error("The graphics context was lost"));
  };
  constructor(
    private readonly root: HTMLElement,
    readonly selection: LobbyStart,
    private readonly onLobby: (abandoned?: AbandonedMatch) => void,
    private readonly rotation = 0,
    private readonly preferences: Preferences = defaultPreferences(),
    private readonly onReplay: (
      replay: ReplayV2 | null,
      error: string | null,
    ) => void = () => {},
    private readonly experimentalOverflow = false,
    initialKeys: readonly string[] = [],
    initialPadLaunchHolds: readonly number[] = [],
    initialPadHistories: ReadonlyMap<number, GamepadHysteresis> = new Map(),
  ) {
    const canvas = document.createElement("canvas"),
      context = canvas.getContext("webgl2", {
        antialias: preferences.quality !== "low",
      });
    canvas.dataset.playfieldArt = "loading";
    if (!context) throw new Error("WebGL 2 is unavailable");
    this.game = new GameSimulation(
      selection.mode === "practice" ? selection.seat : null,
      selection.baseCount,
      144,
      rotation,
      4,
      experimentalOverflow,
      experimentalOverflow,
    );
    // Development hot reload can replace code without refreshing Vite's build
    // fingerprint, so only immutable production builds publish recordings.
    let startupAudio: GameAudio | null = null;
    try {
      this.recording = import.meta.env.PROD
        ? new DiagnosticReplaySession(this.game, browserReplayIdentity())
        : null;
      this.audio = startupAudio = new GameAudio(preferences);
      this.input = this.makeInput();
      for (const player of this.activePlayers()) {
        const device = selection.devices[player - 1];
        if (device?.kind === "computer")
          this.computers.set(
            player,
            new ComputerPlayer(player, device.level, this.game.seed),
          );
      }
      let initialPads: (Gamepad | null)[] = [];
      try {
        initialPads = Array.from(navigator.getGamepads?.() ?? []);
      } catch {
        // Classify the device when the browser first exposes it.
      }
      for (const player of this.activePlayers()) {
        const device = selection.devices[player - 1];
        if (device?.kind !== "gamepad") continue;
        const history = initialPadHistories.get(device.index);
        if (history) this.input.seedPadHistory(player, history);
        const pad = initialPads.find(
          (candidate) => candidate?.index === device.index,
        );
        if (initialPadLaunchHolds.includes(device.index))
          this.freshPadLaunchHolds.set(player, device.index);
        if (!pad) this.freshPadLaunchUnknown.set(player, device.index);
        else if (
          preferences.gamepads[player].launch.some((index) => {
            const button = pad.buttons[index];
            return gamepadButtonPressed(button, false);
          })
        )
          this.freshPadLaunchHolds.set(player, device.index);
      }
      const flipperKeys = new Set(
        this.activePlayers().flatMap((player) => {
          const device = selection.devices[player - 1];
          if (device?.kind !== "keyboard") return [];
          const binding = preferences.keys[device.layout];
          return [binding.left, binding.right];
        }),
      );
      for (const code of initialKeys) {
        if (!flipperKeys.has(code)) continue;
        this.physicalKeys.add(code);
        this.input.key(code, true, performance.now());
      }
      this.input.discardPending();
      const practice = selection.mode === "practice";
      const rails = hudRails(
        practice ? HudMode.Practice : HudMode.Competitive,
        selection.seat,
        `<div class="game-actions"><button type="button" class="cab-button" data-pause>Pause</button><button type="button" class="cab-button" data-mute aria-pressed="${preferences.muted}">Mute</button><button type="button" class="cab-button" data-fullscreen>${cabLabel("Enter ", "fullscreen")}</button><button type="button" class="cab-button" data-exit>${practice ? cabLabel("", "Exit", " to lobby") : cabLabel("", "Abandon", " match")}</button>${practice ? `<button type="button" class="cab-button" data-reset>${cabLabel("", "Reset", " practice")}</button>` : ""}</div>`,
      );
      root.innerHTML = `<section class="game-shell" aria-label="Quadricochet game"><div class="hud rail" data-hud>${rails.top}</div><div class="game-frame" data-frame><div class="game-overlay" data-overlay role="status" aria-live="polite"></div></div><div class="hud rail" data-hud-bottom>${rails.bottom}</div><p data-fullscreen-status role="status" hidden></p><p data-search-status role="status" aria-live="polite" hidden></p><p data-art-status role="status" hidden></p><p class="game-note">Development greybox: mechanical features and production presentation are incomplete.</p></section>`;
      window.scrollTo(0, 0);
      this.frame = root.querySelector<HTMLElement>("[data-frame]")!;
      this.overlay = root.querySelector<HTMLElement>("[data-overlay]")!;
      this.clockCell = root.querySelector<HTMLElement>("[data-clock]")!;
      for (const cell of root.querySelectorAll<HTMLElement>("[data-score]"))
        this.scoreCells.set(Number(cell.dataset.score) as PlayerId, cell);
      // Launch power tubes live over the playfield corners, one per launcher,
      // independent of the HUD rails. They start hidden so no empty meter
      // flashes before the first charge.
      for (const player of players) {
        const meter = document.createElement("div");
        meter.className = `launch-meter m${player}`;
        meter.dataset.seatColor = String(player);
        meter.setAttribute("aria-hidden", "true");
        meter.hidden = true;
        const fill = document.createElement("div");
        fill.className = "fill";
        const tick = document.createElement("div");
        tick.className = "tick";
        // The minimum-launch mark is placed from the launcher's own constant
        // so the tick and the physical minimum can never drift apart.
        tick.style.bottom = `${(MIN_COMPRESSION * 100).toFixed(1)}%`;
        meter.append(fill, tick);
        this.frame.append(meter);
        this.launchMeters.push({
          root: meter,
          fill,
          lastHidden: true,
          lastHeight: null,
        });
      }
      root
        .querySelector<HTMLElement>(".game-shell")!
        .classList.toggle("reduced-effects", preferences.reducedEffects);
      this.syncTouchPads();
    } catch (error) {
      // The pads' window listener would outlive a view that never starts.
      this.touchPads?.dispose();
      try {
        this.game.dispose();
      } catch {
        /* Preserve the startup error. */
      }
      try {
        startupAudio?.dispose();
      } catch {
        /* Preserve the startup error. */
      }
      throw error;
    }
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: preferences.quality !== "low",
      });
    } catch (error) {
      // The pads' window listener would outlive a view that never starts.
      this.touchPads?.dispose();
      try {
        this.game.dispose();
      } catch {
        /* Preserve the renderer error. */
      }
      try {
        this.audio.dispose();
      } catch {
        /* Preserve the renderer error. */
      }
      throw error;
    }
    canvas.addEventListener("webglcontextlost", this.onContextLost);
    try {
      this.frame.prepend(canvas);
      this.renderer.localClippingEnabled = true;
      this.scene.background = new THREE.Color(0x17110c);
      // A prefiltered studio environment gives real metal something to
      // reflect without painting highlights onto its textures. Failure to
      // build the optional reflection map leaves the direct-light fallback.
      let room: RoomEnvironment | null = null;
      let pmrem: THREE.PMREMGenerator | null = null;
      try {
        room = new RoomEnvironment();
        pmrem = new THREE.PMREMGenerator(this.renderer);
        this.environmentTarget = pmrem.fromScene(room, 0.04);
        this.ballMaterial.envMap = this.environmentTarget.texture;
        this.ballMaterial.envMapIntensity = 0.4;
      } catch {
        this.environmentTarget = null;
      } finally {
        room?.dispose();
        pmrem?.dispose();
      }
      this.camera.position.set(0, 3, 0);
      this.camera.up.set(0, 0, -1);
      this.camera.lookAt(0, 0, 0);
      // Every material that later receives artwork starts with a 1x1 white
      // map, so a texture arriving after the countdown swaps a uniform instead
      // of forcing a shader recompile during play (PLAN 5.4 prewarm).
      const placeholder = new THREE.DataTexture(
        new Uint8Array([255, 255, 255, 255]),
        1,
        1,
      );
      placeholder.colorSpace = THREE.SRGBColorSpace;
      placeholder.needsUpdate = true;
      this.textures.push(placeholder);
      const pendingArt: Promise<void>[] = [];
      const trackArt = (): (() => void) => {
        let settle!: () => void;
        pendingArt.push(new Promise<void>((resolve) => (settle = resolve)));
        return settle;
      };
      const baked = frozenDrainMesh(),
        geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.BufferAttribute(baked.positions, 3),
      );
      const uv = new Float32Array((baked.positions.length / 3) * 2);
      for (let i = 0; i < baked.positions.length / 3; i++) {
        uv[i * 2] = (baked.positions[i * 3] + HALF_WIDTH) / (2 * HALF_WIDTH);
        uv[i * 2 + 1] =
          1 - (baked.positions[i * 3 + 2] + HALF_DEPTH) / (2 * HALF_DEPTH);
      }
      geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      geometry.setIndex(new THREE.BufferAttribute(baked.indices, 1));
      geometry.computeVertexNormals();
      const material = new THREE.MeshPhysicalMaterial({
        map: placeholder,
        color: 0xe9dcc0,
        roughness: 0.72,
        metalness: 0.02,
        specularIntensity: 0.15,
        clearcoat: 0.12,
        clearcoatRoughness: 0.55,
        side: THREE.DoubleSide,
      });
      this.geometries.push(geometry);
      this.materials.push(material);
      this.scene.add(new THREE.Mesh(geometry, material));
      // The crown mesh removes this exact rectangle at each drain. A thin
      // contrasting rim follows its real edge so the opening remains legible
      // against either the artwork or the plain fallback.
      const rimVertices: number[] = [];
      const quad = (
        frame: ReturnType<typeof cornerFrame>,
        a: [number, number],
        b: [number, number],
        c: [number, number],
        d: [number, number],
      ) => {
        for (const [u, s] of [a, b, c, a, c, d]) {
          const p = cornerPoint(frame, u, s, 0);
          rimVertices.push(p.x, collaredHeight(p.x, p.z) + 0.001, p.z);
        }
      };
      for (const player of players) {
        const frame = cornerFrame(player),
          w = 0.006;
        quad(
          frame,
          [DRAIN_U_MIN - w, DRAIN_S_MIN - w],
          [DRAIN_U_MAX + w, DRAIN_S_MIN - w],
          [DRAIN_U_MAX, DRAIN_S_MIN],
          [DRAIN_U_MIN, DRAIN_S_MIN],
        );
        quad(
          frame,
          [DRAIN_U_MIN, DRAIN_S_MAX],
          [DRAIN_U_MAX, DRAIN_S_MAX],
          [DRAIN_U_MAX + w, DRAIN_S_MAX + w],
          [DRAIN_U_MIN - w, DRAIN_S_MAX + w],
        );
        quad(
          frame,
          [DRAIN_U_MIN - w, DRAIN_S_MIN - w],
          [DRAIN_U_MIN, DRAIN_S_MIN],
          [DRAIN_U_MIN, DRAIN_S_MAX],
          [DRAIN_U_MIN - w, DRAIN_S_MAX + w],
        );
        quad(
          frame,
          [DRAIN_U_MAX, DRAIN_S_MIN],
          [DRAIN_U_MAX + w, DRAIN_S_MIN - w],
          [DRAIN_U_MAX + w, DRAIN_S_MAX + w],
          [DRAIN_U_MAX, DRAIN_S_MAX],
        );
      }
      const rimGeometry = new THREE.BufferGeometry();
      rimGeometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(rimVertices, 3),
      );
      const rimMaterial = new THREE.MeshBasicMaterial({
        color: 0x1a120b,
        side: THREE.DoubleSide,
      });
      this.geometries.push(rimGeometry);
      this.materials.push(rimMaterial);
      this.scene.add(new THREE.Mesh(rimGeometry, rimMaterial));
      // The silkscreen is painted from the table geometry onto the generated
      // ivory phenolic ground once that loads, so every outline and shadow
      // stays registered to its hardware. Until then the plain ivory crown
      // is shown; if the ground fails, the linework goes on a flat fill.
      let artFootprints: ArtFootprints = {
        circles: [],
        polygons: [],
        lanes: [],
      };
      const settlePlayfield = trackArt();
      // Returns false when no 2D context is available and nothing was painted.
      const paintArt = (ground: HTMLImageElement | null): boolean => {
        const artCanvas = document.createElement("canvas");
        artCanvas.width = PLAYFIELD_ART_WIDTH;
        artCanvas.height = PLAYFIELD_ART_HEIGHT;
        const artContext = artCanvas.getContext("2d");
        if (!artContext) return false;
        paintPlayfield(artContext, artFootprints, ground);
        const texture = new THREE.CanvasTexture(artCanvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = Math.min(
          8,
          this.renderer.capabilities.getMaxAnisotropy(),
        );
        this.textures.push(texture);
        material.color.setHex(0xffffff);
        material.map = texture;
        this.renderer.initTexture(texture);
        return true;
      };
      const reportArtFallback = (message: string): void => {
        canvas.dataset.playfieldArt = "fallback";
        const status =
          this.root.querySelector<HTMLElement>("[data-art-status]");
        if (!status) return;
        status.hidden = false;
        status.textContent = message;
      };
      const loadingGround = new THREE.TextureLoader().load(
        `${import.meta.env.BASE_URL}assets/textures/cream-phenolic-v1.png`,
        (texture) => {
          settlePlayfield();
          if (this.disposed) {
            texture.dispose();
            return;
          }
          const painted = paintArt(texture.image as HTMLImageElement);
          // Only the painted canvas is uploaded; the swatch is not needed.
          texture.dispose();
          if (painted) canvas.dataset.playfieldArt = "ready";
          else reportArtFallback(PLAIN_SURFACE_MESSAGE);
        },
        undefined,
        () => {
          settlePlayfield();
          loadingGround.dispose();
          if (this.disposed) return;
          reportArtFallback(
            paintArt(null)
              ? "Playfield ground texture could not load; the linework is painted on a flat fill."
              : PLAIN_SURFACE_MESSAGE,
          );
        },
      );
      // Warm incandescent fill, as under a 1960s backbox's light bulbs.
      this.scene.add(new THREE.HemisphereLight(0xfff1d8, 0x2a1e14, 0.85));
      for (const x of [-1, 1])
        for (const z of [-1, 1]) {
          const light = new THREE.DirectionalLight(0xfff5e4, 0.48);
          light.position.set(x, 3, z);
          this.scene.add(light);
        }
      // The cabinet frame is presentation only and lies outside the playable
      // envelope. Its geometry never changes the collision world. From about
      // 1960 machines carried stainless side rails, so the frame is steel.
      const cabinetMaterial = new THREE.MeshStandardMaterial({
        map: placeholder,
        color: 0x9c9d98,
        roughness: 0.42,
        metalness: 0.55,
        side: THREE.DoubleSide,
      });
      const longFrame = new THREE.BoxGeometry(0.068, 0.04, 1.35);
      const shortFrame = new THREE.BoxGeometry(2.54, 0.04, 0.034);
      this.materials.push(cabinetMaterial);
      this.geometries.push(longFrame, shortFrame);
      for (const side of [-1, 1]) {
        const long = new THREE.Mesh(longFrame, cabinetMaterial);
        long.position.set(side * 1.234, 0.025, 0);
        this.scene.add(long);
        const short = new THREE.Mesh(shortFrame, cabinetMaterial);
        short.position.set(0, 0.025, side * 0.695);
        this.scene.add(short);
      }
      const settleCabinet = trackArt();
      const loadingCabinet = new THREE.TextureLoader().load(
        `${import.meta.env.BASE_URL}assets/textures/brushed-steel-v1.png`,
        (texture) => {
          settleCabinet();
          if (this.disposed) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          this.textures.push(texture);
          cabinetMaterial.color.setHex(0xffffff);
          cabinetMaterial.map = texture;
          this.renderer.initTexture(texture);
        },
        undefined,
        () => {
          settleCabinet();
          loadingCabinet.dispose();
        },
      );
      const flipperGeometry = (length: number, radius: number) => {
        const geometry = new THREE.CapsuleGeometry(radius, length, 5, 12);
        geometry.rotateZ(-Math.PI / 2);
        this.geometries.push(geometry);
        return geometry;
      };
      const flipperBodies = [
        flipperGeometry(0.085, 0.0125),
        flipperGeometry(0.07, 0.0125),
      ];
      // Cream phenolic flipper bats with a narrow red rubber edge, as in
      // the concept and on period machines.
      const flipperFaces = [
        flipperGeometry(0.081, 0.0104),
        flipperGeometry(0.066, 0.0104),
      ];
      const flipperRubber = new THREE.MeshStandardMaterial({
        map: placeholder,
        color: 0x9e2926,
        roughness: 0.62,
        metalness: 0.02,
      });
      const flipperFace = new THREE.MeshStandardMaterial({
        color: 0xe7dfcb,
        roughness: 0.36,
        metalness: 0.08,
      });
      const flipperScrew = new THREE.MeshStandardMaterial({
        color: 0xaebcc0,
        roughness: 0.3,
        metalness: 0.85,
      });
      if (this.environmentTarget) {
        flipperScrew.envMap = this.environmentTarget.texture;
        flipperScrew.envMapIntensity = 0.15;
      }
      const screwGeometry = new THREE.CylinderGeometry(0.003, 0.003, 0.002, 12);
      this.geometries.push(screwGeometry);
      // Instanced and ordinary meshes need different shader programs. Giving
      // each its own material avoids re-resolving the program every frame.
      const screwInstancedMaterial = flipperScrew.clone();
      this.materials.push(
        flipperRubber,
        flipperFace,
        flipperScrew,
        screwInstancedMaterial,
      );
      // Flush, unlit inserts supply the small fitted lenses and metal bezels
      // visible in the reference without adding imaginary collision hardware.
      // Orient each insert to the actual crowned surface rather than a flat
      // approximation, so it remains seated as the playfield rises.
      const insertLens = new THREE.CircleGeometry(1, 28);
      insertLens.rotateX(-Math.PI / 2);
      const insertBezel = new THREE.TorusGeometry(1.08, 0.1, 6, 28);
      insertBezel.rotateX(Math.PI / 2);
      // Translucent lamp inserts lit from below, tinted per instance with
      // the owning seat's color; the shared center ring is milky clear.
      const lensMaterial = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        emissive: 0x2c2214,
        metalness: 0.02,
        roughness: 0.22,
        clearcoat: 0.8,
        clearcoatRoughness: 0.15,
      });
      this.geometries.push(insertLens, insertBezel);
      this.materials.push(lensMaterial);
      const spots = insertSpots();
      const insertDiscs = new THREE.InstancedMesh(
        insertLens,
        lensMaterial,
        spots.length + 1,
      );
      const insertRims = new THREE.InstancedMesh(
        insertBezel,
        screwInstancedMaterial,
        spots.length,
      );
      const up = new THREE.Vector3(0, 1, 0);
      const seated = (x: number, z: number, size: number) => {
        const epsilon = 0.001;
        const normal = new THREE.Vector3(
          collaredHeight(x - epsilon, z) - collaredHeight(x + epsilon, z),
          2 * epsilon,
          collaredHeight(x, z - epsilon) - collaredHeight(x, z + epsilon),
        ).normalize();
        return new THREE.Matrix4().compose(
          new THREE.Vector3(x, collaredHeight(x, z) + 0.0015, z),
          new THREE.Quaternion().setFromUnitVectors(up, normal),
          new THREE.Vector3(size, size, size),
        );
      };
      const tint = new THREE.Color();
      spots.forEach((spot, i) => {
        const transform = seated(spot.x, spot.z, spot.radius);
        insertDiscs.setMatrixAt(i, transform);
        insertRims.setMatrixAt(i, transform);
        tint.set(spot.player ? SEAT_COLORS[spot.player] : "#f4ecd6");
        insertDiscs.setColorAt(i, tint);
      });
      // The flush steel disc at the table center shares the lens geometry.
      insertDiscs.setMatrixAt(spots.length, seated(0, 0, CENTER_DISC_RADIUS));
      insertDiscs.setColorAt(spots.length, tint.set("#9fa3a0"));
      insertDiscs.instanceMatrix.needsUpdate = true;
      insertDiscs.instanceColor!.needsUpdate = true;
      insertRims.instanceMatrix.needsUpdate = true;
      this.instances.push(insertDiscs, insertRims);
      this.scene.add(insertDiscs, insertRims);
      // Flush pivot washers follow the actual flipper pivots. The discs sit
      // just above the playfield and do not enlarge the collision envelope.
      const pivotWasherGeometry = new THREE.CylinderGeometry(
        0.0155,
        0.0155,
        0.001,
        24,
      );
      this.geometries.push(pivotWasherGeometry);
      const pivotWashers = new THREE.InstancedMesh(
        pivotWasherGeometry,
        screwInstancedMaterial,
        this.game.flippers.length,
      );
      this.game.flippers.forEach((flipper, index) => {
        const p = flipper.physics.body.translation(),
          q = flipper.physics.body.rotation();
        const pose = new THREE.Matrix4().compose(
          new THREE.Vector3(p.x, p.y, p.z),
          new THREE.Quaternion(q.x, q.y, q.z, q.w),
          new THREE.Vector3(1, 1, 1),
        );
        pivotWashers.setMatrixAt(
          index,
          pose.multiply(
            new THREE.Matrix4().makeTranslation(
              -(flipper.upper ? 0.07 : 0.085) / 2,
              -0.0129,
              0,
            ),
          ),
        );
      });
      pivotWashers.instanceMatrix.needsUpdate = true;
      this.instances.push(pivotWashers);
      this.scene.add(pivotWashers);
      for (const flipper of this.game.flippers) {
        const index = flipper.upper ? 1 : 0;
        const mesh = new THREE.Mesh(flipperBodies[index], flipperRubber);
        const face = new THREE.Mesh(flipperFaces[index], flipperFace);
        face.position.y = 0.006;
        mesh.add(face);
        const screw = new THREE.Mesh(screwGeometry, flipperScrew);
        screw.position.set(-(flipper.upper ? 0.07 : 0.085) / 2, 0.0168, 0);
        mesh.add(screw);
        this.scene.add(mesh);
        this.flippers.push(mesh);
      }
      this.geometries.push(this.ballGeometry);
      this.materials.push(this.ballMaterial);
      const shadowCanvas = document.createElement("canvas");
      shadowCanvas.width = 64;
      shadowCanvas.height = 64;
      const shadowContext = shadowCanvas.getContext("2d");
      if (shadowContext) {
        const gradient = shadowContext.createRadialGradient(
          32,
          32,
          2,
          32,
          32,
          32,
        );
        gradient.addColorStop(0, "rgba(0, 0, 0, 0.55)");
        gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
        shadowContext.fillStyle = gradient;
        shadowContext.fillRect(0, 0, 64, 64);
        this.shadowTexture = new THREE.CanvasTexture(shadowCanvas);
        this.textures.push(this.shadowTexture);
      }
      const railMaterial = new THREE.MeshStandardMaterial({
        map: placeholder,
        color: 0x99abb0,
        metalness: 0.7,
        roughness: 0.35,
        side: THREE.DoubleSide,
      });
      if (this.environmentTarget) {
        railMaterial.envMap = this.environmentTarget.texture;
        railMaterial.envMapIntensity = 0.1;
      }
      const railInstancedMaterial = railMaterial.clone();
      this.materials.push(railMaterial, railInstancedMaterial);
      // The physical corner barriers extend beyond the cabinet into space a
      // ball cannot reach. End their render geometry under the cabinet frame
      // rather than drawing cropped collider ends at the viewport edge.
      // These tall physical guides also contain airborne balls. Render their
      // broad faces as clear guard panels with a narrow metal edge.
      const barrierMaterial = new THREE.MeshStandardMaterial({
        color: 0xc6dce2,
        transparent: true,
        opacity: 0.2,
        roughness: 0.17,
        metalness: 0.05,
        side: THREE.DoubleSide,
        depthWrite: false,
        // Thin flat panels: one pass avoids a second draw and program
        // resolution per frame for transparent double-sided geometry.
        forceSinglePass: true,
      });
      barrierMaterial.clippingPlanes = [
        new THREE.Plane(new THREE.Vector3(1, 0, 0), HALF_WIDTH),
        new THREE.Plane(new THREE.Vector3(-1, 0, 0), HALF_WIDTH),
        new THREE.Plane(new THREE.Vector3(0, 0, 1), HALF_DEPTH),
        new THREE.Plane(new THREE.Vector3(0, 0, -1), HALF_DEPTH),
      ];
      const barrierTrimMaterial = railMaterial.clone();
      barrierTrimMaterial.clippingPlanes = barrierMaterial.clippingPlanes;
      this.materials.push(barrierMaterial, barrierTrimMaterial);
      const settleSteel = trackArt();
      const loadingSteel = new THREE.TextureLoader().load(
        `${import.meta.env.BASE_URL}assets/textures/brushed-steel-v1.png`,
        (texture) => {
          settleSteel();
          if (this.disposed) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = Math.min(
            8,
            this.renderer.capabilities.getMaxAnisotropy(),
          );
          this.textures.push(texture);
          for (const steel of [
            railMaterial,
            railInstancedMaterial,
            barrierTrimMaterial,
          ]) {
            steel.color.setHex(0xffffff);
            steel.map = texture;
          }
          this.renderer.initTexture(texture);
        },
        undefined,
        () => {
          settleSteel();
          loadingSteel.dispose();
        },
      );
      for (const filler of [
        ...this.game.cornerFillers,
        ...this.game.throatPlugs,
      ]) {
        const indexed = new THREE.BufferGeometry();
        indexed.setAttribute(
          "position",
          new THREE.BufferAttribute(filler.vertices, 3),
        );
        indexed.setIndex(new THREE.BufferAttribute(filler.indices, 1));
        const geometry = indexed.toNonIndexed();
        indexed.dispose();
        geometry.computeVertexNormals();
        const position = geometry.getAttribute("position");
        const fillerUv = new Float32Array(position.count * 2);
        for (let i = 0; i < position.count; i++) {
          fillerUv[i * 2] = (position.getX(i) + HALF_WIDTH) / (2 * HALF_WIDTH);
          fillerUv[i * 2 + 1] =
            (position.getZ(i) + HALF_DEPTH) / (2 * HALF_DEPTH);
        }
        geometry.setAttribute("uv", new THREE.BufferAttribute(fillerUv, 2));
        this.geometries.push(geometry);
        // Throat plugs are steel housings at the side midpoints, like the
        // concept's side brackets; the chamfer fillers sit under enamel plates.
        const plug = this.game.throatPlugs.includes(filler);
        this.scene.add(
          new THREE.Mesh(geometry, plug ? railMaterial : cabinetMaterial),
        );
      }
      // The plunger keeps its collider's 12 mm envelope: a steel body with a
      // red rubber tip on the face that strikes the ball.
      const plungerBody = new THREE.BoxGeometry(0.008, 0.036, 0.036),
        plungerTip = new THREE.BoxGeometry(0.004, 0.034, 0.03);
      plungerBody.translate(-0.002, 0, 0);
      plungerTip.translate(0.004, 0, 0);
      this.geometries.push(plungerBody, plungerTip);
      for (let i = 0; i < this.game.lanes.length; i++) {
        const plunger = new THREE.Group();
        plunger.add(
          new THREE.Mesh(plungerBody, railMaterial),
          new THREE.Mesh(plungerTip, flipperRubber),
        );
        this.scene.add(plunger);
        this.plungers.push(plunger);
      }
      const flapGeometry = new THREE.BoxGeometry(0.006, 0.075, 0.05);
      this.geometries.push(flapGeometry);
      for (let i = 0; i < this.game.lanes.length; i++) {
        const pivot = new THREE.Group(),
          mesh = new THREE.Mesh(flapGeometry, railMaterial);
        mesh.position.y = -0.0375;
        pivot.add(mesh);
        this.scene.add(pivot);
        this.shooterFlaps.push(pivot);
      }
      const barrierHalf = this.game.barriers[0].halfExtents()!;
      const guardGeometry = new THREE.BoxGeometry(
        barrierHalf.x * 2,
        barrierHalf.y * 2,
        barrierHalf.z * 2,
      );
      const guardTrimGeometry = new THREE.BoxGeometry(
        barrierHalf.x * 2,
        0.006,
        barrierHalf.z * 2 + 0.004,
      );
      this.geometries.push(guardGeometry, guardTrimGeometry);
      const guardPanels = new THREE.InstancedMesh(
        guardGeometry,
        barrierMaterial,
        this.game.barriers.length,
      );
      const guardTrims = new THREE.InstancedMesh(
        guardTrimGeometry,
        barrierTrimMaterial,
        this.game.barriers.length,
      );
      this.instances.push(guardPanels, guardTrims);
      this.game.barriers.forEach((collider, i) => {
        const p = collider.translation(),
          q = collider.rotation();
        const pose = new THREE.Matrix4().compose(
          new THREE.Vector3(p.x, p.y, p.z),
          new THREE.Quaternion(q.x, q.y, q.z, q.w),
          new THREE.Vector3(1, 1, 1),
        );
        guardPanels.setMatrixAt(i, pose);
        guardTrims.setMatrixAt(
          i,
          pose
            .clone()
            .multiply(
              new THREE.Matrix4().makeTranslation(0, barrierHalf.y - 0.003, 0),
            ),
        );
      });
      this.scene.add(guardPanels, guardTrims);
      const staticRailColliders = renderableCuboids([
        ...this.game.kickers.map((kicker) => kicker.collider),
        ...this.game.lanes.flatMap((lane) =>
          lane.colliders.filter(
            (collider) =>
              (!lane.floorMesh ||
                collider.handle !== lane.floorColliders[0].handle) &&
              collider.handle !== lane.roof?.handle,
          ),
        ),
        ...this.game.feeds.flatMap((feed) => feed.fixed),
        // The split feeder wall is already included above.
        ...this.game.serviceTrays.flatMap((tray) => tray.fixed.slice(1)),
        ...this.game.serviceChutes.flatMap((chute) =>
          [...chute.passage.tunnel, ...chute.fixed].filter(
            (collider, index, all) =>
              all.findIndex((other) => other.handle === collider.handle) ===
              index,
          ),
        ),
        ...this.game.serviceOverflows.flatMap((pocket) =>
          pocket.fixed.filter(
            (collider) => collider.handle !== pocket.roof.handle,
          ),
        ),
      ]);
      // All of these are fixed cuboids with the same material. Instancing a
      // unit box preserves each collider's exact pose and dimensions while
      // avoiding a separate draw call and buffer for every piece of hardware.
      const staticRailGeometry = new THREE.BoxGeometry(1, 1, 1);
      const staticRails = new THREE.InstancedMesh(
        staticRailGeometry,
        railInstancedMaterial,
        staticRailColliders.length,
      );
      this.geometries.push(staticRailGeometry);
      this.instances.push(staticRails);
      staticRailColliders.forEach((collider, index) => {
        const half = collider.halfExtents()!,
          p = collider.translation(),
          q = collider.rotation();
        staticRails.setMatrixAt(
          index,
          new THREE.Matrix4().compose(
            new THREE.Vector3(p.x, p.y, p.z),
            new THREE.Quaternion(q.x, q.y, q.z, q.w),
            new THREE.Vector3(half.x * 2, half.y * 2, half.z * 2),
          ),
        );
      });
      staticRails.instanceMatrix.needsUpdate = true;
      this.scene.add(staticRails);
      // The pocket kicker pads are sensed regions with no collider; draw their
      // visible plates from the recorded poses so the mechanism is legible.
      const pocketPads = this.game.kickers.flatMap((kicker) => kicker.pockets);
      if (pocketPads.length) {
        const padGeometry = new THREE.BoxGeometry(0.012, 0.02, 0.004);
        const padMesh = new THREE.InstancedMesh(
          padGeometry,
          railInstancedMaterial,
          pocketPads.length,
        );
        this.geometries.push(padGeometry);
        this.instances.push(padMesh);
        pocketPads.forEach((pad, index) => {
          padMesh.setMatrixAt(
            index,
            new THREE.Matrix4().compose(
              new THREE.Vector3(pad.position.x, pad.position.y, pad.position.z),
              new THREE.Quaternion(
                pad.rotation.x,
                pad.rotation.y,
                pad.rotation.z,
                pad.rotation.w,
              ),
              new THREE.Vector3(1, 1, 1),
            ),
          );
        });
        padMesh.instanceMatrix.needsUpdate = true;
        this.scene.add(padMesh);
      }
      // Fasteners sit on the real shooter rail tops and share their fixed
      // collider poses. They are cosmetic and do not enlarge a ball's path.
      const railScrewPoses: THREE.Matrix4[] = [];
      for (const lane of this.game.lanes)
        for (const collider of lane.colliders) {
          const half = collider.halfExtents();
          if (!half || half.x < 0.03 || half.y < 0.02 || half.z > 0.01)
            continue;
          const p = collider.translation(),
            q = collider.rotation(),
            pose = new THREE.Matrix4().compose(
              new THREE.Vector3(p.x, p.y, p.z),
              new THREE.Quaternion(q.x, q.y, q.z, q.w),
              new THREE.Vector3(1, 1, 1),
            );
          for (const end of [-1, 1])
            railScrewPoses.push(
              pose
                .clone()
                .multiply(
                  new THREE.Matrix4().makeTranslation(
                    end * (half.x - 0.012),
                    half.y + 0.001,
                    0,
                  ),
                ),
            );
        }
      // Thin horizontal steel plates, such as the feeder covers, are screwed
      // down at their corners like a period trough cover.
      for (const collider of staticRailColliders) {
        const half = collider.halfExtents()!;
        if (half.y > 0.006 || half.x < 0.02 || half.z < 0.02) continue;
        const p = collider.translation(),
          q = collider.rotation(),
          pose = new THREE.Matrix4().compose(
            new THREE.Vector3(p.x, p.y, p.z),
            new THREE.Quaternion(q.x, q.y, q.z, q.w),
            new THREE.Vector3(1, 1, 1),
          );
        for (const [sx, sz] of [
          [-1, -1],
          [-1, 1],
          [1, -1],
          [1, 1],
        ])
          railScrewPoses.push(
            pose
              .clone()
              .multiply(
                new THREE.Matrix4().makeTranslation(
                  sx * (half.x - 0.007),
                  half.y + 0.001,
                  sz * (half.z - 0.007),
                ),
              ),
          );
      }
      if (railScrewPoses.length) {
        const headGeometry = new THREE.CylinderGeometry(
            0.0025,
            0.0025,
            0.002,
            12,
          ),
          slotGeometry = new THREE.BoxGeometry(0.003, 0.0004, 0.00045),
          slotMaterial = new THREE.MeshStandardMaterial({
            color: 0x343b3b,
            roughness: 0.55,
            metalness: 0.4,
          });
        this.geometries.push(headGeometry, slotGeometry);
        this.materials.push(slotMaterial);
        const heads = new THREE.InstancedMesh(
            headGeometry,
            screwInstancedMaterial,
            railScrewPoses.length,
          ),
          slots = new THREE.InstancedMesh(
            slotGeometry,
            slotMaterial,
            railScrewPoses.length,
          );
        railScrewPoses.forEach((pose, index) => {
          heads.setMatrixAt(index, pose);
          slots.setMatrixAt(
            index,
            pose
              .clone()
              .multiply(new THREE.Matrix4().makeTranslation(0, 0.0012, 0)),
          );
        });
        this.instances.push(heads, slots);
        this.scene.add(heads, slots);
      }
      const laneFloors: {
          player: PlayerId;
          outline: { x: number; z: number }[];
        }[] = [],
        laneOutline: { x: number; z: number }[] = [];
      for (const lane of this.game.lanes) {
        if (!lane.floorMesh) continue;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
          "position",
          new THREE.BufferAttribute(lane.floorMesh.vertices, 3),
        );
        const collider = lane.floorColliders[0];
        const p = collider.translation(),
          q = collider.rotation();
        const pose = new THREE.Matrix4().compose(
          new THREE.Vector3(p.x, p.y, p.z),
          new THREE.Quaternion(q.x, q.y, q.z, q.w),
          new THREE.Vector3(1, 1, 1),
        );
        // The lane floor is a painted part of the playfield, like a real
        // shooter lane, so it samples the silkscreen at its world position.
        const laneUv = new Float32Array(
          (lane.floorMesh.vertices.length / 3) * 2,
        );
        const world = new THREE.Vector3();
        for (let i = 0; i < lane.floorMesh.vertices.length / 3; i++) {
          world.fromArray(lane.floorMesh.vertices, i * 3).applyMatrix4(pose);
          laneUv[i * 2] = (world.x + HALF_WIDTH) / (2 * HALF_WIDTH);
          laneUv[i * 2 + 1] = 1 - (world.z + HALF_DEPTH) / (2 * HALF_DEPTH);
          // Top vertices, at the floor's upper face, outline the lane.
          if (lane.floorMesh.vertices[i * 3 + 1] > 0.005)
            laneOutline.push({ x: world.x, z: world.z });
        }
        laneFloors.push({
          player: lane.player,
          outline: laneOutline.splice(0),
        });
        geometry.setAttribute("uv", new THREE.BufferAttribute(laneUv, 2));
        geometry.setIndex(new THREE.BufferAttribute(lane.floorMesh.indices, 1));
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(p.x, p.y, p.z);
        mesh.quaternion.set(q.x, q.y, q.z, q.w);
        this.geometries.push(geometry);
        this.scene.add(mesh);
      }
      const canopyMaterial = new THREE.MeshStandardMaterial({
        color: 0xcce8ef,
        transparent: true,
        opacity: 0.22,
        roughness: 0.16,
        metalness: 0.05,
        depthWrite: false,
      });
      const canopyEdgeMaterial = new THREE.LineBasicMaterial({
        color: 0xf4fbfc,
        transparent: true,
        opacity: 0.6,
      });
      const canopyScrewGeometry = new THREE.CylinderGeometry(
        0.0022,
        0.0022,
        0.0015,
        10,
      );
      const canopyScrews: THREE.Matrix4[] = [];
      this.materials.push(canopyMaterial, canopyEdgeMaterial);
      this.geometries.push(canopyScrewGeometry);
      for (const roof of [
        ...this.game.lanes.flatMap((lane) => (lane.roof ? [lane.roof] : [])),
        ...this.game.serviceTrays
          .map((tray) => tray.roof)
          .filter(isRenderableCuboid),
        ...this.game.serviceEnclosures.flatMap(
          (enclosure) => enclosure.colliders,
        ),
        ...this.game.serviceOverflows
          .map((pocket) => pocket.roof)
          .filter(isRenderableCuboid),
      ]) {
        const half = roof.halfExtents()!,
          p = roof.translation(),
          q = roof.rotation();
        const geometry = new THREE.BoxGeometry(
            half.x * 2,
            half.y * 2,
            half.z * 2,
          ),
          mesh = new THREE.Mesh(geometry, canopyMaterial),
          edges = new THREE.EdgesGeometry(geometry);
        mesh.position.set(p.x, p.y, p.z);
        mesh.quaternion.set(q.x, q.y, q.z, q.w);
        // Polished acrylic edges catch the light, which is how clear
        // plastics read from above on a real machine.
        mesh.add(new THREE.LineSegments(edges, canopyEdgeMaterial));
        this.geometries.push(geometry, edges);
        this.scene.add(mesh);
        const pose = new THREE.Matrix4().compose(
          new THREE.Vector3(p.x, p.y, p.z),
          new THREE.Quaternion(q.x, q.y, q.z, q.w),
          new THREE.Vector3(1, 1, 1),
        );
        const inset = Math.min(0.007, half.x / 2, half.z / 2);
        if (half.x > 0.012 && half.z > 0.012)
          for (const [sx, sz] of [
            [-1, -1],
            [-1, 1],
            [1, -1],
            [1, 1],
          ])
            canopyScrews.push(
              pose
                .clone()
                .multiply(
                  new THREE.Matrix4().makeTranslation(
                    sx * (half.x - inset),
                    half.y + 0.001,
                    sz * (half.z - inset),
                  ),
                ),
            );
      }
      if (canopyScrews.length) {
        const screwHeads = new THREE.InstancedMesh(
          canopyScrewGeometry,
          screwInstancedMaterial,
          canopyScrews.length,
        );
        canopyScrews.forEach((pose, index) =>
          screwHeads.setMatrixAt(index, pose),
        );
        this.instances.push(screwHeads);
        this.scene.add(screwHeads);
      }
      // Return ramps: the track and cover are the colliders' own triangles,
      // drawn in the canopy acrylic so the rendered ramp is exactly the
      // physical one. The inlane rail is a steel strip like the other rails.
      const rampMaterial = canopyMaterial.clone();
      rampMaterial.side = THREE.DoubleSide;
      this.materials.push(rampMaterial);
      for (const ramp of this.game.ramps) {
        const { vertices, rampIndices, coverIndices, railIndices } =
          ramp.geometry;
        const position = new THREE.BufferAttribute(vertices, 3);
        const shell = new THREE.BufferGeometry();
        shell.setAttribute("position", position);
        shell.setIndex(
          new THREE.BufferAttribute(
            new Uint32Array([...rampIndices, ...coverIndices]),
            1,
          ),
        );
        shell.computeVertexNormals();
        const shellMesh = new THREE.Mesh(shell, rampMaterial),
          edges = new THREE.EdgesGeometry(shell, 25);
        // Draw after the opaque hardware seen through it.
        shellMesh.renderOrder = 1;
        shellMesh.add(new THREE.LineSegments(edges, canopyEdgeMaterial));
        const rail = new THREE.BufferGeometry();
        rail.setAttribute("position", position);
        rail.setIndex(new THREE.BufferAttribute(railIndices, 1));
        rail.computeVertexNormals();
        this.geometries.push(shell, edges, rail);
        this.scene.add(shellMesh, new THREE.Mesh(rail, railMaterial));
      }
      // Lock lanes: the chute is drawn from its collider triangles like the
      // ramps; a lamp under each well shows the lock's state.
      const lampGeometry = new THREE.CircleGeometry(0.009, 20);
      lampGeometry.rotateX(-Math.PI / 2);
      this.geometries.push(lampGeometry);
      for (const lock of this.game.lockControllers) {
        const { vertices, indices } = lock.hardware;
        const shell = new THREE.BufferGeometry();
        shell.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
        shell.setIndex(new THREE.BufferAttribute(indices, 1));
        shell.computeVertexNormals();
        const edges = new THREE.EdgesGeometry(shell, 25);
        const shellMesh = new THREE.Mesh(shell, rampMaterial);
        shellMesh.renderOrder = 1;
        shellMesh.add(new THREE.LineSegments(edges, canopyEdgeMaterial));
        this.geometries.push(shell, edges);
        this.scene.add(shellMesh);
        const lamps = (["front", "rear"] as const).map((stop) => {
          const material = new THREE.MeshStandardMaterial({
            color: 0x5a3a10,
            emissive: 0x000000,
            roughness: 0.4,
          });
          this.materials.push(material);
          const lamp = new THREE.Mesh(lampGeometry, material),
            floor = lock.hardware.wellFloor(stop);
          lamp.position.set(floor.x, floor.y + 0.0006, floor.z);
          this.scene.add(lamp);
          return material;
        });
        this.lockLamps.push(lamps);
      }
      for (const collider of this.feedColliders()) {
        const half = collider.halfExtents()!;
        const geometry = new THREE.BoxGeometry(
          half.x * 2,
          half.y * 2,
          half.z * 2,
        );
        const mesh = new THREE.Mesh(geometry, railMaterial);
        this.geometries.push(geometry);
        this.feedParts.push(mesh);
        this.scene.add(mesh);
      }
      const spinnerGeometry = new THREE.BoxGeometry(
          SPINNER_BLADE_HALF.width * 2,
          SPINNER_BLADE_HALF.height * 2,
          SPINNER_BLADE_HALF.thickness * 2,
        ),
        spinnerMaterial = new THREE.MeshStandardMaterial({
          color: 0x80b8c8,
          metalness: 0.6,
          roughness: 0.3,
        });
      // The blade hangs from the axle, which is the body's origin.
      spinnerGeometry.translate(0, -SPINNER_BLADE_HALF.height, 0);
      this.geometries.push(spinnerGeometry);
      this.materials.push(spinnerMaterial);
      for (let i = 0; i < this.game.spinners.length; i++) {
        const mesh = new THREE.Mesh(spinnerGeometry, spinnerMaterial);
        this.scene.add(mesh);
        this.spinnerMeshes.push(mesh);
      }
      const targetGeometry = new THREE.BoxGeometry(0.025, 0.036, 0.012),
        targetCapGeometry = new THREE.BoxGeometry(0.022, 0.002, 0.01),
        targetMaterial = new THREE.MeshStandardMaterial({
          color: 0xe4e2cf,
          metalness: 0.2,
          roughness: 0.4,
        });
      const targetCaps = colors.map(
        (color) =>
          new THREE.MeshStandardMaterial({
            color,
            roughness: 0.38,
            metalness: 0.12,
          }),
      );
      this.geometries.push(targetGeometry, targetCapGeometry);
      this.materials.push(targetMaterial, ...targetCaps);
      for (const bank of this.game.banks)
        for (let i = 0; i < bank.targets.length; i++) {
          const mesh = new THREE.Mesh(targetGeometry, targetMaterial);
          const cap = new THREE.Mesh(
            targetCapGeometry,
            targetCaps[bank.player - 1],
          );
          cap.position.y = 0.019;
          mesh.add(cap);
          this.scene.add(mesh);
          this.targets.push(mesh);
        }
      const bumperGeometry = new THREE.CylinderGeometry(0.035, 0.035, 0.05, 24);
      const bumperMaterial = new THREE.MeshStandardMaterial({
        color: 0xd9ad63,
        metalness: 0.65,
        roughness: 0.32,
      });
      if (this.environmentTarget) {
        bumperMaterial.envMap = this.environmentTarget.texture;
        bumperMaterial.envMapIntensity = 0.15;
      }
      this.geometries.push(bumperGeometry);
      this.materials.push(bumperMaterial);
      const capGeometry = new THREE.CircleGeometry(0.029, 32);
      capGeometry.rotateX(-Math.PI / 2);
      const capMaterial = new THREE.MeshStandardMaterial({
        map: placeholder,
        color: 0xf0dfb4,
        roughness: 0.5,
      });
      this.geometries.push(capGeometry);
      this.materials.push(capMaterial);
      // Decorative hardware follows the fixed bumper body; it does not alter
      // its collision envelope. The concentric rings suggest the steel skirt
      // and red rubber below the printed cap when viewed from above.
      const skirtGeometry = new THREE.TorusGeometry(0.0302, 0.0011, 8, 32);
      skirtGeometry.rotateX(Math.PI / 2);
      const rubberGeometry = new THREE.TorusGeometry(0.0328, 0.0022, 8, 32);
      rubberGeometry.rotateX(Math.PI / 2);
      const studGeometry = new THREE.CylinderGeometry(
        0.0025,
        0.0025,
        0.002,
        12,
      );
      const skirtMaterial = new THREE.MeshStandardMaterial({
        color: 0xb7b5a9,
        metalness: 0.85,
        roughness: 0.28,
      });
      const bumperRubber = new THREE.MeshStandardMaterial({
        map: placeholder,
        color: 0x8e2020,
        roughness: 0.6,
      });
      this.geometries.push(skirtGeometry, rubberGeometry, studGeometry);
      this.materials.push(skirtMaterial, bumperRubber);
      const settleRubber = trackArt();
      const loadingRubber = new THREE.TextureLoader().load(
        `${import.meta.env.BASE_URL}assets/textures/red-rubber-v1.png`,
        (texture) => {
          settleRubber();
          if (this.disposed) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = Math.min(
            8,
            this.renderer.capabilities.getMaxAnisotropy(),
          );
          this.textures.push(texture);
          for (const rubber of [flipperRubber, bumperRubber]) {
            rubber.color.setHex(0xffffff);
            rubber.map = texture;
          }
          this.renderer.initTexture(texture);
        },
        undefined,
        () => {
          settleRubber();
          loadingRubber.dispose();
        },
      );
      const settleCap = trackArt();
      const loadingCap = new THREE.TextureLoader().load(
        `${import.meta.env.BASE_URL}assets/textures/bumper-cap-v2.png`,
        (texture) => {
          settleCap();
          if (this.disposed) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          this.textures.push(texture);
          capMaterial.color.setHex(0xffffff);
          capMaterial.map = texture;
          this.renderer.initTexture(texture);
        },
        undefined,
        () => {
          settleCap();
          loadingCap.dispose();
        },
      );
      for (const [partGeometry, partMaterial, height] of [
        [bumperGeometry, bumperMaterial, 0],
        [capGeometry, capMaterial, 0.0255],
        [skirtGeometry, skirtMaterial, 0.0255],
        [rubberGeometry, bumperRubber, 0.024],
        [studGeometry, skirtMaterial, 0.027],
      ] as const) {
        const instances = new THREE.InstancedMesh(
          partGeometry,
          partMaterial,
          this.game.bumpers.length,
        );
        for (const [index, bumper] of this.game.bumpers.entries())
          instances.setMatrixAt(
            index,
            new THREE.Matrix4().makeTranslation(
              bumper.center.x,
              bumper.center.y + height,
              bumper.center.z,
            ),
          );
        instances.instanceMatrix.needsUpdate = true;
        this.instances.push(instances);
        this.scene.add(instances);
      }
      const slingMaterial = new THREE.MeshStandardMaterial({
        color: 0x8e2524,
        metalness: 0.02,
        roughness: 0.62,
        side: THREE.DoubleSide,
      });
      const slingTrim = new THREE.MeshStandardMaterial({
        color: 0xc7b78f,
        metalness: 0.8,
        roughness: 0.3,
        side: THREE.DoubleSide,
      });
      const slingPlastics = colors.map(
        (color) =>
          new THREE.MeshStandardMaterial({
            color,
            metalness: 0.15,
            roughness: 0.32,
            side: THREE.DoubleSide,
          }),
      );
      this.materials.push(slingMaterial, slingTrim, ...slingPlastics);
      const slingScrews = new THREE.InstancedMesh(
        screwGeometry,
        screwInstancedMaterial,
        this.game.slings.length * 3,
      );
      let slingScrewIndex = 0;
      for (const [slingIndex, sling] of this.game.slings.entries()) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
          "position",
          new THREE.BufferAttribute(sling.vertices, 3),
        );
        geometry.setIndex([
          0, 1, 2, 3, 5, 4, 0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 2, 3,
          0,
        ]);
        geometry.computeVertexNormals();
        this.geometries.push(geometry);
        this.scene.add(new THREE.Mesh(geometry, slingMaterial));
        // The inset plates follow the three actual top vertices, so the
        // ornament remains registered to the physical triangular switch.
        const top = [3, 4, 5].map((i) =>
          new THREE.Vector3().fromArray(sling.vertices, i * 3),
        );
        const center = top[0]
          .clone()
          .add(top[1])
          .add(top[2])
          .multiplyScalar(1 / 3);
        const plate = (
          scale: number,
          elevation: number,
          material: THREE.Material,
        ) => {
          const positions = top.flatMap((vertex) => {
            const p = center.clone().lerp(vertex, scale);
            p.y += elevation;
            return [p.x, p.y, p.z];
          });
          const plateGeometry = new THREE.BufferGeometry();
          plateGeometry.setAttribute(
            "position",
            new THREE.Float32BufferAttribute(positions, 3),
          );
          plateGeometry.computeVertexNormals();
          this.geometries.push(plateGeometry);
          this.scene.add(new THREE.Mesh(plateGeometry, material));
        };
        plate(0.91, 0.0005, slingTrim);
        plate(0.73, 0.001, slingPlastics[Math.floor(slingIndex / 2)]);
        for (const vertex of top) {
          const position = center.clone().lerp(vertex, 0.79);
          position.y += 0.002;
          slingScrews.setMatrixAt(
            slingScrewIndex++,
            new THREE.Matrix4().makeTranslation(
              position.x,
              position.y,
              position.z,
            ),
          );
        }
      }
      slingScrews.instanceMatrix.needsUpdate = true;
      this.instances.push(slingScrews);
      this.scene.add(slingScrews);
      // Footprints of hardware standing on the playfield, for the painted
      // contact shadows. Raised roofs and canopies are not included.
      const cuboidFootprint = (collider: RAPIER.Collider) => {
        const half = collider.halfExtents()!,
          p = collider.translation(),
          q = collider.rotation();
        const rotation = new THREE.Quaternion(q.x, q.y, q.z, q.w);
        return [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([i, k]) => {
          const corner = new THREE.Vector3(
            i * half.x,
            -half.y,
            k * half.z,
          ).applyQuaternion(rotation);
          return { x: p.x + corner.x, z: p.z + corner.z };
        });
      };
      const standsOnPlayfield = (collider: RAPIER.Collider) => {
        const half = collider.halfExtents()!,
          p = collider.translation();
        // Some guards extend past the cabinet; sample the crown at its edge.
        const x = THREE.MathUtils.clamp(p.x, -HALF_WIDTH, HALF_WIDTH),
          z = THREE.MathUtils.clamp(p.z, -HALF_DEPTH, HALF_DEPTH);
        return p.y - half.y < collaredHeight(x, z) + 0.03;
      };
      artFootprints = {
        circles: this.game.bumpers.map((bumper) => ({
          x: bumper.center.x,
          z: bumper.center.z,
          radius: 0.037,
        })),
        polygons: [
          ...this.game.slings.map((sling) =>
            [3, 4, 5].map((i) => ({
              x: sling.vertices[i * 3],
              z: sling.vertices[i * 3 + 2],
            })),
          ),
          ...[...staticRailColliders, ...this.game.barriers]
            .filter(standsOnPlayfield)
            .map(cuboidFootprint),
          ...this.game.ramps.map((ramp) => ramp.geometry.railOutline),
        ],
        lanes: laneFloors,
      };
      this.addCornerPlates(placeholder);
      this.addFrameHardware(screwInstancedMaterial);
      for (const [x, z, hx, hz] of [
        [-1.21, 0, 0.01, 0.685],
        [1.21, 0, 0.01, 0.685],
        [0, -0.685, 1.2, 0.01],
        [0, 0.685, 1.2, 0.01],
      ]) {
        const geometry = new THREE.BoxGeometry(hx * 2, 0.04, hz * 2),
          mesh = new THREE.Mesh(geometry, railMaterial);
        this.geometries.push(geometry);
        mesh.position.set(x, 0.04, z);
        this.scene.add(mesh);
      }
      root
        .querySelector<HTMLButtonElement>("[data-pause]")!
        .addEventListener("click", () => this.guardAction(() => this.pause()));
      root
        .querySelector<HTMLButtonElement>("[data-mute]")!
        .addEventListener("click", () =>
          this.guardAction(() => this.toggleMute()),
        );
      root
        .querySelector<HTMLButtonElement>("[data-fullscreen]")!
        .addEventListener("click", () => {
          const shell = this.root.querySelector<HTMLElement>(".game-shell")!;
          const status = this.root.querySelector<HTMLElement>(
            "[data-fullscreen-status]",
          )!;
          status.hidden = true;
          status.textContent = "";
          const attempt = ++this.fullscreenAttempt;
          const action = async () => {
            if (document.fullscreenElement === shell)
              await document.exitFullscreen();
            else if (document.fullscreenElement)
              throw new Error("Another element is fullscreen");
            else await shell.requestFullscreen();
          };
          void action().catch(() => {
            if (this.disposed || attempt !== this.fullscreenAttempt) return;
            status.textContent =
              "Fullscreen is unavailable. You can continue playing in the window.";
            status.hidden = false;
          });
        });
      root
        .querySelector<HTMLButtonElement>("[data-exit]")!
        .addEventListener("click", () => this.guardAction(() => this.exit()));
      root
        .querySelector<HTMLButtonElement>("[data-reset]")
        ?.addEventListener("click", () =>
          this.guardAction(() => this.restart()),
        );
      window.addEventListener("keydown", this.guardedKeyDown);
      window.addEventListener("keyup", this.guardedKeyUp);
      root.addEventListener("pointerdown", this.guardedPointerDown);
      window.addEventListener("blur", this.guardedBlur);
      window.addEventListener("gamepaddisconnected", this.guardedPadDisconnect);
      document.addEventListener("visibilitychange", this.guardedVisibility);
      document.addEventListener("fullscreenchange", this.onFullscreenChange);
      this.current = this.capture();
      this.previous = this.current;
      if (import.meta.env.DEV) {
        this.fixture = {
          state: () => ({
            tick: this.game.rules.match.tick,
            phase: this.game.rules.match.phase,
          }),
          useRealClock: () => {
            this.deterministicFixture = false;
            this.fixtureClock = performance.now();
            this.scheduler.reset();
          },
          advance: (ticks) => {
            if (
              !Number.isSafeInteger(ticks) ||
              ticks < 0 ||
              ticks > MATCH_TICKS
            )
              throw new RangeError("Invalid fixture tick count");
            for (
              let i = 0;
              i < ticks && this.game.rules.match.phase === "running";
              i++
            ) {
              this.stepGame();
              if (this.game.faultMessage) {
                const fault = this.game.faultMessage;
                this.pause();
                throw new Error(`Simulation fault during fixture: ${fault}`);
              }
            }
            this.scheduler.reset();
            this.current = this.capture();
            this.previous = this.current;
            this.sync();
            return {
              tick: this.game.rules.match.tick,
              phase: this.game.rules.match.phase,
            };
          },
          setMissingElapsed: (ms) => {
            if (
              !this.paused ||
              !this.hasMissingDevice() ||
              !Number.isFinite(ms) ||
              ms < 0
            )
              throw new Error("No missing device to time");
            this.missingSince = performance.now() - ms;
            this.updateAbandonAvailability(performance.now());
          },
          appliedCommands: () =>
            this.fixtureCommands.map((command) => ({ ...command })),
          markerProjection: () => {
            this.camera.updateMatrixWorld();
            return [...this.balls].flatMap(([id, mesh]) => {
              const marker = this.markers.get(id);
              if (!mesh.visible || !marker || marker.hidden) return [];
              const point = mesh.position.clone().project(this.camera);
              return [
                {
                  expectedX: (point.x * 0.5 + 0.5) * 100,
                  expectedY: (0.5 - point.y * 0.5) * 100,
                  actualX: Number.parseFloat(marker.style.left),
                  actualY: Number.parseFloat(marker.style.top),
                },
              ];
            });
          },
          renderStats: () => ({
            drawCalls: this.renderer.info.render.calls,
            triangles: this.renderer.info.render.triangles,
            geometries: this.renderer.info.memory.geometries,
            textures: this.renderer.info.memory.textures,
            programs: this.renderer.info.programs?.length ?? 0,
          }),
          frameTimings: () =>
            this.fixtureFrames.map((sample) => ({ ...sample })),
          mechanismAlignment: () => {
            const error = (mesh: THREE.Object3D, pose: Pose) =>
              mesh.position.distanceTo(pose.position) +
              mesh.quaternion
                .clone()
                .normalize()
                .angleTo(pose.rotation.clone().normalize());
            return {
              targetErrors: this.targets.map((mesh, i) =>
                error(mesh, this.current.targets[i]),
              ),
              spinnerErrors: this.spinnerMeshes.map((mesh, i) =>
                error(mesh, this.current.spinners[i]),
              ),
              railErrors: staticRailColliders.map((collider, i) => {
                const matrix = new THREE.Matrix4();
                staticRails.getMatrixAt(i, matrix);
                const position = new THREE.Vector3(),
                  rotation = new THREE.Quaternion(),
                  scale = new THREE.Vector3(),
                  p = collider.translation(),
                  q = collider.rotation(),
                  half = collider.halfExtents()!;
                matrix.decompose(position, rotation, scale);
                return (
                  position.distanceTo(new THREE.Vector3(p.x, p.y, p.z)) +
                  rotation
                    .normalize()
                    .angleTo(
                      new THREE.Quaternion(q.x, q.y, q.z, q.w).normalize(),
                    ) +
                  scale.distanceTo(
                    new THREE.Vector3(2 * half.x, 2 * half.y, 2 * half.z),
                  )
                );
              }),
            };
          },
        };
        window.__quadricochetFixture = this.fixture;
      }
      this.resize();
      this.prewarm(pendingArt);
      window.addEventListener("resize", this.guardedResize);
      // A practice reset keeps the selection, including a seat whose device
      // disconnected; ask for it again instead of starting play without it.
      if (this.hasMissingDevice()) this.pause();
      this.animation = requestAnimationFrame(this.draw);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }
  /**
   * Compile every shader program and let the artwork settle before the start
   * countdown, so neither happens during play. The ball meshes and shadows
   * are created first so their programs are included. A stalled compile or
   * request cannot hold the countdown longer than the timeout.
   */
  /**
   * Enamel identity plates on the solid chamfers that seal each cabinet
   * corner, as in the approved concept. They lie on top of the chamfer,
   * outside the playable envelope, and change no collider.
   */
  private addCornerPlates(placeholder: THREE.Texture): void {
    const screwGeometry = new THREE.CylinderGeometry(0.0042, 0.0042, 0.002, 14);
    const screwMaterial = new THREE.MeshStandardMaterial({
      color: 0xc9cbc4,
      metalness: 0.85,
      roughness: 0.3,
    });
    const screws = new THREE.InstancedMesh(
      screwGeometry,
      screwMaterial,
      this.game.cornerFillers.length * 3,
    );
    this.geometries.push(screwGeometry);
    this.materials.push(screwMaterial);
    this.instances.push(screws);
    this.game.cornerFillers.forEach((filler, index) => {
      const player = players[index];
      const top: THREE.Vector2[] = [];
      let height = 0;
      for (let i = 0; i < filler.vertices.length; i += 6) {
        top.push(
          new THREE.Vector2(filler.vertices[i + 3], filler.vertices[i + 5]),
        );
        height = filler.vertices[i + 4];
      }
      if (top.length !== 3) return;
      // Inset the triangle evenly by scaling it about its incenter.
      const sides = [0, 1, 2].map((i) =>
        top[(i + 1) % 3].distanceTo(top[(i + 2) % 3]),
      );
      const perimeter = sides[0] + sides[1] + sides[2];
      const incenter = new THREE.Vector2();
      top.forEach((vertex, i) =>
        incenter.addScaledVector(vertex, sides[i] / perimeter),
      );
      const area = Math.abs(
        (top[1].x - top[0].x) * (top[2].y - top[0].y) -
          (top[2].x - top[0].x) * (top[1].y - top[0].y),
      );
      const inradius = area / perimeter;
      const inset = (distance: number) =>
        top.map((vertex) =>
          incenter.clone().lerp(vertex, (inradius - distance) / inradius),
        );
      const plate = inset(0.012);
      const shape = new THREE.Shape();
      plate.forEach((vertex, i) => {
        // Round each corner with a short curve through the vertex.
        const previous = plate[(i + 2) % 3],
          next = plate[(i + 1) % 3];
        const from = vertex.clone().lerp(previous, 0.09),
          to = vertex.clone().lerp(next, 0.09);
        if (i === 0) shape.moveTo(from.x, -from.y);
        else shape.lineTo(from.x, -from.y);
        shape.quadraticCurveTo(vertex.x, -vertex.y, to.x, -to.y);
      });
      shape.closePath();
      const geometry = new THREE.ShapeGeometry(shape, 6);
      geometry.rotateX(-Math.PI / 2);
      const minX = Math.min(...top.map((v) => v.x)),
        minZ = Math.min(...top.map((v) => v.y)),
        extent = Math.max(
          Math.max(...top.map((v) => v.x)) - minX,
          Math.max(...top.map((v) => v.y)) - minZ,
        );
      const position = geometry.getAttribute("position");
      const uv = geometry.getAttribute("uv");
      for (let i = 0; i < position.count; i++)
        uv.setXY(
          i,
          (position.getX(i) - minX) / extent,
          1 - (position.getZ(i) - minZ) / extent,
        );
      uv.needsUpdate = true;
      geometry.computeVertexNormals();

      const size = 512,
        art = document.createElement("canvas");
      art.width = size;
      art.height = size;
      const context = art.getContext("2d");
      const enamel = ENAMEL_COLORS[player];
      const material = new THREE.MeshPhysicalMaterial({
        map: placeholder,
        color: enamel,
        metalness: 0.08,
        roughness: 0.42,
        clearcoat: 0.6,
        clearcoatRoughness: 0.3,
      });
      if (context) {
        const toCanvas = (v: THREE.Vector2): [number, number] => [
          ((v.x - minX) / extent) * size,
          ((v.y - minZ) / extent) * size,
        ];
        context.fillStyle = enamel;
        context.fillRect(0, 0, size, size);
        const shade = context.createLinearGradient(0, 0, size, size);
        shade.addColorStop(0, "rgba(255, 245, 220, 0.18)");
        shade.addColorStop(1, "rgba(40, 20, 0, 0.22)");
        context.fillStyle = shade;
        context.fillRect(0, 0, size, size);
        // Cream pinstripe just inside the plate edge.
        context.strokeStyle = "#f2e6c8";
        context.lineWidth = 0.003 * (size / extent);
        context.lineJoin = "round";
        context.beginPath();
        inset(0.021).forEach((vertex, i) =>
          i
            ? context.lineTo(...toCanvas(vertex))
            : context.moveTo(...toCanvas(vertex)),
        );
        context.closePath();
        context.stroke();
        // The seat's shape as a cream outline, upright on screen.
        const [cx, cy] = toCanvas(incenter);
        const r = inradius * 0.52 * (size / extent);
        context.lineWidth = 0.0058 * (size / extent);
        context.beginPath();
        if (player === 1) {
          context.moveTo(cx, cy - r);
          context.lineTo(cx + r * 0.95, cy + r * 0.68);
          context.lineTo(cx - r * 0.95, cy + r * 0.68);
          context.closePath();
        } else if (player === 2)
          context.rect(cx - r * 0.72, cy - r * 0.72, r * 1.44, r * 1.44);
        else if (player === 3) {
          context.moveTo(cx, cy - r);
          context.lineTo(cx + r * 0.8, cy);
          context.lineTo(cx, cy + r);
          context.lineTo(cx - r * 0.8, cy);
          context.closePath();
        } else context.arc(cx, cy, r * 0.8, 0, 2 * Math.PI);
        context.stroke();
        const texture = new THREE.CanvasTexture(art);
        texture.colorSpace = THREE.SRGBColorSpace;
        this.textures.push(texture);
        material.map = texture;
        material.color.setHex(0xffffff);
      }
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.y = height + 0.0005;
      this.geometries.push(geometry);
      this.materials.push(material);
      this.scene.add(mesh);
      plate.forEach((vertex, i) => {
        const p = incenter.clone().lerp(vertex, 0.8);
        screws.setMatrixAt(
          index * 3 + i,
          new THREE.Matrix4().makeTranslation(p.x, height + 0.0015, p.y),
        );
      });
    });
    screws.instanceMatrix.needsUpdate = true;
    this.scene.add(screws);
  }

  /** Carriage bolts along the stainless frame; presentation only. */
  private addFrameHardware(material: THREE.Material): void {
    const positions: [number, number][] = [];
    for (const side of [-1, 1]) {
      for (let z = -0.6; z <= 0.6001; z += 0.3)
        positions.push([side * 1.245, z]);
      for (let x = -1.0; x <= 1.0001; x += 0.4)
        positions.push([x, side * 0.703]);
    }
    const geometry = new THREE.SphereGeometry(
      0.0058,
      14,
      6,
      0,
      2 * Math.PI,
      0,
      Math.PI / 2,
    );
    geometry.scale(1, 0.45, 1);
    const bolts = new THREE.InstancedMesh(geometry, material, positions.length);
    positions.forEach(([x, z], i) =>
      bolts.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0.045, z)),
    );
    bolts.instanceMatrix.needsUpdate = true;
    this.geometries.push(geometry);
    this.instances.push(bolts);
    this.scene.add(bolts);
  }

  private prewarm(pendingArt: readonly Promise<void>[]): void {
    this.sync();
    const compiled = this.renderer
      .compileAsync(this.scene, this.camera)
      .catch(() => {
        // Programs that did not compile ahead of time compile on first use.
      });
    const timeout = new Promise<void>((resolve) =>
      setTimeout(resolve, PREWARM_TIMEOUT_MS),
    );
    void Promise.race([Promise.all([compiled, ...pendingArt]), timeout]).then(
      () => {
        this.warm = true;
      },
    );
  }
  private readonly resize = (): void => {
    const bounds = this.frame.getBoundingClientRect();
    this.frameWidth = bounds.width;
    this.frameHeight = bounds.height;
    this.markerSizes.clear();
    const cap =
      this.preferences.quality === "low"
        ? 1
        : this.preferences.quality === "high"
          ? 2
          : 1.5;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, cap));
    this.renderer.setSize(bounds.width, bounds.height, false);
  };
  private readonly draw = (now: number): void => {
    if (this.disposed) return;
    try {
      this.drawFrame(now);
    } catch (error) {
      this.showFatalFrameError(error);
    }
  };
  private showFatalFrameError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    try {
      if (this.recording && !this.replayPublished) {
        if (this.recording.replay) this.publishReplay();
        else {
          this.replayPublished = true;
          this.onReplay(
            null,
            this.recording.error ?? "The session stopped unexpectedly",
          );
        }
      }
    } catch {
      // A replay copy or callback can itself fail. It must not prevent the
      // original error from being shown or final results from being retained.
      this.replayPublished = true;
      try {
        this.onReplay(null, "The replay could not be saved");
      } catch {
        // Presentation of the game failure takes priority over replay status.
      }
    }
    if (this.game.rules.match.phase === "results") {
      if (this.resultsRecovery) {
        // A second failure may arise inside the recovery frame itself, so no
        // later callback is guaranteed. Stop any pending callback and leave
        // the already rendered mouse/keyboard controls available.
        cancelAnimationFrame(this.animation);
        this.rematchReady.clear();
        this.padIndices = [];
        for (const player of players)
          if (this.selection.devices[player - 1]?.kind === "gamepad")
            this.selection.devices[player - 1] = null;
        try {
          this.renderResults();
        } catch {
          for (const button of this.overlay.querySelectorAll<HTMLButtonElement>(
            "[data-ready-control]",
          ))
            button.disabled = true;
        }
        const note = this.root.querySelector<HTMLElement>(".game-note");
        if (note)
          note.textContent = `Controller polling stopped: ${message}. Final results are preserved; use the on-screen controls.`;
        return;
      }
      try {
        this.audio.stop();
      } catch {
        // Final scores must remain available even if audio cleanup fails.
      }
      this.stopVibration();
      try {
        this.resultsRendered = true;
        this.renderResults();
        const note = this.root.querySelector<HTMLElement>(".game-note");
        if (note)
          note.textContent = `Presentation stopped: ${message}. Final results are preserved.`;
        this.resultsRecovery = true;
        // A guarded event can fail between frames, when the previous frame is
        // still queued. Replace it instead of starting a second polling loop.
        cancelAnimationFrame(this.animation);
        this.animation = requestAnimationFrame(this.draw);
        return;
      } catch {
        // Fall through to the recovery screen if results cannot be rendered.
      }
    }
    this.dispose();
    const section = document.createElement("section");
    section.setAttribute("role", "alert");
    const heading = document.createElement("h1");
    heading.textContent = "Game stopped";
    const detail = document.createElement("p");
    detail.textContent = `The session could not continue: ${message}`;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Return to lobby";
    button.addEventListener("click", () => this.onLobby());
    section.append(heading, detail, button);
    this.root.replaceChildren(section);
    button.focus();
  }
  private readonly drawFrame = (now: number): void => {
    if (this.disposed) return;
    const frameStart = import.meta.env.DEV ? performance.now() : 0;
    let simulationMs = 0,
      ticks = 0,
      performancePause = false;
    let pads: { index: number; buttons: readonly GamepadButton[] }[] = [];
    try {
      pads = Array.from(navigator.getGamepads?.() ?? [])
        .filter((pad): pad is Gamepad => !!pad)
        .map((pad) => ({ index: pad.index, buttons: pad.buttons }));
    } catch {
      // Treat an unavailable Gamepad API as disconnected controllers.
    }
    for (const pad of pads) {
      const pressed = !!pad.buttons[9]?.pressed;
      const assigned = this.activePlayers().some((player) => {
        const device = this.selection.devices[player - 1];
        return device?.kind === "gamepad" && device.index === pad.index;
      });
      if (assigned && pressed && !this.padMenuHeld.get(pad.index)) this.pause();
      this.padMenuHeld.set(pad.index, pressed);
    }
    for (const index of this.padMenuHeld.keys())
      if (!pads.some((pad) => pad.index === index))
        this.padMenuHeld.delete(index);
    const indices = pads.map((p) => p.index).sort((a, b) => a - b);
    for (const [player, index] of this.freshPadLaunchUnknown) {
      const device = this.selection.devices[player - 1];
      if (device?.kind !== "gamepad" || device.index !== index) {
        this.freshPadLaunchUnknown.delete(player);
        continue;
      }
      const pad = pads.find((candidate) => candidate.index === index);
      if (!pad) continue;
      if (
        this.preferences.gamepads[player].launch.some((buttonIndex) => {
          const button = pad.buttons[buttonIndex];
          return gamepadButtonPressed(button, false);
        })
      )
        this.freshPadLaunchHolds.set(player, index);
      this.freshPadLaunchUnknown.delete(player);
    }
    for (const [player, index] of this.freshPadLaunchHolds) {
      const device = this.selection.devices[player - 1];
      if (device?.kind !== "gamepad" || device.index !== index) {
        this.freshPadLaunchHolds.delete(player);
        continue;
      }
      const pad = pads.find((candidate) => candidate.index === index);
      if (
        pad &&
        this.preferences.gamepads[player].launch.every((buttonIndex) => {
          const button = pad.buttons[buttonIndex];
          return !gamepadButtonPressed(button, true);
        })
      )
        this.freshPadLaunchHolds.delete(player);
    }
    const sampledPads = pads.map((pad) => {
      const player = this.activePlayers().find(
        (candidate) => this.freshPadLaunchHolds.get(candidate) === pad.index,
      );
      if (!player) return pad;
      const buttons = [...pad.buttons];
      for (const index of this.preferences.gamepads[player].launch)
        buttons[index] = { pressed: false, touched: false, value: 0 };
      return { index: pad.index, buttons };
    });
    const missing = this.input.samplePads(
      sampledPads,
      this.resultsRecovery ? now : performance.now(),
    );
    this.handleMissing(missing);
    for (const player of this.launchNeedsRelease) {
      const device = this.selection.devices[player - 1];
      if (device?.kind !== "gamepad") continue;
      const pad = pads.find((candidate) => candidate.index === device.index);
      if (
        pad &&
        this.preferences.gamepads[player].launch.every((index) => {
          const button = pad.buttons[index];
          return !gamepadButtonPressed(button, true);
        })
      ) {
        this.launchNeedsRelease.delete(player);
        this.pauseLaunchHeld.set(player, false);
        this.resultsLaunchHeld.set(player, false);
      }
    }
    if (indices.join(",") !== this.padIndices.join(",")) {
      this.padIndices = indices;
      if (this.paused) this.renderPause();
      else if (this.resultsRendered) this.renderResults();
    }
    if (this.paused) {
      const snapshot = this.input.snapshot(this.game.rules.match.tick);
      for (const player of this.activePlayers()) {
        const held = !!snapshot.find(
            (c) => c.player === player && c.action === "launch" && c.pressed,
          ),
          previous = this.pauseLaunchHeld.get(player) ?? false;
        if (held && !previous && !this.launchNeedsRelease.has(player))
          this.acknowledge(player);
        this.pauseLaunchHeld.set(player, held);
      }
      this.updateAbandonAvailability(now);
    }
    if (this.resultsRendered && this.game.rules.match.phase === "results") {
      const snapshot = this.input.snapshot(this.game.rules.match.tick);
      for (const player of players) {
        const held = !!snapshot.find(
          (c) => c.player === player && c.action === "launch" && c.pressed,
        );
        if (
          held &&
          !this.resultsLaunchHeld.get(player) &&
          !this.launchNeedsRelease.has(player)
        )
          this.readyRematch(player);
        this.resultsLaunchHeld.set(player, held);
      }
    }
    if (this.resultsRecovery) {
      this.animation = requestAnimationFrame(this.draw);
      return;
    }
    if (this.countdownMode) {
      // Hold the first count until the scene is prewarmed; later countdowns
      // (resume, rematch reuse a fresh view) pass straight through.
      if (this.countdownStart === null && this.warm) this.countdownStart = now;
      const seconds =
        this.countdownStart === null
          ? 3
          : Math.ceil(3 - (now - this.countdownStart) / 1000);
      this.showCountdown(seconds);
      if (seconds <= 0) {
        if (this.countdownMode === "start") {
          if (this.recording) this.recording.start();
          else this.game.start();
        } else {
          if (this.recording) this.recording.resume();
          else this.game.resume();
        }
        this.countdownMode = null;
        this.countdownStart = null;
        if (this.game.rules.match.phase === "paused") {
          this.paused = true;
          this.pauseReady.clear();
          this.renderPause();
        }
        this.input.discardPending();
        this.restoreInput = this.input.snapshot(this.game.rules.match.tick);
        this.scheduler.reset();
      }
    } else if (this.game.rules.match.phase === "running") {
      const simulationStart = import.meta.env.DEV ? performance.now() : 0;
      // Integration tests assert behavior, not the host's rendering throughput.
      const frameTime = this.deterministicFixture
        ? (this.fixtureClock += 1000 / 60)
        : now;
      const result = this.scheduler.frame(frameTime, () => {
        this.driveComputers();
        const commands = this.input.consume(
          this.game.rules.match.tick,
          this.restoreInput ?? [],
        );
        this.restoreInput = null;
        if (import.meta.env.DEV) {
          this.fixtureCommands.push(...commands);
          if (this.fixtureCommands.length > 256)
            this.fixtureCommands.splice(0, this.fixtureCommands.length - 256);
        }
        this.previous = this.current;
        const advanced = this.stepGame(commands);
        this.current = this.capture();
        if (!advanced) return "incomplete";
        if (this.game.rules.match.phase !== "running") return "stop";
      });
      if (import.meta.env.DEV) {
        simulationMs = performance.now() - simulationStart;
        ticks = result.ticks;
        performancePause = result.performancePause;
      }
      this.alpha =
        this.selection.mode === "competitive" &&
        this.game.rules.match.tick >= MATCH_TICKS
          ? 1
          : result.alpha;
      if (result.performancePause || this.game.faultMessage)
        this.pause(
          result.performancePause
            ? "The game paused because it could not keep up. Ready each seat to resume."
            : null,
        );
    }
    this.sync();
    this.showRecordingError();
    const cues = this.game.takeCues();
    this.tryAudio(() => {
      if (
        !this.paused &&
        !this.countdownMode &&
        this.game.rules.match.phase === "running" &&
        this.audio.needsRollingTelemetry
      ) {
        if (
          this.rollingTelemetry === null ||
          ++this.rollingTelemetryAge >= ROLLING_TELEMETRY_SAMPLE_FRAMES
        ) {
          this.rollingTelemetry = this.game.surfaceMotion();
          this.rollingTelemetryAge = 0;
        }
        this.audio.updateRolling(this.rollingTelemetry, now);
      } else {
        // A snapshot from before a pause or countdown must not be replayed.
        this.rollingTelemetry = null;
        this.audio.stopRolling();
      }
      if (!this.paused) this.audio.play(cues);
      // Like an arcade jukebox, the music keeps playing from the countdown
      // through the results screen; pause, a hidden tab or a blurred window
      // silence it, and leaving the game view stops it.
      this.audio.setMusicPlaying(
        !this.paused && !document.hidden && document.hasFocus(),
      );
    });
    if (!this.paused && this.preferences.vibration)
      for (const cue of cues) {
        if (cue.kind !== "flipper" || !cue.player) continue;
        const device = this.selection.devices[cue.player - 1];
        if (device?.kind !== "gamepad") continue;
        try {
          const actuator =
            navigator.getGamepads?.()[device.index]?.vibrationActuator;
          if (actuator) {
            void actuator
              .playEffect("dual-rumble", {
                duration: 35,
                weakMagnitude: 0.25,
                strongMagnitude: 0.1,
              })
              .catch(() => {});
          }
        } catch {
          // Unsupported haptics must not interrupt a match.
        }
      }
    const renderStart = import.meta.env.DEV ? performance.now() : 0;
    this.renderer.render(this.scene, this.camera);
    if (import.meta.env.DEV) {
      const end = performance.now();
      this.fixtureFrames.push({
        now,
        frameMs: end - frameStart,
        simulationMs,
        renderMs: end - renderStart,
        ticks,
        performancePause,
      });
      if (this.fixtureFrames.length > 300) this.fixtureFrames.shift();
    }
    this.animation = requestAnimationFrame(this.draw);
  };
  private capture(): Snapshot {
    const pose = (
      body: {
        translation(): { x: number; y: number; z: number };
        rotation(): { x: number; y: number; z: number; w: number };
      },
      controller: PlayerId | null,
    ): Pose => {
      const p = body.translation(),
        q = body.rotation();
      return {
        body,
        position: new THREE.Vector3(p.x, p.y, p.z),
        rotation: new THREE.Quaternion(q.x, q.y, q.z, q.w),
        controller,
      };
    };
    return {
      flippers: this.game.flippers.map((f) => pose(f.physics.body, null)),
      targets: this.game.banks.flatMap((bank) =>
        bank.targets.map((target) => pose(target.body, null)),
      ),
      spinners: this.game.spinners.map((spinner) => pose(spinner.body, null)),
      balls: new Map(
        this.game
          .getBallBodies()
          .map((b) => [b.id, pose(b.body, b.controller)]),
      ),
    };
  }
  private stepGame(commands: readonly InputCommand[] = []): boolean {
    if (this.recording) return this.recording.advance(commands);
    for (const command of commands)
      this.game.setAction(command.player, command.action, command.pressed);
    return this.game.step();
  }
  private showRecordingError(): void {
    const error = this.recording?.error;
    if (!error || this.recordingErrorShown) return;
    this.recordingErrorShown = true;
    const note = this.root.querySelector<HTMLElement>(".game-note");
    if (note) note.textContent = `Replay recording stopped: ${error}`;
  }
  private publishReplay(): ReplayV2 | null {
    if (this.publishedReplay) return this.publishedReplay;
    const replay = this.recording?.replay ?? null;
    if (replay && !this.replayPublished) {
      this.replayPublished = true;
      this.publishedReplay = replay;
      this.onReplay(replay, null);
    } else if (this.recording?.error && !this.replayPublished) {
      this.replayPublished = true;
      this.onReplay(null, this.recording.error);
    }
    return replay;
  }
  private applyPose(
    mesh: THREE.Object3D,
    current: Pose,
    previous: Pose | undefined,
  ): void {
    if (previous && previous.body === current.body) {
      mesh.position.copy(previous.position).lerp(current.position, this.alpha);
      mesh.quaternion
        .copy(previous.rotation)
        .slerp(current.rotation, this.alpha);
    } else {
      mesh.position.copy(current.position);
      mesh.quaternion.copy(current.rotation);
    }
  }
  private feedColliders() {
    return [
      ...this.game.feeds.flatMap((feed) => [
        feed.gate.collider,
        feed.pusher.collider,
      ]),
      ...this.game.serviceTrays.flatMap((tray) => [
        tray.gate.collider,
        tray.entryGate.collider,
        tray.stop.collider,
        tray.pusher.collider,
      ]),
      ...this.game.lockControllers.flatMap(
        (lock) => lock.hardware.movingColliders,
      ),
      ...this.game.serviceOverflows.flatMap((pocket, index) => [
        pocket.gate.collider,
        pocket.pusher.collider,
        this.game.serviceChutes[index].outerWall.collider,
        ...this.game.serviceChutes[index].sideWalls.map(
          (wall) => wall.collider,
        ),
      ]),
    ];
  }
  private sync(): void {
    const search = this.game.feederSearchSeats;
    const searchStatus = this.root.querySelector<HTMLElement>(
      "[data-search-status]",
    )!;
    const searchText = search.length
      ? `Searching shooter ${search.join(", ")}.`
      : "";
    if (searchStatus.textContent !== searchText)
      searchStatus.textContent = searchText;
    searchStatus.hidden = !search.length;
    this.feedColliders().forEach((collider, index) => {
      const p = collider.translation(),
        q = collider.rotation();
      this.feedParts[index].position.set(p.x, p.y, p.z);
      this.feedParts[index].quaternion.set(q.x, q.y, q.z, q.w);
    });
    // A lit lock lights its first well; holding one ball lights both; a
    // multiball release flashes them.
    const flash = Math.floor(this.game.rules.match.tick / 30) % 2 === 0;
    this.game.locks.forEach((cycle, index) => {
      const [front, rear] = this.lockLamps[index] ?? [];
      if (!front || !rear) return;
      const on = (material: THREE.MeshStandardMaterial, lit: boolean) =>
        material.emissive.setHex(lit ? 0xffa020 : 0x000000);
      const state = cycle.state;
      on(
        front,
        state === "lit" ||
          state === "one-held" ||
          (state === "releasing" && flash),
      );
      on(rear, state === "one-held" || (state === "releasing" && flash));
    });
    this.game.lanes.forEach((lane, index) => {
      const p = lane.plunger.body.translation(),
        q = lane.plunger.body.rotation();
      this.plungers[index].position.set(p.x, p.y, p.z);
      this.plungers[index].quaternion.set(q.x, q.y, q.z, q.w);
      const fp = lane.flap.body.translation(),
        fq = lane.flap.body.rotation();
      this.shooterFlaps[index].position.set(fp.x, fp.y, fp.z);
      this.shooterFlaps[index].quaternion.set(fq.x, fq.y, fq.z, fq.w);
    });
    this.current.flippers.forEach((pose, i) =>
      this.applyPose(this.flippers[i], pose, this.previous.flippers[i]),
    );
    this.current.targets.forEach((pose, i) =>
      this.applyPose(this.targets[i], pose, this.previous.targets[i]),
    );
    this.current.spinners.forEach((pose, i) =>
      this.applyPose(this.spinnerMeshes[i], pose, this.previous.spinners[i]),
    );
    for (const mesh of this.balls.values()) mesh.visible = false;
    for (const shadow of this.ballShadows.values()) shadow.visible = false;
    for (const marker of this.markers.values()) marker.hidden = true;
    for (const [id, pose] of this.current.balls) {
      let mesh = this.balls.get(id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.ballGeometry, this.ballMaterial);
        this.scene.add(mesh);
        this.balls.set(id, mesh);
      }
      this.applyPose(mesh, pose, this.previous.balls.get(id));
      const p = mesh.position;
      if (this.shadowTexture) {
        let shadow = this.ballShadows.get(id);
        if (!shadow) {
          const material = new THREE.SpriteMaterial({
            map: this.shadowTexture,
            transparent: true,
            depthWrite: false,
            opacity: 0.45,
          });
          this.materials.push(material);
          shadow = new THREE.Sprite(material);
          this.scene.add(shadow);
          this.ballShadows.set(id, shadow);
        }
        const ground = collaredHeight(p.x, p.z),
          elevation = p.y - ground;
        shadow.visible = elevation >= 0.012 && elevation < 0.22;
        shadow.position.set(p.x, ground + 0.002, p.z);
        const size = 0.04 + Math.max(0, elevation - 0.014) * 0.1;
        shadow.scale.set(size, size, 1);
        (shadow.material as THREE.SpriteMaterial).opacity =
          0.45 * Math.max(0, 1 - Math.max(0, elevation - 0.014) / 0.21);
      }
      // Let the playfield's depth buffer hide a ball only when geometry
      // actually covers it; it can remain visible through the drain opening.
      mesh.visible = true;
      let marker = this.markers.get(id);
      if (!marker) {
        marker = document.createElement("span");
        marker.className = "ball-marker";
        marker.setAttribute("aria-hidden", "true");
        this.frame.append(marker);
        this.markers.set(id, marker);
        this.markerIds.set(marker, id);
        if (!this.markerObserver && typeof ResizeObserver !== "undefined") {
          this.markerObserver = new ResizeObserver((entries) => {
            if (this.disposed) return;
            for (const entry of entries) {
              if (entry.target === this.frame) {
                this.guardedResize();
                continue;
              }
              const ballId = this.markerIds.get(entry.target);
              if (ballId) this.markerSizes.delete(ballId);
            }
          });
          this.markerObserver.observe(this.frame);
        }
        this.markerObserver?.observe(marker, { box: "border-box" });
      }
      marker.hidden =
        this.game.isBallFeeding(id) ||
        hiddenBelowPlayfield({ translation: () => p });
      const label = pose.controller === null ? "–" : String(pose.controller);
      if (marker.textContent !== label) {
        marker.textContent = label;
        if (pose.controller === null) delete marker.dataset.seatColor;
        else marker.dataset.seatColor = String(pose.controller);
        this.markerSizes.delete(id);
      }
      const x = p.x / (2 * VIEW_HALF_WIDTH) + 0.5;
      const y = p.z / (2 * VIEW_HALF_DEPTH) + 0.5;
      const positionKey = `${x.toFixed(4)}:${y.toFixed(4)}`;
      if (this.markerPositions.get(id) !== positionKey) {
        marker.style.left = `${x * 100}%`;
        marker.style.top = `${y * 100}%`;
        this.markerPositions.set(id, positionKey);
      }
      if (!marker.hidden) {
        let size = this.markerSizes.get(id);
        if (!size) {
          const rect = marker.getBoundingClientRect();
          size = { width: rect.width, height: rect.height };
          this.markerSizes.set(id, size);
        }
        const anchorX = x * this.frameWidth,
          anchorY = y * this.frameHeight;
        const preferredX =
          anchorX + 9 + size.width > this.frameWidth ? -9 - size.width : 9;
        const preferredY = anchorY - 18 < 0 ? 9 : -18;
        const clampOffset = (
          value: number,
          anchor: number,
          extent: number,
          size: number,
        ) => Math.max(-anchor, Math.min(value, extent - anchor - size));
        // The clamped offsets depend on the frame size as well as the
        // anchor, so a resize must invalidate an otherwise unchanged key.
        const offsetKey = `${positionKey}:${size.width}:${size.height}:${this.frameWidth}:${this.frameHeight}`;
        if (this.markerOffsets.get(id) !== offsetKey) {
          marker.style.setProperty(
            "--marker-x",
            `${clampOffset(preferredX, anchorX, this.frameWidth, size.width)}px`,
          );
          marker.style.setProperty(
            "--marker-y",
            `${clampOffset(preferredY, anchorY, this.frameHeight, size.height)}px`,
          );
          this.markerOffsets.set(id, offsetKey);
        }
      }
    }
    const tick = this.game.rules.match.tick;
    for (const player of players) {
      const meter = this.launchMeters[player - 1];
      const compression = this.game.rules.shooters.chargingCompression(
        player,
        tick,
      );
      const hidden = compression === null;
      if (hidden !== meter.lastHidden) {
        meter.root.hidden = hidden;
        meter.lastHidden = hidden;
      }
      if (hidden) continue;
      const height = `${(compression * 100).toFixed(1)}%`;
      if (height !== meter.lastHeight) {
        meter.fill.style.height = height;
        meter.lastHeight = height;
      }
    }
    const time =
      this.selection.mode === "practice"
        ? Math.floor(tick / TICKS_PER_SECOND)
        : Math.max(0, Math.ceil((MATCH_TICKS - tick) / TICKS_PER_SECOND));
    const hud = `${players.map((p) => this.game.rules.ledger.score(p)).join(":")}:${time}`;
    if (hud !== this.lastHud) {
      const score = (player: PlayerId) => this.game.rules.ledger.score(player);
      for (const [player, cell] of this.scoreCells)
        writeReels(cell, String(score(player)), SCORE_REELS);
      writeReels(this.clockCell, formatClock(time));
      this.lastHud = hud;
    }
    this.showScorePops();
    if (this.game.rules.match.phase === "results" && !this.resultsRendered) {
      this.publishReplay();
      this.resultsRendered = true;
      const snapshot = this.input.snapshot(this.game.rules.match.tick);
      for (const player of players)
        this.resultsLaunchHeld.set(
          player,
          !!snapshot.find(
            (c) => c.player === player && c.action === "launch" && c.pressed,
          ),
        );
      this.renderResults();
    }
  }
  /**
   * Floating score changes at the ball (or drained corner) that produced
   * them, in the scoring seat's color. Decorative: the HUD carries the value.
   */
  private showScorePops(): void {
    const fresh = this.game.rules.ledger.entriesSince(this.ledgerSeen);
    if (!fresh.length) return;
    this.ledgerSeen += fresh.length;
    if (this.resultsRendered) return;
    const drains = new Map<string, { x: number; z: number }>();
    for (const entry of fresh.slice(-MAX_SCORE_POPS_PER_FRAME)) {
      const position = this.scorePosition(entry, drains);
      if (!position) continue;
      const pop = document.createElement("span");
      pop.className = `score-pop ${entry.points < 0 ? "loss" : "gain"}`;
      pop.dataset.seatColor = String(entry.player);
      pop.setAttribute("aria-hidden", "true");
      pop.textContent = `${entry.points < 0 ? "−" : "+"}${Math.abs(entry.points)}`;
      const label = { drain: "Drain", attack: "Attack", bank: "Bank" }[
        entry.reason as "drain" | "attack" | "bank"
      ];
      if (label) {
        const caption = document.createElement("small");
        caption.textContent = label;
        pop.append(caption);
      }
      pop.style.left = `${(position.x / (2 * VIEW_HALF_WIDTH) + 0.5) * 100}%`;
      pop.style.top = `${(position.z / (2 * VIEW_HALF_DEPTH) + 0.5) * 100}%`;
      pop.addEventListener("animationend", () => pop.remove(), { once: true });
      // Animations may be disabled; never leave a pop behind.
      setTimeout(() => pop.remove(), 1800);
      this.frame.append(pop);
    }
  }
  private scorePosition(
    entry: LedgerEntry,
    drains: Map<string, { x: number; z: number }>,
  ): { x: number; z: number } | null {
    if (entry.reason === "drain" || entry.reason === "attack") {
      // Drains and their attack bonus share an event id; both appear at the
      // defending corner, which is the drain entry's player.
      if (entry.reason === "drain") {
        const origin = cornerFrame(entry.player).origin;
        drains.set(entry.eventId, { x: origin.x, z: origin.z });
      }
      return drains.get(entry.eventId) ?? null;
    }
    const [featureId, ballId] = entry.eventId.split(":");
    const ball = this.balls.get(ballId);
    if (ball?.visible) return { x: ball.position.x, z: ball.position.z };
    const spinner = this.game.spinners.findIndex(
      (rotor) => `spinner-${rotor.player}` === featureId,
    );
    const mesh = spinner >= 0 ? this.spinnerMeshes[spinner] : null;
    return mesh ? { x: mesh.position.x, z: mesh.position.z } : null;
  }
  /** Lets the overlay style itself for the countdown, pause sheet or results. */
  private readyRematch(player: PlayerId): void {
    if (!this.selection.devices[player - 1] || this.rematchReady.has(player))
      return;
    this.rematchReady.add(player);
    this.renderResults();
    if (!this.allRematchSeatsReady() || this.rematchQueued) return;
    // Every seat confirmed with its own control, so start the rematch
    // without needing a pointer. Let the frame or event that readied the
    // last seat finish before the view is replaced.
    this.rematchQueued = true;
    setTimeout(
      () =>
        this.guardAction(() => {
          this.rematchQueued = false;
          // A seat may have lost its device or been reassigned meanwhile.
          if (!this.allRematchSeatsReady()) return;
          this.replaceView((this.rotation + 1) % 4);
        }),
      0,
    );
  }
  private allRematchSeatsReady(): boolean {
    return players.every(
      (player) =>
        this.isComputer(player) ||
        (this.rematchReady.has(player) && !!this.selection.devices[player - 1]),
    );
  }
  private isComputer(player: PlayerId): boolean {
    return this.selection.devices[player - 1]?.kind === "computer";
  }
  /**
   * Computer seats decide on every simulation tick from what their corner
   * can see, and their buttons enter the same recorded command stream as a
   * person's keys or pads.
   */
  private driveComputers(): void {
    if (!this.computers.size) return;
    const now = performance.now();
    for (const [player, computer] of this.computers)
      this.input.computer(
        player,
        computer.decide(seatView(this.game, player)),
        now,
      );
  }
  /** Pausing releases every held input, the computer's included. */
  /**
   * Show on-screen buttons for exactly the active touch seats. Rebuilding
   * drops held fingers, so it only happens when that set of seats changes.
   */
  private syncTouchPads(): void {
    const seats = this.activePlayers().filter(
      (player) => this.selection.devices[player - 1]?.kind === "touch",
    );
    if (seats.join() === (this.touchPads?.seats ?? []).join()) return;
    this.touchPads?.dispose();
    this.touchPads = null;
    const shell = this.root.querySelector<HTMLElement>(".game-shell")!;
    shell.classList.toggle("has-touch", seats.length > 0);
    if (seats.length)
      this.touchPads = new TouchPads(shell, seats, this.onTouch);
  }
  private releaseComputers(): void {
    const now = performance.now();
    for (const [player, computer] of this.computers) {
      computer.reset();
      this.input.computer(
        player,
        { left: false, right: false, launch: false },
        now,
      );
    }
  }
  /**
   * Shows the countdown numeral on a cabinet button cap. The dial element is
   * rebuilt only when the number changes, not on every frame; its caption is
   * CSS-generated so the overlay text stays exactly the numeral.
   */
  private showCountdown(seconds: number): void {
    if (seconds <= 0) {
      this.overlay.textContent = "";
      this.countdownDial = null;
      return;
    }

    const numeral = String(seconds);
    if (
      this.countdownDial?.isConnected &&
      this.countdownDial.textContent === numeral
    )
      return;

    const dial = document.createElement("div");
    dial.className = "countdown-dial";
    dial.dataset.mode = this.countdownMode ?? "start";
    dial.textContent = numeral;
    this.overlay.replaceChildren(dial);
    this.countdownDial = dial;
  }
  private renderResults(): void {
    const focus = focusedKey(this.overlay);
    this.root.querySelector<HTMLButtonElement>("[data-exit]")!.hidden = true;
    const rows = resultRows(
      players,
      (player) => this.game.rules.ledger.score(player),
      this.game.rules.ledger.history(),
    );
    const winners = rows.filter((row) => row.winner);
    const verdict = `${winners.map((row) => `Player ${row.player}`).join(" and ")} ${winners.length === 1 ? "wins" : "share the win"}`;
    const rematchOpener = openingOrder(
      this.game.seed,
      (this.rotation + 1) % 4,
    )[0];
    const ranking = rows
      .map(
        (row) =>
          `<li data-seat-color="${row.player}"${row.winner ? ' class="winner"' : ""}><span class="result-rank">${row.rank}</span><span class="enamel" data-seat="${row.player}" aria-hidden="true"></span><span class="result-name">${SEAT_GLYPHS[row.player]} Player ${row.player}</span><span class="result-score">${row.score}</span><span class="result-detail">${row.tallies} · ${row.features}</span><span class="result-detail">${row.breakdown}</span></li>`,
      )
      .join("");
    this.overlay.innerHTML = `<div class="results-panel score-card"><h2 class="card-title">Match complete</h2><p class="result-verdict">${verdict}. The rematch opens with Player ${rematchOpener}.</p><ol>${ranking}</ol><p>Each player: press launch or select Ready for rematch. The rematch starts when all four are ready.</p><p data-result-reason role="status"></p><div data-rematch-seats></div>${this.publishedReplay ? '<button type="button" class="phenolic-button" data-save-replay data-focus-key="save-replay">Download diagnostic replay</button>' : ""}<button type="button" class="phenolic-button" data-result-lobby data-focus-key="result-lobby">Return to lobby</button></div>`;
    this.overlay
      .querySelector<HTMLButtonElement>("[data-save-replay]")
      ?.addEventListener("click", () => {
        if (this.publishedReplay) downloadReplay(this.publishedReplay);
      });
    const seats = this.overlay.querySelector<HTMLElement>(
      "[data-rematch-seats]",
    )!;
    for (const player of players) {
      const computer = this.selection.devices[player - 1];
      if (computer?.kind === "computer") {
        seats.append(computerRow(player, computer.level));
        continue;
      }
      const row = seatRow(player);
      row.dataset.resultPlayer = String(player);
      const label = document.createElement("label");
      label.textContent = `Player ${player} device `;
      const select = document.createElement("select");
      select.dataset.focusKey = `result-device-${player}`;
      select.add(new Option("Choose device", ""));
      for (const p of players)
        select.add(new Option(`Keyboard ${p}`, `keyboard:${p}`));
      for (const index of this.padIndices)
        select.add(new Option(`Gamepad ${index + 1}`, `gamepad:${index}`));
      select.add(new Option("Touch screen", "touch"));
      const current = this.selection.devices[player - 1];
      select.value = current ? deviceValue(current) : "";
      select.addEventListener("change", () =>
        this.guardAction(() => {
          const device = parseDeviceValue(select.value);
          const key = deviceValue;
          if (
            device &&
            device.kind !== "touch" &&
            players.some(
              (p) =>
                p !== player &&
                this.selection.devices[p - 1] &&
                key(this.selection.devices[p - 1]!) === key(device),
            )
          ) {
            select.value = current ? key(current) : "";
            this.overlay.querySelector<HTMLElement>(
              "[data-result-reason]",
            )!.textContent = "That device is already assigned.";
            return;
          }
          this.selection.devices[player - 1] = device;
          this.rematchReady.clear();
          this.resetInputForReassignment([player]);
          this.renderResults();
          this.overlay
            .querySelector<HTMLSelectElement>(
              `[data-result-player="${player}"] select`,
            )
            ?.focus();
        }),
      );
      label.append(select);
      row.append(label);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "phenolic-button";
      button.dataset.focusKey = `result-ready-${player}`;
      button.dataset.readyControl = "";
      button.textContent = this.rematchReady.has(player)
        ? `Player ${player} ready ✓`
        : `Ready player ${player}`;
      button.disabled =
        this.rematchReady.has(player) || !this.selection.devices[player - 1];
      button.addEventListener("click", () =>
        this.guardAction(() => this.readyRematch(player)),
      );
      row.append(button);
      seats.append(row);
    }
    this.overlay
      .querySelector<HTMLButtonElement>("[data-result-lobby]")!
      .addEventListener("click", () => this.guardAction(() => this.exit()));
    restoreFocus(
      this.overlay,
      focus,
      "[data-ready-control]:not(:disabled), [data-result-lobby]",
    );
  }
  private activePlayers(): PlayerId[] {
    return this.selection.mode === "practice" ? [this.selection.seat] : players;
  }
  private makeInput(): InputObserver {
    return new InputObserver(
      this.selection.mode === "practice"
        ? this.selection.devices.map((device, index) =>
            index === this.selection.seat - 1 ? device : null,
          )
        : this.selection.devices,
      this.preferences.keys,
      this.preferences.gamepads,
      this.commandQueue,
    );
  }
  private resetInputForReassignment(changed: readonly PlayerId[]): void {
    this.syncTouchPads();
    this.input.discardPending();
    const retained = this.activePlayers().flatMap((player) => {
      const device = this.selection.devices[player - 1];
      return device?.kind === "gamepad" && !changed.includes(player)
        ? [[player, this.input.padHistory(player)] as const]
        : [];
    });
    this.input = this.makeInput();
    for (const [player, history] of retained)
      this.input.seedPadHistory(player, history);
    const now = performance.now();
    for (const code of this.physicalKeys) this.input.key(code, true, now);
    for (const player of this.touchPads?.seats ?? [])
      this.input.touch(player, this.touchPads!.actions(player), now);
    this.input.discardPending();
    for (const player of this.activePlayers()) {
      const device = this.selection.devices[player - 1];
      if (
        device?.kind === "gamepad" ||
        (device?.kind === "keyboard" &&
          this.physicalKeys.has(this.preferences.keys[device.layout].launch)) ||
        (device?.kind === "touch" && this.touchPads?.actions(player).launch)
      )
        this.launchNeedsRelease.add(player);
      else this.launchNeedsRelease.delete(player);
    }
  }
  private handleMissing(missing: readonly PlayerId[]): void {
    if (!missing.length) return;
    for (const player of missing) this.selection.devices[player - 1] = null;
    this.resetInputForReassignment(missing);
    this.pauseReady.clear();
    if (this.resultsRendered) {
      this.rematchReady.clear();
      this.renderResults();
    } else if (!this.paused) this.pause();
    else this.renderPause();
    if (this.paused) this.updateAbandonAvailability(performance.now());
  }
  private updateAbandonAvailability(now: number): void {
    const missing = this.hasMissingDevice();
    if (missing) this.missingSince ??= now;
    else this.missingSince = null;
    if (
      missing &&
      this.missingSince !== null &&
      now - this.missingSince >= 30000
    )
      this.abandonUnlocked = true;
    const exit = this.root.querySelector<HTMLButtonElement>("[data-exit]");
    if (exit)
      exit.disabled =
        this.selection.mode === "competitive" &&
        missing &&
        this.missingSince !== null &&
        !this.abandonUnlocked;
  }
  private hasMissingDevice(): boolean {
    return this.activePlayers().some(
      (player) => !this.selection.devices[player - 1],
    );
  }
  private stopVibration(): void {
    for (const player of this.activePlayers()) {
      const device = this.selection.devices[player - 1];
      if (device?.kind !== "gamepad") continue;
      try {
        const actuator =
          navigator.getGamepads?.()[device.index]?.vibrationActuator;
        if (!actuator) continue;
        void actuator.reset().catch(() => {});
      } catch {
        /* Unsupported haptics are optional. */
      }
    }
  }
  private acknowledge(player: PlayerId): void {
    if (
      !this.paused ||
      !this.selection.devices[player - 1] ||
      this.pauseReady.has(player)
    )
      return;
    this.pauseReady.add(player);
    if (
      this.activePlayers().every(
        (seat) => this.pauseReady.has(seat) || this.isComputer(seat),
      )
    )
      this.startResumeCountdown();
    else this.renderPause();
  }
  /**
   * Every seat confirmed with its own control, so resume through the normal
   * three-second countdown without needing a pointer or a shared keyboard.
   */
  private startResumeCountdown(): void {
    this.countdownMode =
      this.game.rules.match.phase === "ready" ? "start" : "resume";
    this.paused = false;
    this.countdownStart = null;
    this.overlay.textContent = "";
    const exit = this.root.querySelector<HTMLButtonElement>("[data-exit]");
    if (exit) exit.disabled = false;
  }
  private pause(reason: string | null = null): void {
    if (
      this.disposed ||
      this.game.rules.match.phase === "results" ||
      this.paused
    )
      return;
    if (this.recording) this.recording.pause();
    else this.game.pause();
    this.tryAudio(() => this.audio.stop());
    this.stopVibration();
    this.paused = true;
    this.pauseReason = reason;
    this.releaseComputers();
    this.input.discardPending();
    this.scheduler.reset();
    this.countdownMode = null;
    this.countdownStart = null;
    this.pauseReady.clear();
    this.missingSince = null;
    this.updateAbandonAvailability(performance.now());
    for (const player of this.activePlayers())
      this.pauseLaunchHeld.set(
        player,
        !!this.input
          .snapshot(this.game.rules.match.tick)
          .find(
            (c) => c.player === player && c.action === "launch" && c.pressed,
          ),
      );
    this.renderPause();
  }
  /** Quick mute from the bottom rail or KeyM; persists like the settings toggle. */
  private toggleMute(): void {
    this.preferences.muted = !this.preferences.muted;
    this.tryAudio(() => this.audio.setMuted(this.preferences.muted));
    // Reading localStorage throws when the browser blocks storage; the mute
    // then lasts for this session only, as the lobby's boot fallback does.
    try {
      savePreferences(window.localStorage, this.preferences);
    } catch {
      /* Storage may be disabled. */
    }
    // The label stays "Mute"; aria-pressed carries the state.
    this.root
      .querySelector<HTMLButtonElement>("[data-mute]")
      ?.setAttribute("aria-pressed", String(this.preferences.muted));
  }
  private renderPause(): void {
    const focus = focusedKey(this.overlay);
    const reason =
      this.game.faultMessage ??
      (this.hasMissingDevice()
        ? "A controller disconnected. Reassign it and ready each seat."
        : (this.pauseReason ?? "Each player: press launch or select Ready."));
    this.overlay.innerHTML = `<div class="pause-panel score-card"><h2 class="card-title">Paused</h2><p data-pause-reason></p><p>Play resumes with a three-second countdown once every seat is ready.</p><div data-pause-seats></div><button type="button" class="phenolic-button" data-pause-help data-focus-key="pause-help" aria-controls="pause-help" aria-expanded="${this.pauseHelpOpen}">${this.pauseHelpOpen ? "Hide help" : "How to play"}</button><div class="pause-help" id="pause-help" ${this.pauseHelpOpen ? "" : "hidden"}>${RULES_PARAGRAPHS.map((text) => `<p>${text}</p>`).join("")}<p>${DEVELOPMENT_SCOPE_NOTE}</p></div></div>`;
    const helpButton =
      this.overlay.querySelector<HTMLButtonElement>("[data-pause-help]")!;
    helpButton.addEventListener("click", () =>
      this.guardAction(() => {
        // Readying another seat rebuilds this panel, so the open state lives
        // on the view rather than in the DOM.
        this.pauseHelpOpen = !this.pauseHelpOpen;
        const panel = this.overlay.querySelector<HTMLElement>("#pause-help")!;
        panel.hidden = !this.pauseHelpOpen;
        helpButton.setAttribute("aria-expanded", String(this.pauseHelpOpen));
        helpButton.textContent = this.pauseHelpOpen
          ? "Hide help"
          : "How to play";
      }),
    );
    this.overlay.querySelector<HTMLElement>(
      "[data-pause-reason]",
    )!.textContent = reason;
    const container =
      this.overlay.querySelector<HTMLElement>("[data-pause-seats]")!;
    for (const player of this.activePlayers()) {
      const computer = this.selection.devices[player - 1];
      if (computer?.kind === "computer") {
        container.append(computerRow(player, computer.level));
        continue;
      }
      const row = seatRow(player);
      const label = document.createElement("label");
      label.textContent = `Player ${player} device `;
      const select = document.createElement("select");
      select.dataset.focusKey = `pause-device-${player}`;
      const choices: { value: string; label: string }[] = [
        { value: "", label: "Choose device" },
        ...players.map((p) => ({
          value: `keyboard:${p}`,
          label: `Keyboard ${p}`,
        })),
        ...this.padIndices.map((i) => ({
          value: `gamepad:${i}`,
          label: `Gamepad ${i + 1}`,
        })),
        { value: "touch", label: "Touch screen" },
      ];
      for (const choice of choices) {
        const option = document.createElement("option");
        option.value = choice.value;
        option.textContent = choice.label;
        select.append(option);
      }
      const current = this.selection.devices[player - 1];
      select.value = current ? deviceValue(current) : "";
      select.addEventListener("change", () =>
        this.guardAction(() => {
          const device = parseDeviceValue(select.value);
          const key = deviceValue;
          if (
            device &&
            device.kind !== "touch" &&
            this.activePlayers().some(
              (p) =>
                p !== player &&
                this.selection.devices[p - 1] &&
                key(this.selection.devices[p - 1]!) === key(device),
            )
          ) {
            select.value = current ? key(current) : "";
            this.overlay.querySelector<HTMLElement>(
              "[data-pause-reason]",
            )!.textContent = "That device is already assigned.";
            return;
          }
          this.selection.devices[player - 1] = device;
          if (
            this.game.rules.match.phase === "ready" &&
            device?.kind === "gamepad"
          ) {
            this.freshPadLaunchHolds.delete(player);
            this.freshPadLaunchUnknown.set(player, device.index);
          }
          this.updateAbandonAvailability(performance.now());
          if (device) this.recording?.reconnect();
          this.pauseReady.clear();
          this.resetInputForReassignment([player]);
          this.renderPause();
          this.overlay
            .querySelector<HTMLSelectElement>(
              `[data-pause-player="${player}"] select`,
            )
            ?.focus();
        }),
      );
      label.append(select);
      row.dataset.pausePlayer = String(player);
      row.append(label);
      const ready = document.createElement("button");
      ready.type = "button";
      ready.className = "phenolic-button";
      ready.dataset.focusKey = `pause-ready-${player}`;
      ready.dataset.readyControl = "";
      ready.textContent = this.pauseReady.has(player)
        ? "Ready ✓"
        : `Ready player ${player}`;
      ready.disabled = !current || this.pauseReady.has(player);
      ready.addEventListener("click", () =>
        this.guardAction(() => this.acknowledge(player)),
      );
      row.append(ready);
      container.append(row);
    }
    restoreFocus(
      this.overlay,
      focus,
      "[data-ready-control]:not(:disabled), select",
    );
  }
  private restart(): void {
    this.replaceView(this.rotation);
  }
  private replaceView(rotation: number): void {
    const selection = this.selection,
      root = this.root,
      onLobby = this.onLobby,
      heldKeys = [...this.physicalKeys],
      snapshot = this.input.snapshot(this.game.rules.match.tick),
      padHistories = new Map(
        this.activePlayers().flatMap((player) => {
          const device = selection.devices[player - 1];
          return device?.kind === "gamepad"
            ? [[device.index, this.input.padHistory(player)] as const]
            : [];
        }),
      ),
      heldPadLaunches = this.activePlayers().flatMap((player) => {
        const device = selection.devices[player - 1];
        if (device?.kind !== "gamepad") return [];
        const held =
          this.freshPadLaunchHolds.has(player) ||
          snapshot.some(
            (command) =>
              command.player === player &&
              command.action === "launch" &&
              command.pressed,
          );
        return held ? [device.index] : [];
      });
    if (this.selection.mode === "practice") this.recording?.end();
    this.publishReplay();
    this.dispose();
    try {
      new GameView(
        root,
        selection,
        onLobby,
        rotation,
        this.preferences,
        this.onReplay,
        this.experimentalOverflow,
        heldKeys,
        heldPadLaunches,
        padHistories,
      );
    } catch (error) {
      const message = document.createElement("p");
      message.textContent = `Unable to start Quadricochet: ${error instanceof Error ? error.message : String(error)}`;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Return to lobby";
      button.addEventListener("click", () => onLobby());
      root.replaceChildren(message, button);
      button.focus();
    }
  }
  private exit(): void {
    const abandoned = this.recording
      ? this.recording.end()
      : this.game.abandon();
    if (this.game.rules.match.phase === "results" && !this.resultsRendered) {
      this.paused = false;
      this.countdownMode = null;
      this.sync();
      return;
    }
    this.publishReplay();
    this.showRecordingError();
    this.dispose();
    this.onLobby(abandoned ?? undefined);
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopVibration();
    if (
      import.meta.env.DEV &&
      this.fixture &&
      window.__quadricochetFixture === this.fixture
    )
      delete window.__quadricochetFixture;
    cancelAnimationFrame(this.animation);
    window.removeEventListener("keydown", this.guardedKeyDown);
    window.removeEventListener("keyup", this.guardedKeyUp);
    this.root.removeEventListener("pointerdown", this.guardedPointerDown);
    window.removeEventListener("blur", this.guardedBlur);
    window.removeEventListener(
      "gamepaddisconnected",
      this.guardedPadDisconnect,
    );
    window.removeEventListener("resize", this.guardedResize);
    document.removeEventListener("visibilitychange", this.guardedVisibility);
    document.removeEventListener("fullscreenchange", this.onFullscreenChange);
    const cleanup = [
      () => this.touchPads?.dispose(),
      () => this.markerObserver?.disconnect(),
      () => this.game.dispose(),
      () => this.audio.dispose(),
      ...this.instances.map((instance) => () => instance.dispose()),
      ...this.geometries.map((geometry) => () => geometry.dispose()),
      ...this.materials.map((material) => () => material.dispose()),
      ...this.textures.map((texture) => () => texture.dispose()),
      () => this.environmentTarget?.dispose(),
      () =>
        this.renderer.domElement.removeEventListener(
          "webglcontextlost",
          this.onContextLost,
        ),
      // Detached canvases keep their context until garbage collection, and
      // browsers cap live contexts, so repeated resets must release it now.
      () => {
        try {
          this.renderer.forceContextLoss();
        } catch {
          /* The context may already be gone. */
        }
      },
      () => this.renderer.dispose(),
    ];
    for (const release of cleanup) {
      try {
        release();
      } catch (error) {
        console.error("Game cleanup failed", error);
      }
    }
    this.root.replaceChildren();
  }
}
