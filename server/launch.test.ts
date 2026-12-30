import { describe, expect, it, vi, afterEach } from "vitest";
import { remaining, disclosure } from "../shared/launch";
import { memberLimit } from "../shared/plans";
import { landingPage } from "./seo/routes";
import { findPartner, offersEnabled } from "./offers";
import { checkoutTerms, billView } from "./billing";
import { checkoutItem } from "./stripe";
afterEach(() => vi.unstubAllEnvs());
describe("offer boundaries", () => {
  it("stays closed without configuration", () => {
    vi.stubEnv("ENABLE_OFFERS", "false");
    expect(offersEnabled()).toBe(false);
    expect(landingPage()).not.toMatch(/Lifetime Premium|Founding Annual/);
    expect(landingPage()).toContain("30-day money-back guarantee");
  });
  it("stops at 50 and fails closed on invalid counts", () => {
    expect([0, 49, 50, 51, -1, 1.2].map(remaining)).toEqual([
      50, 1, 0, 0, 0, 0,
    ]);
    expect(landingPage(1)).toContain("1 of 50 spots");
    expect(landingPage(0)).not.toContain("Founding Annual");
  });
  it("preserves pre-launch scan allowances", () => {
    expect(memberLimit("premium", true, false)).toBe(50);
    expect(memberLimit("founder", false, true)).toBe(20);
    expect(memberLimit("premium", false, false)).toBe(10);
  });
  it("requires an active $59 yearly SKU and a card for the trial", () => {
    const p: any = {
      id: "p",
      active: true,
      unit_amount: 5900,
      currency: "usd",
      billing_scheme: "per_unit",
      recurring: {
        interval: "year",
        interval_count: 1,
        usage_type: "licensed",
      },
    };
    expect(checkoutItem("year", p, true).price).toBe("p");
    expect(() =>
      checkoutItem("year", { ...p, unit_amount: 9900 }, true)
    ).toThrow();
    const c = checkoutTerms("founding");
    expect(c.subscription_data?.trial_period_days).toBe(14);
    expect(c.payment_method_collection).toBe("always");
    expect(c.allowed_payment_method_types).toEqual(["card"]);
    expect(c.discounts).toBeUndefined();
    expect(c.custom_text?.submit?.message).toContain(disclosure("founding"));
    expect(checkoutTerms("year").subscription_data).toBeUndefined();
  });
  it("does not allow public promo codes or stacking", () => {
    vi.stubEnv("STRIPE_PARTNER_COUPON", "co_1");
    expect(findPartner("Abcd", '{"ABCD":"rd1"}')).toBe("rd1");
    expect(findPartner("abcd", '{"ABCD":"rd1","EFGH":"rd1"}')).toBeNull();
    expect(findPartner("none", "{}")).toBeNull();
    expect(checkoutTerms("partner").discounts).toEqual([{ coupon: "co_1" }]);
    expect(checkoutTerms("partner").subscription_data).toBeUndefined();
    expect(checkoutTerms("year").allow_promotion_codes).toBeUndefined();
  });
  it("shows the actual Stripe rate and exact end date", () => {
    const s: any = {
      status: "trialing",
      trial_end: 129,
      metadata: { offer: "founding" },
      items: {
        data: [
          {
            current_period_end: 130,
            quantity: 1,
            price: {
              currency: "usd",
              unit_amount: 5900,
              recurring: { interval: "year" },
            },
          },
        ],
      },
    };
    expect(billView(s)).toMatchObject({
      trial: true,
      founding: true,
      end: 129000,
      rate: "$59.00",
    });
    expect(billView({ ...s, status: "active", cancel_at: 125 })).toMatchObject({
      ending: true,
      end: 125000,
    });
  });
});
import { orderFor } from "../shared/quiz";
it("ranks six food preferences locally and excludes skipped groups", () => {
  expect(orderFor([1, 3, 0, 2, 0, 0])).toEqual([
    "fructans_wheat",
    "fructans_garlic",
    "lactose",
  ]);
  expect(orderFor([0, 0, 0, 0, 0, 0])).toEqual([]);
});
