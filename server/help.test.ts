import { describe, expect, it } from "vitest";
import { HELP } from "../client/src/lib/help";
import { COMPOUND_INFO } from "../shared/compoundInfo";

describe("in-app help text", () => {
  it("never names a compound and keeps each line short", () => {
    const names = COMPOUND_INFO.flatMap(c => [c.name, ...(c.aliases ?? [])]).map(n => n.toLowerCase());
    for (const h of Object.values(HELP)) {
      for (const line of [...h.lines, h.tip ?? ""]) {
        expect(line.length).toBeLessThan(200);
        for (const n of names) expect(line.toLowerCase()).not.toContain(n);
      }
    }
  });
});
