import type { PlayerId } from "../core/scoring";
export type Device =
  { kind: "keyboard"; layout: PlayerId } | { kind: "gamepad"; index: number };
interface Seat {
  device: Device | null;
  ready: boolean;
}
function deviceKey(device: Device): string {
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
    if (
      this.seats.some(
        (seat, i) =>
          i !== player - 1 &&
          seat.device &&
          deviceKey(seat.device) === deviceKey(device),
      )
    )
      throw new Error("Device already assigned");
    this.seats[player - 1] = { device: { ...device }, ready: false };
  }
  ready(player: PlayerId): void {
    const seat = this.seats[player - 1];
    if (!seat.device) throw new Error("No device assigned");
    seat.ready = true;
  }
  clearReadiness(): void {
    for (const seat of this.seats) seat.ready = false;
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
  allReady(players: readonly PlayerId[]): boolean {
    return players.every(
      (p) => this.seats[p - 1].device !== null && this.seats[p - 1].ready,
    );
  }
}
