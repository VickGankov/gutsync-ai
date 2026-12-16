import { afterEach, describe, expect, it } from "vitest";
import { tpAnalyticsBeforeSend } from "@shared/analytics";
import { analyticsHead, tagSignupLinks } from "./seo/analytics";

const w = globalThis as any;
const send = (payload: any) => tpAnalyticsBeforeSend("event", { website: "x", referrer: "", title: "T", ...payload });

describe("analytics before-send filter", () => {
  afterEach(() => { delete w.window; });

  it("keeps public page views with utm tags only", () => {
    w.window = {};
    const p = send({ url: "/?utm_source=reddit&utm_campaign=ibs&invite=abc&token=1#x", referrer: "https://www.reddit.com/r/IBS/comments/1?x=2" });
    expect(p.url).toBe("/?utm_source=reddit&utm_campaign=ibs");
    expect(p.referrer).toBe("https://www.reddit.com/");
    expect(send({ url: "/reset-password?token=secret" }).url).toBe("/reset-password");
  });

  it("never sends app screens as page views", () => {
    w.window = { __tpApp: true };
    for (const url of ["/", "/log", "/insights", "/progress?tab=labs", "/reintro", "/profile"]) expect(send({ url })).toBe(false);
    expect(send({ url: "/auth" }).url).toBe("/auth");
  });

  it("reports app events as /app and drops unknown data keys", () => {
    w.window = { __tpApp: true };
    const p = send({ url: "/insights", name: "checkout_start", data: { interval: "year", food: "garlic", symptom: "bloating" } });
    expect(p.url).toBe("/app");
    expect(p.title).toBe("Triggerplate");
    expect(p.data).toEqual({ interval: "year" });
  });

  it("blocks identify and drops own-site referrers", () => {
    w.window = {};
    expect(tpAnalyticsBeforeSend("identify", { id: "u1" })).toBe(false);
    expect(send({ url: "/auth", referrer: "https://triggerplate.com/blog" }).referrer).toBe("");
  });

  it("is self-contained, so the server can inline its source", () => {
    w.window = {};
    const rebuilt = new Function(`return ${tpAnalyticsBeforeSend.toString()}`)();
    expect(rebuilt("event", { url: "/foods/garlic?utm_source=fb&q=1" }).url).toBe("/foods/garlic?utm_source=fb");
  });
});

describe("public page tracker tag", () => {
  afterEach(() => { delete process.env.VITE_UMAMI_WEBSITE_ID; });

  it("is off without a website id and on with one", () => {
    expect(analyticsHead()).toBe("");
    process.env.VITE_UMAMI_WEBSITE_ID = "94db1cb1-74f4-4a40-ad6c-962362670409";
    const h = analyticsHead();
    expect(h).toContain('data-website-id="94db1cb1-74f4-4a40-ad6c-962362670409"');
    expect(h).toContain('data-domains="triggerplate.com,www.triggerplate.com"');
    expect(h).toContain("tpAnalyticsBeforeSend");
  });

  it("ignores a malformed website id", () => {
    process.env.VITE_UMAMI_WEBSITE_ID = '"><script>alert(1)</script>';
    expect(analyticsHead()).toBe("");
  });

  it("tags sign-up links", () => {
    expect(tagSignupLinks('<a class="btn" href="/auth">Start free</a>')).toBe('<a class="btn" href="/auth" data-umami-event="start_free_click">Start free</a>');
  });
});
