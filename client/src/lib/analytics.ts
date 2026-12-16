// Cookieless site analytics (Umami Cloud) for the React app. What may be sent, and why: shared/analytics.ts.
// Does nothing unless VITE_UMAMI_WEBSITE_ID is set at build time and the page is on triggerplate.com.

import {
  ANALYTICS_DOMAINS,
  UMAMI_SCRIPT_URL,
  tpAnalyticsBeforeSend,
  type AnalyticsData,
  type AnalyticsEvent,
} from "@shared/analytics";

type Umami = { track: (name: string, data?: AnalyticsData) => void };
type TpWindow = Window & { umami?: Umami; __tpApp?: boolean; tpAnalyticsBeforeSend?: typeof tpAnalyticsBeforeSend };

const WEBSITE_ID = ((import.meta.env.VITE_UMAMI_WEBSITE_ID as string | undefined) ?? "").trim();
const queue: Array<[AnalyticsEvent, AnalyticsData | undefined]> = [];
let enabled = false;

/** Loads the tracker once at app start. Safe to call anywhere; never throws. */
export function initAnalytics() {
  try {
    if (enabled || !/^[0-9a-f-]{36}$/i.test(WEBSITE_ID)) return;
    if (!ANALYTICS_DOMAINS.split(",").includes(window.location.hostname)) return;
    const w = window as TpWindow;
    w.__tpApp = true; // app screens are private: see tpAnalyticsBeforeSend
    w.tpAnalyticsBeforeSend = tpAnalyticsBeforeSend;
    const s = document.createElement("script");
    s.defer = true;
    s.src = UMAMI_SCRIPT_URL;
    s.dataset.websiteId = WEBSITE_ID;
    s.dataset.domains = ANALYTICS_DOMAINS;
    s.dataset.excludeHash = "true";
    s.dataset.beforeSend = "tpAnalyticsBeforeSend";
    s.onload = () => { while (queue.length) send(...queue.shift()!); };
    document.head.appendChild(s);
    enabled = true;
  } catch { /* analytics must never break the app */ }
}

function send(name: AnalyticsEvent, data?: AnalyticsData) {
  try { (window as TpWindow).umami?.track(name, data); } catch { /* ignore */ }
}

/** Records one funnel event. Only pass the fields AnalyticsData allows; never anything the person logged. */
export function track(name: AnalyticsEvent, data?: AnalyticsData) {
  if (!enabled) return;
  if ((window as TpWindow).umami) send(name, data);
  else if (queue.length < 20) queue.push([name, data]);
}
