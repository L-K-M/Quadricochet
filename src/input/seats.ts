import { COMPUTER_LEVELS, type ComputerLevel } from "../ai/computer-player";
import type { PlayerId } from "../core/scoring";
export type Device =
  | { kind: "keyboard"; layout: PlayerId }
  | { kind: "gamepad"; index: number }
  /** On-screen buttons beside the table; one screen serves any number of seats. */
  | { kind: "touch" }
  /** A computer player; it owns no hardware, so any number may play. */
  | { kind: "computer"; level: ComputerLevel };
interface Seat {
  device: Device | null;
  ready: boolean;
}
/** Form value for a device, e.g. "keyboard:2", "gamepad:0", "touch", "computer:hard". */
export function deviceValue(device: Device): string {
  switch (device.kind) {
    case "keyboard":
      return `keyboard:${device.layout}`;
    case "gamepad":
      return `gamepad:${device.index}`;
    case "touch":
      return "touch";
    case "computer":
      return `computer:${device.level}`;
  }
}
/** Parses a deviceValue; an empty or unknown value is no device. */
export function parseDeviceValue(value: string): Device | null {
  const [kind, raw = ""] = value.split(":");
  const number = Number(raw);
  if (kind === "keyboard" && [1, 2, 3, 4].includes(number))
    return { kind, layout: number as PlayerId };
  if (kind === "gamepad" && Number.isInteger(number) && number >= 0 && raw)
    return { kind, index: number };
  if (kind === "touch" && value === "touch") return { kind };
  const level = COMPUTER_LEVELS.find((candidate) => candidate === raw);
  if (kind === "computer" && level) return { kind, level };
  return null;
}
/** Identity of an exclusive physical device, or null for shareable seats. */
function deviceKey(device: Device): string | null {
  if (device.kind === "computer" || device.kind === "touch") return null;
  return device.kind === "keyboard"
    ? `keyboard:${device.layout}`
    : `gamepad:${device.index}`;
}
/** Assignments are explicit; gamepad indices are connection handles, not identities. */
export class Seats {
  private readonly seats: Seat[] = Array.from({ length: 4 }, () => ({
    device: null,
    ready: false,
  }));
  get(player: PlayerId): Readonly<Seat> {
    const s = this.seats[player - 1];
    return { device: s.device ? { ...s.device } : null, ready: s.ready };
  }
  assign(player: PlayerId, device: Device): void {
    if (
      device.kind === "gamepad" &&
      (!Number.isInteger(device.index) || device.index < 0)
    )
      throw new RangeError("Invalid gamepad index");
    const key = deviceKey(device);
    if (
      key !== null &&
      this.seats.some(
        (seat, i) =>
          i !== player - 1 && seat.device && deviceKey(seat.device) === key,
      )
    )
      throw new Error("Device already assigned");
    this.seats[player - 1] = {
      device: { ...device },
      ready: device.kind === "computer",
    };
  }
  ready(player: PlayerId): void {
    const seat = this.seats[player - 1];
    if (!seat.device) throw new Error("No device assigned");
    seat.ready = true;
  }
  /** Computer seats stay ready; they have nothing to confirm. */
  clearReadiness(): void {
    for (const seat of this.seats)
      seat.ready = seat.device?.kind === "computer";
  }
  disconnect(index: number): PlayerId | null {
    const i = this.seats.findIndex(
      (seat) => seat.device?.kind === "gamepad" && seat.device.index === index,
    );
    if (i < 0) return null;
    this.clearReadiness();
    // Preserve the assignment as missing; explicit reassignment is required on reconnect.
    this.seats[i].device = null;
    return (i + 1) as PlayerId;
  }
  /** Whether the seat is played by the computer. */
  isComputer(player: PlayerId): boolean {
    return this.seats[player - 1].device?.kind === "computer";
  }
  allReady(players: readonly PlayerId[]): boolean {
    return players.every(
      (p) => this.seats[p - 1].device !== null && this.seats[p - 1].ready,
    );
  }
}
