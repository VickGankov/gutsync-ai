// Umami tracker for the public pages the server renders (landing, blog, food checker).
// Rules and what may be sent: shared/analytics.ts.

import { ANALYTICS_DOMAINS, UMAMI_SCRIPT_URL, tpAnalyticsBeforeSend } from "@shared/analytics";

/** The Umami website id (public, it ships in the page). Same variable the React app reads at build time. */
export function umamiWebsiteId(): string | null {
  const id = (process.env.VITE_UMAMI_WEBSITE_ID ?? "").trim();
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

/** Head HTML for the tracker, or "" when analytics is not configured. */
export function analyticsHead(): string {
  const id = umamiWebsiteId();
  if (!id) return "";
  // window.tpInvite is set by the landing page's invite script when someone arrives with ?invite=CODE.
  const onload = `if(window.tpInvite&&window.umami){umami.track("invite_link",{code:window.tpInvite})}`;
  return `<script>window.tpAnalyticsBeforeSend=${tpAnalyticsBeforeSend.toString()};</script>
<script defer src="${UMAMI_SCRIPT_URL}" data-website-id="${id}" data-domains="${ANALYTICS_DOMAINS}" data-exclude-hash="true" data-before-send="tpAnalyticsBeforeSend" onload='${onload}'></script>`;
}

/** Tags every sign-up link on a public page so Umami counts the click (Umami's data-umami-event attribute). */
export function tagSignupLinks(html: string): string {
  return html.replace(/<a ([^>]*?)href="\/auth"/g, '<a $1href="/auth" data-umami-event="start_free_click"');
}
