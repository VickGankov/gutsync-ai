import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq, sql } from "drizzle-orm";
import {
  checkoutOrders,
  launchCampaign,
  users,
  subscriptions,
} from "../drizzle/schema";
import { getDb } from "./db";
import { senderConfigured } from "./emailAuth";
import { disclosure, remaining, type Offer } from "@shared/launch";
import { ENV } from "./_core/env";

export function offersEnabled() {
  return (
    process.env.ENABLE_OFFERS === "true" &&
    ENV.paywallEnabled &&
    senderConfigured() &&
    !!(
      ENV.stripeSecretKey &&
      ENV.stripeWebhookSecret &&
      ENV.stripePriceAnnual &&
      ENV.stripePriceMonthly &&
      process.env.STRIPE_FOUNDING_ANNUAL
    )
  );
}
export function partnersEnabled() {
  return (
    offersEnabled() &&
    !!(process.env.PARTNER_CODES && process.env.STRIPE_PARTNER_COUPON)
  );
}
// Unique codes mapped to internal partner slugs. Never transmit the directory to the client.
export function findPartner(
  input: string,
  raw = process.env.PARTNER_CODES || "{}"
): string | null {
  try {
    const entries = Object.entries(JSON.parse(raw) as Record<string, string>);
    const pairs = entries.map(([code, slug]) => [
      code.trim().toUpperCase(),
      slug,
    ]);
    if (
      pairs.some(
        ([code, slug]) =>
          !/^[-A-Z0-9_]{4,48}$/.test(code) ||
          typeof slug !== "string" ||
          !/^[-a-z0-9_]{1,64}$/.test(slug)
      ) ||
      new Set(pairs.map(p => p[0])).size !== pairs.length ||
      new Set(pairs.map(p => p[1])).size !== pairs.length
    )
      return null;
    return (
      pairs.find(([code]) => code === input.trim().toUpperCase())?.[1] ?? null
    );
  } catch {
    return null;
  }
}
export async function getLaunchAvailability() {
  if (!offersEnabled()) return null;
  const db = await getDb();
  if (!db) return null;
  const [row] = await db
    .select()
    .from(launchCampaign)
    .where(eq(launchCampaign.id, 1));
  return row ? remaining(row.claimed) : null;
}
const reject = (message: string) =>
  new TRPCError({ code: "PRECONDITION_FAILED", message });
// A hold is committed before contacting Stripe. Only a verified expiration can release it.
// A lost response is never evidence that checkout failed.
export async function reserve(
  userId: number,
  offer: Offer,
  partner: string | null
) {
  const db = await getDb();
  if (!db) throw reject("Please try again later.");
  return db.transaction(async tx => {
    const [u] = await tx
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (!u || u.founderAt || u.testerAt)
      throw reject("Check your current plan.");
    const [sub] = await tx
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .for("update");
    const orders = await tx
      .select()
      .from(checkoutOrders)
      .where(eq(checkoutOrders.userId, userId))
      .for("update");
    if (
      sub?.tier === "premium" ||
      orders.some(o => o.status === "held" || (o.status === "complete" && !sub))
    )
      throw reject("Check your plan or finish your open checkout first.");
    if (offer === "founding" || offer === "partner") {
      if (!offersEnabled() || sub || orders.some(o => o.status === "complete"))
        throw reject("This offer is only available to new subscribers.");
      if (offer === "partner" && (!partnersEnabled() || !partner))
        throw reject("Invalid partner code.");
    }
    if (offer === "founding") {
      const [row] = await tx
        .select()
        .from(launchCampaign)
        .where(eq(launchCampaign.id, 1))
        .for("update");
      if (!row || !remaining(row.claimed))
        throw reject(
          "All founding spots are taken or reserved. No payment has been made."
        );
      await tx
        .update(launchCampaign)
        .set({ claimed: row.claimed + 1 })
        .where(eq(launchCampaign.id, 1));
    }
    const order = {
      id: randomUUID(),
      userId,
      offer,
      partner,
      agreement: disclosure(offer),
      consentAt: Date.now(),
      status: "held",
    };
    await tx.insert(checkoutOrders).values(order);
    return order;
  });
}
export async function setSession(id: string, sessionId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  await db
    .update(checkoutOrders)
    .set({ sessionId })
    .where(eq(checkoutOrders.id, id));
}
export async function finishOrder(
  id: string | undefined,
  status: "complete" | "expired",
  sessionId?: string,
  subscriptionId?: string
) {
  if (!id) return;
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  await db.transaction(async tx => {
    const [o] = await tx
      .select()
      .from(checkoutOrders)
      .where(eq(checkoutOrders.id, id))
      .for("update");
    if (!o || o.status !== "held" || (o.sessionId && o.sessionId !== sessionId))
      return;
    if (status === "expired" && o.offer === "founding") {
      await tx
        .update(launchCampaign)
        .set({ claimed: sql`greatest(0, ${launchCampaign.claimed} - 1)` })
        .where(eq(launchCampaign.id, 1));
    }
    await tx
      .update(checkoutOrders)
      .set({ status, sessionId, subscriptionId })
      .where(and(eq(checkoutOrders.id, id), eq(checkoutOrders.status, "held")));
  });
}
