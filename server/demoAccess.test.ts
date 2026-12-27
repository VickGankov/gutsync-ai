import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import App from "../client/src/App";
import { isDemoAccount } from "./demoAccount";

const session = vi.hoisted(() => vi.fn());
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: session }));
vi.mock("@/pages/Onboarding", () => ({ default: () => "Intro screen" }));
vi.mock("@/components/TermsGate", () => ({ default: () => "Age and terms screen" }));
vi.mock("@/components/InviteRedeemer", () => ({ default: () => "Redeem invite" }));
vi.mock("@/components/BottomNav", () => ({ default: () => null }));
vi.mock("@/pages/Home", () => ({ default: () => "Dashboard" }));
vi.mock("@/pages/PrivacyPolicy", () => ({ default: () => "Privacy page" }));

afterEach(() => vi.unstubAllGlobals());

function render(user: { isDemo: boolean; termsAccepted: boolean } | null, onboarded = false, path = "/", loading = false) {
  vi.stubGlobal("React", React);
  const setItem = vi.fn();
  vi.stubGlobal("localStorage", { getItem: (key: string) => key === "gutsync_onboarded" && onboarded ? "true" : null, setItem });
  session.mockReturnValue({ user, isAuthenticated: !!user, loading });
  const html = renderToStaticMarkup(React.createElement(Router, { ssrPath: path }, React.createElement(App)));
  expect(setItem).not.toHaveBeenCalledWith("gutsync_onboarded", "true");
  return html;
}

describe("demo diary access", () => {
  const regular = { isDemo: false, termsAccepted: false };
  it("does not grant demo access based on a matching email format or tester status", () => {
    const user = { id: 123, email: "tp-iphone-0123456789ab@example.com", role: "user" as const, loginMethod: "email", testerAt: 1 };
    expect(isDemoAccount(user)).toBe(false);
    expect(isDemoAccount({ ...user, email: null })).toBe(false);
  });

  it("shows the demo dashboard without the intro, consent or invite redemption", () => {
    const html = render({ isDemo: true, termsAccepted: false });
    expect(html).toContain("Dashboard");
    expect(html).toContain("fictional details only");
    expect(html).not.toMatch(/Intro screen|Age and terms screen|Redeem invite/);
  });

  it("still gates regular users and leaves legal pages accessible", () => {
    expect(render(regular)).toContain("Intro screen");
    expect(render(regular, true)).toContain("Age and terms screen");
    expect(render(regular, false, "/privacy")).toContain("Privacy page");
    expect(render({ ...regular, termsAccepted: true }, true)).toContain("Dashboard");
  });

  it("does not flash the tour while waiting for the session, or admit signed-out users", () => {
    expect(render(null, false, "/", true)).not.toMatch(/Intro screen|Dashboard/);
    expect(render(null, false)).toContain("Intro screen");
    expect(render(null, true)).not.toContain("Dashboard");
  });
});
