import { describe, expect, it } from "vitest";
import { cleanCustomLabel, isCustomSymptomType } from "../shared/customSymptom";
import { buildReport } from "./report/model";
import { fixtureInput } from "./report/fixture";

describe("custom symptoms", () => {
  it("identifies custom types", () => {
    expect(isCustomSymptomType("other_symptom")).toBe(true);
    expect(isCustomSymptomType("other_positive")).toBe(true);
    expect(isCustomSymptomType("bloating")).toBe(false);
  });
  it("cleans labels", () => {
    expect(cleanCustomLabel("  Hot   flashes ")).toBe("Hot flashes");
    expect(cleanCustomLabel("a")).toBeNull();
    expect(cleanCustomLabel("x".repeat(41))).toBeNull();
    expect(cleanCustomLabel("<b>hi</b>")).toBeNull();
    expect(cleanCustomLabel("-dash")).toBeNull();
    expect(cleanCustomLabel(null)).toBeNull();
    expect(cleanCustomLabel("Café nausea (mild)")).toBe("Café nausea (mild)");
  });
  it("report groups custom entries by their name", () => {
    const base = fixtureInput({});
    const at = base.to - 3600_000;
    const m = buildReport({ ...base, symptoms: [
      { type: "other_symptom", customLabel: "Hot flashes", severity: 3, loggedAt: at },
      { type: "other_symptom", customLabel: "hot flashes", severity: 5, loggedAt: at - 1000 },
      { type: "other_symptom", customLabel: "Tingling", severity: 2, loggedAt: at - 2000 },
      { type: "other_positive", customLabel: "Steadier focus", severity: 3, loggedAt: at - 3000 },
    ] });
    expect(m.symptoms.find(s => s.label === "Hot flashes")?.count).toBe(2);
    expect(m.symptoms.find(s => s.label === "Tingling")?.count).toBe(1);
    expect(m.positives.find(p => p.label === "Steadier focus")?.count).toBe(1);
  });
});

import { isCompoundEnded } from "../shared/dose";
describe("finished compounds", () => {
  it("stays finished until a newer dose is logged", () => {
    expect(isCompoundEnded(1000, 2000)).toBe(true);
    expect(isCompoundEnded(3000, 2000)).toBe(false);
    expect(isCompoundEnded(1000, null)).toBe(false);
    expect(isCompoundEnded(undefined, 500)).toBe(true);
  });
});
