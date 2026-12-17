import { expect, it } from "vitest";
import { patternAction } from "../shared/patternAction";
import { landingPage } from "./seo/routes";

it("only suggests setup for an unambiguous, idle challenge", () => {
  expect(patternAction(["milk"], null, null)?.href).toBe("/reintro?group=lactose");
  expect(patternAction(["milk"], null, "lactose")).toBeNull();
  expect(patternAction(["milk"], null, "fructose")).toBeNull();
  expect(patternAction(["milk"], null, undefined)).toBeNull();
  expect(patternAction(["garlic", "onion"], null, null)).toBeNull();
  expect(patternAction(["unknown"], null, null)).toBeNull();
});
it.each(["confirmed", "tolerated"] as const)("links %s results to the map even during another challenge", state => {
  expect(patternAction(["milk"], { state, label: "Lactose", group: "lactose" }, "fructose")?.href)
    .toBe("/reintro?view=map");
});
it("keeps sign-in separate from signup and labels the demo", () => {
  const page = landingPage();
  expect(page).toContain('href="/auth?mode=login">Sign in');
  expect(page).toContain('href="/auth" data-umami-event="start_free_click"');
  expect(page).toContain("Sample insight");
  expect(page).toContain("No card required");
});
