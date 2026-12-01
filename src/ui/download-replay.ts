import type { ReplayV2 } from "../input/replay-v2";
/** Export only after an explicit user action; no replay leaves the device otherwise. */
export function downloadReplay(replay: ReplayV2): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(replay)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "quadricochet-diagnostic-replay.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
