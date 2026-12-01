import RAPIER from "@dimforge/rapier3d-compat";
import { Lobby, type LobbyStart } from "./ui/lobby";
import { GameView } from "./ui/game-view";
import { SettingsView } from "./ui/settings";
import { defaultPreferences, loadPreferences } from "./settings/preferences";
import type { AbandonedMatch } from "./core/match";
import type { ReplayV2 } from "./input/replay-v2";
import { downloadReplay } from "./ui/download-replay";
import { ReplayVerifier } from "./ui/replay-verifier";
import "./style.css";
import "./ui/lobby.css";
import "./ui/game.css";

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("Missing application root");
const root: HTMLElement = app;
let lastAbandonedMatch: AbandonedMatch | null = null;
let lastDiagnosticReplay: ReplayV2 | null = null;
let diagnosticReplayError: string | null = null;
let preferences = defaultPreferences();
try {
  preferences = loadPreferences(window.localStorage);
} catch {
  /* Storage may be disabled. */
}

async function boot(): Promise<void> {
  try {
    await RAPIER.init();
    showLobby();
  } catch (error) {
    showError(error);
  }
}
function showError(error: unknown): void {
  const card = document.createElement("section");
  card.className = "notice-card";
  card.setAttribute("role", "alert");
  const heading = document.createElement("h1");
  heading.textContent = "Quadricochet could not start";
  const message = document.createElement("p");
  message.textContent = `Unable to start Quadricochet: ${error instanceof Error ? error.message : String(error)}`;
  const button = document.createElement("button");
  button.className = "primary";
  button.textContent = "Return to lobby";
  button.addEventListener("click", () => showLobby());
  card.append(heading, message, button);
  root.replaceChildren(card);
  button.focus();
}
function showLobby(abandoned?: AbandonedMatch): void {
  if (abandoned) lastAbandonedMatch = abandoned;
  let frame = 0;
  const lobbyRoot = document.createElement("div");
  const replayActions = document.createElement("div");
  replayActions.className = "lobby-extras";
  root.replaceChildren(lobbyRoot, replayActions);
  const lobby = new Lobby(
    lobbyRoot,
    (selection: LobbyStart) => {
      lastAbandonedMatch = null;
      cancelAnimationFrame(frame);
      const heldKeys = lobby.heldKeys();
      const heldPadLaunches = lobby.heldGamepadLaunches();
      const padHistories = lobby.gamepadHistories();
      lobby.dispose();
      try {
        new GameView(
          root,
          selection,
          showLobby,
          0,
          preferences,
          (replay, error) => {
            if (replay) lastDiagnosticReplay = replay;
            diagnosticReplayError = error;
          },
          false,
          heldKeys,
          heldPadLaunches,
          padHistories,
        );
      } catch (error) {
        showError(error);
      }
    },
    preferences.keys,
    () => {
      cancelAnimationFrame(frame);
      lobby.dispose();
      new SettingsView(root, preferences, showLobby);
    },
    preferences.gamepads,
    lastAbandonedMatch
      ? "Previous match abandoned; no winner was recorded."
      : undefined,
  );
  if (lastDiagnosticReplay) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Download last diagnostic replay";
    button.addEventListener("click", () => {
      if (lastDiagnosticReplay) downloadReplay(lastDiagnosticReplay);
    });
    replayActions.append(button);
  }
  if (import.meta.env.PROD) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Verify diagnostic replay";
    button.dataset.verifyReplay = "";
    button.addEventListener("click", () => {
      cancelAnimationFrame(frame);
      lobby.dispose();
      new ReplayVerifier(root, () => {
        showLobby();
        root.querySelector<HTMLButtonElement>("[data-verify-replay]")?.focus();
      });
    });
    replayActions.append(button);
  }
  if (diagnosticReplayError) {
    const message = document.createElement("p");
    message.setAttribute("role", "status");
    message.textContent = `Latest replay recording failed: ${diagnosticReplayError}${lastDiagnosticReplay ? ". The download is from an earlier session." : ""}`;
    replayActions.append(message);
  }
  const poll = (): void => {
    let pads: Gamepad[] = [];
    try {
      pads = Array.from(navigator.getGamepads?.() ?? []).filter(
        (pad): pad is Gamepad => !!pad,
      );
    } catch {
      // Treat an unavailable Gamepad API as no connected controllers.
    }
    lobby.setGamepads(pads.map((p) => p.index));
    for (const pad of pads) {
      lobby.setGamepadButtons(pad.index, pad.buttons);
    }
    frame = requestAnimationFrame(poll);
  };
  frame = requestAnimationFrame(poll);
}
void boot();
