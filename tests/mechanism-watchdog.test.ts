import { describe, expect, it } from "vitest";
import { MechanismWatchdog } from "../src/core/mechanism-watchdog";

describe("mechanism progress watchdog", () => {
  it("retries at most once per second, searches at five seconds, and requests recovery at fifteen", () => {
    const watch = new MechanismWatchdog();
    watch.begin(20);
    expect(watch.advance(259)).toEqual({
      retry: false,
      search: false,
      recovery: false,
    });
    expect(watch.advance(260)).toEqual({
      retry: true,
      search: false,
      recovery: false,
    });
    expect(watch.advance(260)).toEqual({
      retry: false,
      search: false,
      recovery: false,
    });
    expect(watch.advance(1220)).toEqual({
      retry: true,
      search: true,
      recovery: false,
    });
    expect(watch.advance(3620)).toEqual({
      retry: false,
      search: false,
      recovery: true,
    });
    expect(watch.advance(3620)).toEqual({
      retry: false,
      search: false,
      recovery: false,
    });
    expect(watch.advance(3621, true)).toEqual({
      retry: false,
      search: false,
      recovery: false,
    });
  });
  it("starts a fresh window after physical progress and never advances while ticks are frozen", () => {
    const watch = new MechanismWatchdog();
    watch.begin(0);
    watch.advance(1199);
    watch.advance(1199, true);
    for (let i = 0; i < 100; i++)
      expect(watch.advance(1199).search).toBe(false);
    expect(watch.advance(2398).search).toBe(false);
    expect(watch.advance(2399).search).toBe(true);
    expect(() => watch.advance(2398)).toThrow();
    watch.end();
    expect(() => watch.advance(2400)).toThrow();
  });
});
