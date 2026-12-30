/**
 * Triggerplate: upgrade dialog. Sends the person to Stripe Checkout; the plan changes when Stripe confirms payment.
 */
import { disclosure, OFFER_VERSION, type Offer } from "@shared/launch";
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Sparkles,
  Zap,
  FlaskConical,
  FileText,
  Route,
  Check,
  Loader2,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { PRICES, SCAN_LIMITS } from "@shared/plans";
import { track } from "@/lib/analytics";
import { toast } from "sonner";

interface PaywallProps {
  isOpen: boolean;
  onClose: () => void;
  /** Kept for callers; payment completes on Stripe's page and the plan updates when you come back. */
  onSuccess?: () => void;
  scansUsed?: number;
  dailyLimit?: number;
}

const PREMIUM_FEATURES = [
  { icon: Sparkles, label: "Weekly food and symptom comparisons" },
  { icon: FileText, label: "Report for your doctor (PDF)" },
  { icon: FlaskConical, label: "Lab results tracking" },
  { icon: Route, label: "Reintroduction protocol" },
  { icon: Zap, label: SCAN_LIMITS.premium + " AI scans a day" },
];

const OFFERS = {
  year: {
    label: "Annual",
    price: "$" + PRICES.year,
    note: "$" + (PRICES.year / 12).toFixed(2) + "/mo, billed yearly",
    badge:
      "Save " + Math.round((1 - PRICES.year / (12 * PRICES.month)) * 100) + "%",
  },
  month: {
    label: "Monthly",
    price: "$" + PRICES.month,
    note: "Billed monthly",
    badge: null,
  },
} as const;

export default function Paywall({
  isOpen,
  onClose,
  scansUsed,
  dailyLimit,
}: PaywallProps) {
  const [interval, setInterval] = useState<Offer>("year");
  const [consent, setConsent] = useState(false);
  const [code, setCode] = useState("");
  const offers = trpc.subscription.offers.useQuery(undefined, {
    enabled: isOpen,
    staleTime: 0,
  });
  const slots = offers.data?.remaining;
  useEffect(() => {
    setConsent(false);
    setCode("");
    setInterval(isOpen && slots ? "founding" : "year");
  }, [isOpen, !!slots]);
  const status = trpc.subscription.status.useQuery(undefined, {
    enabled: isOpen,
  });
  const checkout = trpc.subscription.checkout.useMutation({
    onSuccess: ({ url }) => {
      window.location.href = url;
    },
    onError: e => toast.error(e.message),
  });
  const options: Offer[] = [
    ...(slots ? ["founding" as const] : []),
    "year",
    "month",
    ...(offers.data?.partners ? ["partner" as const] : []),
  ];
  const billingOn = status.data?.billingEnabled && status.data.plan === "free";

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 backdrop-blur-sm"
          onClick={e => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 300 }}
            className="w-full max-w-lg bg-background rounded-t-3xl max-h-[94dvh] overflow-y-auto shadow-2xl"
          >
            <div
              className="relative px-6 pt-6 pb-4 text-center"
              style={{
                background:
                  "linear-gradient(135deg, oklch(0.91 0.2 120 / 0.25), oklch(0.25 0.015 265 / 0.06))",
              }}
            >
              <button
                onClick={onClose}
                aria-label="Close"
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-muted/60 flex items-center justify-center hover:bg-muted transition-colors"
              >
                <X className="w-4 h-4 text-muted-foreground" />
              </button>
              <div className="w-14 h-14 rounded-2xl bg-primary/15 flex items-center justify-center mx-auto mb-3">
                <Sparkles className="w-7 h-7 text-primary" />
              </div>
              <h2 className="text-xl font-semibold text-foreground">
                Upgrade to Premium
              </h2>
              {scansUsed != null && dailyLimit != null && (
                <p className="text-sm text-muted-foreground mt-1">
                  You've used {scansUsed} of {dailyLimit} scans today. Manual
                  logging always works.
                </p>
              )}
            </div>

            <div className="px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
              <div className="space-y-2.5 pt-4 pb-1">
                {PREMIUM_FEATURES.map(({ icon: Icon, label }) => (
                  <div key={label} className="flex items-center gap-3 text-sm">
                    <div className="w-7 h-7 rounded-full bg-volt/50 flex items-center justify-center shrink-0">
                      <Icon className="w-3.5 h-3.5 text-primary" />
                    </div>
                    <span className="text-foreground/80 leading-tight">
                      {label}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-2.5">
                {options.map(k => {
                  const p =
                    k === "founding"
                      ? {
                          label: "Founding Annual",
                          price: "$59/yr",
                          note:
                            "14 days free with card · " +
                            slots +
                            " of 50 available",
                          badge: "Price locked while subscribed",
                        }
                      : k === "partner"
                        ? {
                            label: "Partner code",
                            price: "$79.20",
                            note: "First year, then $99/yr",
                            badge: null,
                          }
                        : OFFERS[k];
                  const on = interval === k;
                  return (
                    <button
                      key={k}
                      aria-pressed={on}
                      onClick={() => {
                        setConsent(false);
                        setInterval(k);
                      }}
                      className={`w-full rounded-2xl border-2 p-4 text-left transition-all relative ${on ? "border-primary bg-primary/5" : "border-border bg-card"}`}
                    >
                      {p.badge && (
                        <div className="absolute -top-2.5 left-4">
                          <span className="bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full">
                            {p.badge}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-semibold text-foreground">
                            {p.label}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {p.note}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-foreground">{p.price}</p>
                          <div
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ml-auto mt-1 ${on ? "border-primary bg-primary" : "border-muted-foreground"}`}
                          >
                            {on && (
                              <Check className="w-3 h-3 text-primary-foreground" />
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {interval === "partner" && (
                <input
                  aria-label="Partner code"
                  className="border rounded-xl p-3 w-full"
                  value={code}
                  placeholder="Your partner code"
                  maxLength={48}
                  onChange={e => {
                    setCode(e.target.value);
                    setConsent(false);
                  }}
                />
              )}
              <p className="text-sm leading-relaxed">{disclosure(interval)}</p>
              <p className="text-xs">
                <a
                  href="/refunds"
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  Guarantee and refund instructions
                </a>{" "}
                ·{" "}
                <a
                  href="/terms"
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  Terms
                </a>
              </p>
              <label className="flex gap-3 text-sm items-start cursor-pointer">
                <input
                  type="checkbox"
                  className="size-5 shrink-0"
                  checked={consent}
                  onChange={e => setConsent(e.target.checked)}
                />
                I agree to the terms and authorize the recurring card charges
                shown above until I cancel.
              </label>
              {offers.data?.held && (
                <a className="block underline" href="/billing">
                  Close your unfinished checkout in Plan &amp; billing first
                </a>
              )}
              <button
                onClick={() => {
                  track("checkout_start", { interval });
                  checkout.mutate({
                    interval,
                    consent: true,
                    version: OFFER_VERSION,
                    code: interval === "partner" ? code : undefined,
                  });
                }}
                disabled={
                  !billingOn ||
                  checkout.isPending ||
                  !consent ||
                  !!offers.data?.held ||
                  !options.includes(interval) ||
                  (interval === "partner" && !code.trim())
                }
                className="w-full h-14 rounded-2xl bg-primary text-primary-foreground font-semibold text-base flex items-center justify-center gap-2 hover:bg-primary/90 transition-colors disabled:opacity-60"
              >
                {checkout.isPending ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" /> Opening
                    checkout…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-5 h-5" />{" "}
                    {billingOn
                      ? "Continue to checkout"
                      : "Payments coming soon"}
                  </>
                )}
              </button>
              <p className="text-xs text-center text-muted-foreground">
                Secure checkout by Stripe. Renews automatically. Cancel in Plan
                & billing.
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
