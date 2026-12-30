import { describe, it, expect } from "vitest";
import { previousDate, timeError, toLocalInput, timeLabel } from "@shared/entryTime";

describe("Local diary time", () => {
  const now = new Date(2026, 11, 29, 21, 48).getTime();
  it("keeps noon, midnight and exact hours in local time", () => {
    for (const h of [0, 12, 14, 23]) {
      const input = previousDate(now) + "T" + String(h).padStart(2, "0") + ":00";
      expect(timeError(input, 30, now)).toBeNull();
      expect(new Date(input).getTime()).toBe(new Date(2026, 11, 28, h, 0).getTime());
      expect(toLocalInput(new Date(input).getTime())).toBe(input);
    }
    expect(timeLabel(null)).toBe("Now");
    expect(timeError(null, 30, now)).toBeNull();
    expect(previousDate(new Date(2026, 0, 1, 0, 5).getTime())).toBe("2025-12-31");
  });
  it("never silently substitutes now for incomplete or invalid input", () => {
    for (const value of ["", "T:00", "2026-12-28T:00", "T14:00", "2026-11-31T12:00", "2026-12-29T21:49"]) {
      expect(timeError(value, 90, now)).toBeTruthy();
    }
    expect(timeError("2026-11-15T14:48", 30, now)).toBeTruthy();
    expect(timeError("2026-11-15T14:48", 90, now)).toBeNull();
    expect(timeError("2026-09-15T14:48", 90, now)).toBeTruthy();
  });
});
