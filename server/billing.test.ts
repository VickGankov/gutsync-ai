import { beforeEach, describe, expect, it, vi } from "vitest";
import { cancelWeb, currentBill } from "./billing";
const f = vi.hoisted(() => ({
  sub: vi.fn(),
  retrieve: vi.fn(),
  update: vi.fn(),
  preview: vi.fn(),
  apply: vi.fn(),
  send: vi.fn(),
}));
vi.mock("./db", () => ({ getSubscription: f.sub }));
vi.mock("./emailAuth", () => ({ sendTransactional: f.send }));
vi.mock("./stripe", async importOriginal => ({
  ...(await importOriginal<typeof import("./stripe")>()),
  stripe: () => ({
    subscriptions: { retrieve: f.retrieve, update: f.update },
    invoices: { createPreview: f.preview },
  }),
  applyStripeSubscription: f.apply,
}));
const active = {
  id: "sub_test",
  customer: "cus_test",
  status: "active",
  metadata: { userId: "9" },
  items: {
    data: [
      {
        current_period_end: 1_920_000_000,
        price: {
          unit_amount: 9900,
          currency: "usd",
          recurring: { interval: "year" },
        },
      },
    ],
  },
};
describe("authenticated subscription management", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    f.sub.mockResolvedValue({
      stripeCustomerId: "cus_test",
      stripeSubscriptionId: "sub_test",
      platform: "web",
    });
    f.retrieve.mockResolvedValue(active);
    f.update.mockResolvedValue({ ...active, cancel_at_period_end: true });
  });
  it("shows a subscriber's price and the upcoming amount separately", async () => {
    f.preview.mockResolvedValue({ currency: "usd", amount_due: 7920 });
    expect(await currentBill(9)).toMatchObject({
      rate: "$99.00",
      upcoming: "$79.20",
      interval: "year",
      end: 1_920_000_000_000,
    });
  });
  it("never cancels a subscription tied to another account", async () => {
    f.retrieve.mockResolvedValue({ ...active, customer: "cus_other" });
    await expect(cancelWeb(9, "a@example.com")).rejects.toThrow();
    expect(f.update).not.toHaveBeenCalled();
    expect(f.send).not.toHaveBeenCalled();
  });
  it("keeps cancellation effective even if the email provider fails", async () => {
    f.send.mockRejectedValue(new Error("offline"));
    expect(await cancelWeb(9, "a@example.com")).toEqual({
      sent: false,
      end: 1_920_000_000_000,
    });
    expect(f.update).toHaveBeenCalledWith(
      active.id,
      { cancel_at_period_end: true },
      expect.any(Object)
    );
    expect(f.apply).toHaveBeenCalledOnce();
  });
  it("sends a confirmation after Stripe confirms the cancellation", async () => {
    expect((await cancelWeb(9, "a@example.com")).sent).toBe(true);
    expect(f.send).toHaveBeenCalledWith(
      "a@example.com",
      "Triggerplate cancellation confirmed",
      expect.stringContaining("Automatic renewal is off")
    );
  });
  it("sends no confirmation when Stripe fails", async () => {
    f.update.mockRejectedValue(new Error("unreachable"));
    await expect(cancelWeb(9, "a@example.com")).rejects.toThrow();
    expect(f.send).not.toHaveBeenCalled();
  });
});
