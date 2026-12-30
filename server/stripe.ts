// Web payments. Stripe Checkout takes the payment; this file turns Stripe's subscription state into our plan state.
// Premium is granted only from Stripe-signed webhooks, never from anything the browser says.

import type { Express, Request, Response } from "express";
import express from "express";
import Stripe from "stripe";
import { finishOrder } from "./offers";
import { PRICES } from "@shared/plans";
import { ENV } from "./_core/env";
import { cancelSubscription, getSubscriptionByStripeCustomer, upsertSubscription } from "./db";

export type BillingInterval = "month" | "year";

export function billingConfigured(): boolean {
  return !!(ENV.stripeSecretKey && ENV.stripeWebhookSecret && ENV.stripePriceMonthly && ENV.stripePriceAnnual);
}

let client: Stripe | null = null;
export function stripe(): Stripe {
  if (!ENV.stripeSecretKey) throw new Error("Stripe is not configured");
  return (client ??= new Stripe(ENV.stripeSecretKey));
}

export function priceFor(interval: BillingInterval): string {
  return interval === "year" ? ENV.stripePriceAnnual : ENV.stripePriceMonthly;
}

/** Reuse the configured Stripe product, keeping prior subscribers on their original price. */
export function checkoutItem(interval: BillingInterval, price: Pick<Stripe.Price, "id" | "active" | "product" | "currency" | "unit_amount" | "recurring" | "billing_scheme" | "tax_behavior">, founding = false): Stripe.Checkout.SessionCreateParams.LineItem {
  if (price.currency !== "usd" || price.recurring?.interval !== interval ||
      price.recurring.interval_count !== 1 || price.recurring.usage_type !== "licensed" ||
      price.billing_scheme !== "per_unit") throw new Error("Unexpected subscription price configuration");
  const cents = Math.round(PRICES[founding ? "founding" : interval] * 100);
  if (founding && (interval !== "year" || !price.active || price.unit_amount !== cents)) throw new Error("Invalid Founding Annual SKU");
  if (price.active && price.unit_amount === cents) return { price: price.id, quantity: 1 };
  return { quantity: 1, price_data: {
    product: typeof price.product === "string" ? price.product : price.product.id,
    currency: "usd", unit_amount: cents, recurring: { interval },
    ...(price.tax_behavior === "inclusive" || price.tax_behavior === "exclusive" ? { tax_behavior: price.tax_behavior } : {}),
  } };
}

type SubLike = {
  status: string;
  cancel_at_period_end?: boolean | null;
  cancel_at?: number | null;
  current_period_end?: number | null;
  items?: { data?: Array<{ current_period_end?: number | null }> };
};

/** Whether this Stripe subscription should give premium, and until when (ms). */
export function premiumWindow(sub: SubLike): { active: boolean; expiresAt: number | null; cancelling: boolean } {
  const active = sub.status === "active" || sub.status === "trialing" || sub.status === "past_due";
  const end = sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end ?? null;
  return { active, expiresAt: end ? end * 1000 : null, cancelling: active && (!!sub.cancel_at_period_end || sub.cancel_at != null) };
}

const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : v?.id ?? null);

/** Writes a Stripe subscription's state to our subscriptions row. Safe to run more than once. */
export async function applyStripeSubscription(sub: Stripe.Subscription): Promise<void> {
  const customerId = idOf(sub.customer);
  let userId = Number(sub.metadata?.userId) || 0;
  if (!userId && customerId) userId = (await getSubscriptionByStripeCustomer(customerId))?.userId ?? 0;
  if (!userId) { console.warn("[stripe] subscription without a known user:", sub.id); return; }

  const { active, expiresAt, cancelling } = premiumWindow(sub as unknown as SubLike);
  if (!active) { await cancelSubscription(userId, sub.id); return; }
  const price = sub.items?.data?.[0]?.price;
  await upsertSubscription({
    userId,
    tier: "premium",
    platform: "web",
    productId: price?.id ?? null,
    expiresAt: expiresAt ?? undefined,
    activatedAt: Date.now(),
    cancelAtPeriodEnd: cancelling,
    billingInterval: price?.recurring?.interval ?? null,
    stripeCustomerId: customerId,
    stripeSubscriptionId: sub.id,
  });
}

export function registerStripeRoutes(app: Express) {
  // Must be registered before express.json(): Stripe signs the raw body.
  app.post("/api/stripe/webhook", express.raw({ type: "application/json" }), async (req: Request, res: Response) => {
    if (!billingConfigured()) { res.status(503).end(); return; }
    let event: Stripe.Event;
    try {
      event = stripe().webhooks.constructEvent(req.body, req.headers["stripe-signature"] as string, ENV.stripeWebhookSecret);
    } catch {
      res.status(400).send("Bad signature");
      return;
    }
    try {
      if (event.type === "checkout.session.expired") {
        const s = event.data.object;
        await finishOrder(s.metadata?.orderId, "expired", s.id);
      } else if (event.type === "checkout.session.completed") {
        const session = event.data.object as Stripe.Checkout.Session;
        const subId = idOf(session.subscription as string | { id: string } | null);
        if (subId) {
          await applyStripeSubscription(await stripe().subscriptions.retrieve(subId));
          await finishOrder(session.metadata?.orderId,"complete",session.id,subId);
        }
      } else if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
        const s = event.data.object;
        await applyStripeSubscription(event.type === "customer.subscription.deleted" ? s : await stripe().subscriptions.retrieve(s.id));
      }
      res.json({ received: true });
    } catch (err) {
      console.error("[stripe] webhook handling failed:", err instanceof Error ? err.message : err);
      res.status(500).end(); // Stripe retries
    }
  });
}
