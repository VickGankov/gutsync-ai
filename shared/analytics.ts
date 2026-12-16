// Site analytics (Umami Cloud, cookieless). Shared by the public pages the server renders and the React app.
//
// PRIVACY INVARIANT, keep true or change the Privacy Policy "Site analytics" section:
// - No cookies, no user id, no email, no Umami identify() calls.
// - No food, symptom, dose, lab, body or any other logged data in any event. Event data is limited to the keys
//   in ALLOWED_KEYS below, all of which describe the funnel (sign-in method, plan, billing interval, invite code).
// - Pages inside the signed-in app are never sent as page views. Events fired inside the app are reported as
//   happening on "/app", so Umami never learns which app screen someone was on.
// - Query strings are dropped except utm_* parameters; hashes are dropped; referrers are cut to their origin.

/** Umami Cloud's tracker. */
export const UMAMI_SCRIPT_URL = "https://cloud.umami.is/script.js";

/** The tracker only runs on these hosts, so local dev, previews and the native app builds never send anything. */
export const ANALYTICS_DOMAINS = "triggerplate.com,www.triggerplate.com";

/** Funnel events. Keep this list in step with the funnel set up in Umami. */
export type AnalyticsEvent =
  | "start_free_click" // a "Start free" / "Try it free" link on a public page
  | "invite_link" // arrived through an invite link (?invite=CODE); data: code
  | "signup_start" // pressed Continue with Google or submitted the sign-up form; data: method
  | "signup_complete" // a new account finished the date-of-birth and terms step
  | "invite_redeemed" // an invite code was applied; data: plan, code
  | "checkout_start" // pressed Continue to checkout; data: interval
  | "checkout_complete"; // came back from Stripe Checkout on the success URL (payment itself is confirmed by Stripe)

export type AnalyticsData = Partial<Record<"method" | "plan" | "interval" | "code", string>>;

/**
 * Umami calls this (data-before-send) before every request; returning false drops the request.
 * It MUST stay self-contained (no outer variables, no imports): the server inlines its source with toString().
 * Set window.__tpApp = true in the React app so its screens are treated as private.
 */
export function tpAnalyticsBeforeSend(type: string, payload: any): any {
  try {
    if (!payload || typeof payload !== "object") return payload;
    if (type === "identify") return false;
    var w: any = typeof window !== "undefined" ? window : {};
    var inApp = w.__tpApp === true;
    var base = "https://triggerplate.com";
    var u = new URL(String(payload.url || "/"), base);

    // Paths that are public both on the server pages and in the app shell. "/" is public only on the server
    // landing page: in the app, "/" is the signed-in home screen.
    var path = u.pathname.replace(/\/+$/, "") || "/";
    var publicPath =
      /^\/(auth|forgot-password|reset-password|privacy|terms|refunds|disclaimer|health-data-privacy|blog|foods)(\/[a-z0-9-]+)?$/.test(path) ||
      (!inApp && path === "/");
    if (!publicPath) {
      if (!payload.name) return false; // page view of an app screen: never sent
      path = "/app";
    }

    var q = "";
    if (publicPath) {
      var keep: string[] = [];
      u.searchParams.forEach(function (v, k) {
        if (/^utm_(source|medium|campaign|term|content)$/.test(k)) keep.push(encodeURIComponent(k) + "=" + encodeURIComponent(v.slice(0, 100)));
      });
      q = keep.length ? "?" + keep.join("&") : "";
    }
    payload.url = path + q;
    if (!publicPath) payload.title = "Triggerplate";

    if (payload.referrer) {
      try {
        var r = new URL(String(payload.referrer));
        payload.referrer = /(^|\.)triggerplate\.com$/.test(r.hostname) ? "" : r.origin + "/";
      } catch (e) {
        payload.referrer = "";
      }
    }

    if (payload.data && typeof payload.data === "object") {
      var allowed = ["method", "plan", "interval", "code"];
      var clean: Record<string, string> = {};
      for (var i = 0; i < allowed.length; i++) {
        var val = payload.data[allowed[i]];
        if (typeof val === "string" || typeof val === "number") clean[allowed[i]] = String(val).slice(0, 64);
      }
      payload.data = clean;
    }
    return payload;
  } catch (e) {
    return false;
  }
}
