import { GameSimulation } from "../simulation/game";
import { diagnosticReplayTarget } from "../simulation/diagnostic-replay";
import { ReplayV2Driver } from "../input/replay-v2-driver";
import { MAX_REPLAY_BYTES } from "../input/replay-v2";
import { browserReplayIdentity } from "../build-identity";
import { FixedAccumulator } from "../core/accumulator";

/** Local diagnostic harness. It owns a separate simulation and never polls live input. */
export class ReplayVerifier {
  private disposed = false;
  private generation = 0;
  private animation = 0;
  private game: GameSimulation | null = null;
  constructor(
    private readonly root: HTMLElement,
    private readonly onBack: () => void,
  ) {
    root.innerHTML = `<section aria-label="Diagnostic replay verification"><h1>Verify diagnostic replay</h1><p>Choose a recording from this build and browser. Verification runs locally and compares its diagnostic state hashes. The schedule controls simulation batches; it does not measure rendering performance.</p><label>Replay file <input type="file" accept="application/json,.json" data-file></label><label>Simulated render schedule <select data-rate><option value="30">30 Hz</option><option value="60" selected>60 Hz</option><option value="120">120 Hz</option></select></label><button type="button" data-run disabled>Verify replay</button><button type="button" data-back>Return to lobby</button><p role="status" aria-live="polite" data-status>Choose a replay to begin.</p></section>`;
    const input = root.querySelector<HTMLInputElement>("[data-file]")!;
    const run = root.querySelector<HTMLButtonElement>("[data-run]")!;
    input.addEventListener("change", () => {
      this.cancelRun();
      run.disabled = !input.files?.length;
      this.status("Ready to verify.");
    });
    root
      .querySelector<HTMLSelectElement>("[data-rate]")!
      .addEventListener("change", () => {
        this.cancelRun();
        this.status(
          input.files?.length
            ? "Ready to verify."
            : "Choose a replay to begin.",
        );
      });
    run.addEventListener("click", () => {
      const file = input.files?.[0];
      if (file) void this.run(file);
    });
    root
      .querySelector<HTMLButtonElement>("[data-back]")!
      .addEventListener("click", () => {
        this.dispose();
        onBack();
      });
    input.focus();
  }
  dispose(): void {
    this.disposed = true;
    this.cancelRun();
  }
  private cancelRun(): void {
    this.generation++;
    cancelAnimationFrame(this.animation);
    this.game?.dispose();
    this.game = null;
  }
  private status(message: string): void {
    const node = this.root.querySelector<HTMLElement>("[data-status]");
    if (node) node.textContent = message;
  }
  private async run(file: File): Promise<void> {
    this.cancelRun();
    const generation = this.generation;
    try {
      if (file.size > MAX_REPLAY_BYTES)
        throw new Error("Replay exceeds the import size limit");
      this.status("Loading replay…");
      const json = await file.text();
      if (this.disposed || generation !== this.generation) return;
      const identity = browserReplayIdentity();
      let finalTick = 0;
      const driver = new ReplayV2Driver(json, identity, (header) => {
        if (header.purpose !== "diagnostic")
          throw new Error("Expected a diagnostic replay");
        const game = new GameSimulation(
          header.practiceSeat,
          header.baseCount,
          header.seed,
          header.rotation,
          header.microsteps,
          header.experimentalService === true,
          header.experimentalOverflow === true,
          header.experimentalFeederCurb === true,
          header.experimentalOutlane === true,
        );
        this.game = game;
        finalTick = header.finalTick;
        if (header.initialPhase === "running") game.start();
        return diagnosticReplayTarget(game);
      });
      const game = this.game!;
      const rate = Number(
        this.root.querySelector<HTMLSelectElement>("[data-rate]")!.value,
      );
      if (![30, 60, 120].includes(rate))
        throw new Error("Invalid render schedule");
      const accumulator = new FixedAccumulator();
      let frame = 0;
      const pump = () => {
        if (this.disposed || generation !== this.generation) return;
        try {
          if (driver.done) {
            this.status(
              `Verified ${file.name} at ${rate} Hz (${finalTick} ticks). Diagnostic hashes match.`,
            );
            game.dispose();
            this.game = null;
            return;
          }
          // Multiple synthetic frames per browser frame preserve the chosen
          // batching schedule while avoiding wall-clock-length verification.
          const deadline = performance.now() + 8;
          let batches = 0;
          do {
            accumulator.frame((frame++ * 1000) / rate, () => {
              if (!driver.done) driver.advance();
            });
          } while (
            !driver.done &&
            ++batches < 32 &&
            performance.now() < deadline
          );
          this.status(
            `Verifying ${game.rules.match.tick} / ${finalTick} ticks…`,
          );
          this.animation = requestAnimationFrame(pump);
        } catch (error) {
          this.status(
            `Replay verification failed: ${error instanceof Error ? error.message : String(error)}`,
          );
          game.dispose();
          this.game = null;
        }
      };
      pump();
    } catch (error) {
      if (!this.disposed && generation === this.generation) {
        this.game?.dispose();
        this.game = null;
        this.status(
          `Replay verification failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
}
