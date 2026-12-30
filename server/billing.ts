import { TRPCError } from "@trpc/server";
import Stripe from "stripe";
import { disclosure, type Offer } from "@shared/launch";
import { getSubscription, getDb } from "./db";
import { checkoutOrders } from "../drizzle/schema";
import { and, eq } from "drizzle-orm";
import { sendTransactional } from "./emailAuth";
import {
  stripe,
  billingConfigured,
  premiumWindow,
  priceFor,
  checkoutItem,
  applyStripeSubscription,
} from "./stripe";
import {
  findPartner,
  finishOrder,
  offersEnabled,
  partnersEnabled,
  reserve,
  setSession,
} from "./offers";
const reject = (message: string) =>
  new TRPCError({ code: "PRECONDITION_FAILED", message });
const unknown =
  "We could not verify the subscription. Retry or contact support@triggerplate.com.";
export function billView(s: Stripe.Subscription) {
  const item = s.items.data[0],
    p = item?.price;
  const w = premiumWindow(s);
  const amount = p?.unit_amount;
  return {
    active: w.active,
    ending: w.cancelling,
    trial: s.status === "trialing",
    pastDue: s.status === "past_due",
    end: s.cancel_at
      ? s.cancel_at * 1000
      : s.status === "trialing" && s.trial_end
        ? s.trial_end * 1000
        : w.expiresAt,
    rate:
      amount != null
        ? new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: p.currency,
          }).format((amount * (item.quantity ?? 1)) / 100)
        : null,
    interval: p?.recurring?.interval,
    founding: s.metadata?.offer === "founding",
    partner: s.metadata?.offer === "partner",
  };
}
async function ownedSubscription(userId: number) {
  const sub = await getSubscription(userId);
  if (
    !sub?.stripeSubscriptionId ||
    !sub.stripeCustomerId ||
    sub.platform !== "web"
  )
    throw reject(unknown);
  const s = await stripe().subscriptions.retrieve(sub.stripeSubscriptionId);
  if (
    (typeof s.customer === "string" ? s.customer : s.customer.id) !==
      sub.stripeCustomerId ||
    (s.metadata.userId && s.metadata.userId !== String(userId))
  )
    throw reject(unknown);
  return s;
}
export async function currentBill(userId: number) {
  const s = await ownedSubscription(userId);
  const bill = billView(s);
  let upcoming: string | null = null;
  if (bill.active && !bill.ending && !bill.pastDue)
    try {
      const invoice = await stripe().invoices.createPreview({
        subscription: s.id,
      });
      upcoming = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: invoice.currency,
      }).format(invoice.amount_due / 100);
    } catch {
      /* show the contracted base rate if no invoice can be previewed */
    }
  return { ...bill, upcoming };
}
export async function cancelWeb(userId: number, email: string | null) {
  const s = await ownedSubscription(userId);
  const before = billView(s);
  if (!before.active) throw reject("This subscription is no longer active.");
  const result = before.ending
    ? s
    : await stripe().subscriptions.update(
        s.id,
        { cancel_at_period_end: true },
        { idempotencyKey: "cancel-" + s.id + "-" + String(before.end) }
      );
  const bill = billView(result);
  if (!bill.ending) throw reject(unknown);
  // The signed webhook retries persistence even when a local dependency is down.
  try {
    await applyStripeSubscription(result);
  } catch {
    console.warn("[billing] Awaiting subscription webhook");
  }
  let sent = false;
  if (email)
    try {
      await sendTransactional(
        email,
        "Triggerplate cancellation confirmed",
        "Automatic renewal is off. " +
          (bill.end
            ? "Premium ends on " + new Date(bill.end).toUTCString() + ". "
            : "") +
          "You will not be charged for another period. For a full refund, email support@triggerplate.com within 30 days of your first charge. https://triggerplate.com/refunds"
      );
      sent = true;
    } catch {
      console.warn(
        "[billing] Cancellation confirmed but email delivery failed"
      );
    }
  return { end: bill.end, sent };
}
export async function openOrder(userId: number) {
  const db = await getDb();
  if (!db) throw reject(unknown);
  const [order] = await db
    .select()
    .from(checkoutOrders)
    .where(
      and(eq(checkoutOrders.userId, userId), eq(checkoutOrders.status, "held"))
    );
  return order;
}
export async function abandon(userId: number) {
  const o = await openOrder(userId);
  if (!o) return;
  if (!o.sessionId)
    throw reject("Checkout is still being prepared. Please retry.");
  const s = await stripe().checkout.sessions.retrieve(o.sessionId);
  if (s.metadata?.orderId !== o.id) throw reject(unknown);
  if (s.status === "complete")
    throw reject("Your subscription is being confirmed. Refresh your plan.");
  const ended =
    s.status === "expired" ? s : await stripe().checkout.sessions.expire(s.id);
  if (ended.status !== "expired") throw reject(unknown);
  await finishOrder(o.id, "expired", s.id);
}
export function checkoutTerms(
  offer: Offer
): Stripe.Checkout.SessionCreateParams {
  return {
    mode: "subscription",
    allowed_payment_method_types: ["card"],
    payment_method_collection: "always",
    custom_text: { submit: { message: disclosure(offer) } },
    ...(offer === "founding"
      ? {
          subscription_data: {
            trial_period_days: 14,
            trial_settings: {
              end_behavior: { missing_payment_method: "cancel" },
            },
          },
        }
      : {}),
    ...(offer === "partner"
      ? { discounts: [{ coupon: process.env.STRIPE_PARTNER_COUPON! }] }
      : {}),
  };
}
export async function startCheckout(
  userId: number,
  email: string,
  offer: Offer,
  code: string
) {
  if (!billingConfigured()) throw reject("Billing unavailable.");
  const sub = await getSubscription(userId);
  if ((offer === "founding" || offer === "partner") && !offersEnabled())
    throw reject("This offer is unavailable.");
  const partner = offer === "partner" ? findPartner(code) : null;
  if (offer === "partner" && (!partnersEnabled() || !partner))
    throw reject("Check your partner code.");
  const interval = offer === "month" ? "month" : "year";
  const price = await stripe().prices.retrieve(
    offer === "founding"
      ? process.env.STRIPE_FOUNDING_ANNUAL!
      : priceFor(interval)
  );
  const item = checkoutItem(interval, price, offer === "founding");
  if (partner) {
    const c = await stripe().coupons.retrieve(
      process.env.STRIPE_PARTNER_COUPON!
    );
    if (
      !c.valid ||
      c.percent_off !== 20 ||
      c.duration !== "once" ||
      c.applies_to?.products?.length
    )
      throw reject("Partner offer unavailable.");
  }
  const o = await reserve(userId, offer, partner);
  const metadata = {
    orderId: o.id,
    userId: String(userId),
    offer,
    ...(partner ? { partner } : {}),
  };
  const params = checkoutTerms(offer);
  const base = (process.env.APP_BASE_URL || "https://triggerplate.com").replace(
    /\/+$/,
    ""
  );
  let session;
  try {
    session = await stripe().checkout.sessions.create(
      {
        ...params,
        line_items: [item],
        metadata,
        client_reference_id: String(userId),
        subscription_data: { ...params.subscription_data, metadata },
        expires_at: Math.floor(Date.now() / 1000) + 1860,
        ...(sub?.stripeCustomerId
          ? { customer: sub.stripeCustomerId }
          : { customer_email: email }),
        success_url: base + "/profile?upgraded=1",
        cancel_url: base + "/billing",
      },
      { idempotencyKey: o.id }
    );
  } catch (e) {
    if (e instanceof Stripe.errors.StripeInvalidRequestError)
      await finishOrder(o.id, "expired");
    throw reject(
      "Checkout could not start. Review Plan & billing before retrying."
    );
  }
  await setSession(o.id, session.id);
  if (!session.url) throw reject("Checkout is unavailable.");
  return { url: session.url };
}
