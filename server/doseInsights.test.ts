import { describe, expect, it } from "vitest";
import { DAY_MS, type DoseRow, type SymptomRow } from "../shared/dose";
import { compareAroundChange, doseExpectedToday, protocolChanges, sideEffectsByDoseLevel, tzOffsetMinutes, vialStatus } from "../shared/doseInsights";

const NOW = Date.UTC(2026, 10, 29, 18, 0, 0);
const dose = (daysAgo: number, mcg: number, compound = "Retatrutide", id = Math.random()): DoseRow => ({ id, compound, doseMcg: mcg, site: null, loggedAt: NOW - daysAgo * DAY_MS });
const sym = (daysAgo: number, type = "nausea", severity = 3): SymptomRow => ({ type, severity, loggedAt: NOW - daysAgo * DAY_MS });

describe("protocolChanges", () => {
  it("lists dose-size changes per compound and merges schedule history, newest first", () => {
    const doses = [dose(30, 1000), dose(23, 1000), dose(16, 2000), dose(9, 2000), dose(5, 250, "BPC-157"), dose(2, 250, "BPC-157")];
    const out = protocolChanges(doses, [{ compoundKey: "retatrutide", label: "Retatrutide", description: "Mon, Thu", effectiveAt: NOW - 3 * DAY_MS }]);
    expect(out.map(c => c.text)).toEqual(["Schedule: Mon, Thu", "1 mg to 2 mg"]);
    expect(out[1].kind).toBe("dose");
  });
  it("reports nothing when the dose never changed", () => {
    expect(protocolChanges([dose(14, 1000), dose(7, 1000)])).toEqual([]);
  });
});

describe("compareAroundChange", () => {
  it("is null until a week has passed", () => {
    expect(compareAroundChange([sym(1)], NOW - 3 * DAY_MS, NOW)).toBeNull();
  });
  it("counts negative symptoms in equal windows either side", () => {
    const at = NOW - 14 * DAY_MS;
    const s = [sym(20), sym(18), sym(16), sym(10), sym(4, "energy_boost")];
    const r = compareAroundChange(s, at, NOW)!;
    expect(r.before.symptoms).toBe(3);
    expect(r.after.symptoms).toBe(1); // energy_boost isn't negative
    expect(r.before.days).toBe(14);
    expect(r.after.days).toBe(14);
    expect(r.before.perWeek).toBe(1.5);
  });
});

describe("sideEffectsByDoseLevel", () => {
  it("needs two sizes with two doses each", () => {
    expect(sideEffectsByDoseLevel([dose(30, 1000), dose(23, 1000)], [], NOW)).toBeNull();
  });
  it("counts symptoms in the 3 days after each dose, per size", () => {
    const doses = [dose(35, 1000), dose(28, 1000), dose(21, 2000), dose(14, 2000), dose(7, 2000)];
    const s = [sym(34.5), sym(20.5), sym(20.2), sym(13.5), sym(13.4), sym(6.5)];
    const r = sideEffectsByDoseLevel(doses, s, NOW)!;
    expect(r.map(x => [x.doseMcg, x.doses, x.symptoms])).toEqual([[1000, 2, 1], [2000, 3, 5]]);
    expect(r[1].perDose).toBe(1.7);
  });
  it("ignores doses newer than the window so they aren't undercounted", () => {
    const doses = [dose(35, 1000), dose(28, 1000), dose(21, 2000), dose(14, 2000), dose(1, 2000)];
    const r = sideEffectsByDoseLevel(doses, [], NOW)!;
    expect(r.find(x => x.doseMcg === 2000)!.doses).toBe(2);
  });
});

describe("vialStatus", () => {
  const vial = { id: 1, compound: "Retatrutide", totalMcg: 10_000, mixedAt: NOW - 14 * DAY_MS, beyondUseDays: 28, label: null, finishedAt: null };
  it("subtracts doses logged since mixing and estimates doses left at the latest size", () => {
    const r = vialStatus(vial, [dose(30, 1000), dose(10, 1000), dose(3, 1000)], NOW);
    expect(r.usedMcg).toBe(2000); // the 30-day-old dose predates the vial
    expect(r.remainingMcg).toBe(8000);
    expect(r.dosesLeft).toBe(8);
    expect(r.daysToExpiry).toBe(14);
    expect(r.state).toBe("ok");
  });
  it("flags low, expiring, expired and empty", () => {
    const many = Array.from({ length: 8 }, (_, i) => dose(13 - i, 1000));
    expect(vialStatus(vial, many, NOW).state).toBe("low");
    expect(vialStatus({ ...vial, beyondUseDays: 16 }, [dose(3, 1000)], NOW).state).toBe("expiring");
    expect(vialStatus({ ...vial, beyondUseDays: 10 }, [dose(3, 1000)], NOW).state).toBe("expired");
    expect(vialStatus({ ...vial, totalMcg: 2000 }, [dose(10, 1000), dose(3, 1000)], NOW).state).toBe("empty");
  });
});

describe("doseExpectedToday", () => {
  const tz = tzOffsetMinutes(NOW, { date: "2026-11-29", minutes: 10 * 60 }); // 18:00 UTC is 10:00 in Los Angeles
  it("derives the zone offset from local parts", () => { expect(tz).toBe(480); });
  it("interval: due when a week has passed, not when logged recently", () => {
    expect(doseExpectedToday({ kind: "interval", days: 7 }, [dose(7, 1000)], NOW, tz)).toBe(true);
    expect(doseExpectedToday({ kind: "interval", days: 7 }, [dose(3, 1000)], NOW, tz)).toBe(false);
    expect(doseExpectedToday({ kind: "interval", days: 7 }, [dose(0.2, 1000)], NOW, tz)).toBe(false);
  });
  it("weekdays: due on a scheduled weekday with nothing logged today", () => {
    // 2026-11-29 is a Sunday (0)
    expect(doseExpectedToday({ kind: "weekdays", days: [0, 3] }, [dose(4, 1000)], NOW, tz)).toBe(true);
    expect(doseExpectedToday({ kind: "weekdays", days: [1, 4] }, [dose(4, 1000)], NOW, tz)).toBe(false);
  });
  it("never nudges before the first dose is logged", () => {
    expect(doseExpectedToday({ kind: "weekdays", days: [0] }, [], NOW, tz)).toBe(false);
  });
});
