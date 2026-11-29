// Browser push helpers shared by the reminder screens.

export function urlBase64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export const supportsPush = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Ask permission and subscribe this browser. `fresh` replaces any existing subscription. Returns the subscription to save, or an error message to show. */
export async function registerThisDevice(publicKey: string, fresh = false): Promise<{ ok: true; sub: { endpoint: string; p256dh: string; auth: string } } | { ok: false; message: string }> {
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") return { ok: false, message: "Notifications are blocked. Allow them for this site in your browser settings." };
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    // A stale subscription (push service dropped it, or the server keys changed) can't be revived: drop it and make a new one.
    if (sub && fresh) { await sub.unsubscribe().catch(() => {}); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(publicKey) });
    const j = sub.toJSON();
    if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) throw new Error("incomplete subscription");
    return { ok: true, sub: { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth } };
  } catch {
    return { ok: false, message: "Couldn't turn on notifications on this device." };
  }
}
