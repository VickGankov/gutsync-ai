import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./db", () => ({
  upsertSubscription: vi.fn().mockResolvedValue(undefined),
  cancelSubscription: vi.fn().mockResolvedValue(undefined),
  getSubscriptionByStripeCustomer: vi.fn().mockResolvedValue(null),
}));

import * as db from "./db";
import { premiumWindow, applyStripeSubscription, checkoutItem } from "./stripe";

const sub = (over: any = {}) => ({
  id: "sub_1", status: "active", customer: "cus_1", metadata: { userId: "7" },
  items: { data: [{ current_period_end: 1_900_000_000, price: { id: "price_x" } }] },
  ...over,
}) as any;

beforeEach(() => vi.clearAllMocks());

describe("premiumWindow", () => {
  it("is active for active, trialing and past_due, not for cancelled states", () => {
    for (const status of ["active", "trialing", "past_due"]) expect(premiumWindow(sub({ status }) as any).active).toBe(true);
    for (const status of ["canceled", "unpaid", "incomplete", "incomplete_expired", "paused"]) expect(premiumWindow(sub({ status }) as any).active).toBe(false);
  });
  it("reads the period end from the item or the subscription, in ms", () => {
    expect(premiumWindow(sub() as any).expiresAt).toBe(1_900_000_000_000);
    expect(premiumWindow({ status: "active", current_period_end: 5 } as any).expiresAt).toBe(5000);
  });
});

describe("applyStripeSubscription", () => {
  it("grants premium until the period end", async () => {
    await applyStripeSubscription(sub());
    expect(db.upsertSubscription).toHaveBeenCalledWith(expect.objectContaining({
      userId: 7, tier: "premium", platform: "web", expiresAt: 1_900_000_000_000, stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1",
    }));
  });
  it("drops back to free when the subscription ends", async () => {
    await applyStripeSubscription(sub({ status: "canceled" }));
    expect(db.cancelSubscription).toHaveBeenCalledWith(7, "sub_1");
    expect(db.upsertSubscription).not.toHaveBeenCalled();
  });
  it("finds the user by Stripe customer when metadata is missing", async () => {
    vi.mocked(db.getSubscriptionByStripeCustomer).mockResolvedValueOnce({ userId: 9 } as any);
    await applyStripeSubscription(sub({ metadata: {} }));
    expect(db.upsertSubscription).toHaveBeenCalledWith(expect.objectContaining({ userId: 9 }));
  });
  it("does nothing for an unknown user", async () => {
    await applyStripeSubscription(sub({ metadata: {} }));
    expect(db.upsertSubscription).not.toHaveBeenCalled();
    expect(db.cancelSubscription).not.toHaveBeenCalled();
  });
});

describe("premiumWindow cancel flag", () => {
  it("is cancelling when set to end at period end or cancelled for a date, never when inactive", () => {
    expect(premiumWindow({ status: "active", cancel_at_period_end: true, current_period_end: 1 }).cancelling).toBe(true);
    expect(premiumWindow({ status: "active", cancel_at: 1_900_000_000, current_period_end: 1 }).cancelling).toBe(true);
    expect(premiumWindow({ status: "active", cancel_at_period_end: false, cancel_at: null, current_period_end: 1 }).cancelling).toBe(false);
    expect(premiumWindow({ status: "canceled", cancel_at_period_end: true }).cancelling).toBe(false);
  });
});

describe("new subscription prices", () => {
  const old = { id: "price_old", active: true, product: "prod_app", unit_amount: 1000, currency: "usd", billing_scheme: "per_unit", tax_behavior: "exclusive",
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" } } as any;
  it("uses the original product with the new USD monthly or yearly amount", () => {
    for (const interval of ["month","year"] as const) {
      const item=checkoutItem(interval,{...old,recurring:{...old.recurring,interval}});
      expect(item).toEqual({quantity:1,price_data:{product:"prod_app",unit_amount:interval === "month" ? 999 : 9900,currency:"usd",tax_behavior:"exclusive",recurring:{interval}}});
    }
  });
  it("reuses a matching price and refuses a misconfigured interval or currency", () => {
    expect(checkoutItem("month",{...old,unit_amount:999})).toEqual({quantity:1,price:old.id});
    expect(()=>checkoutItem("year",old)).toThrow();
    expect(()=>checkoutItem("month",{...old,currency:"eur"})).toThrow();
  });
});
